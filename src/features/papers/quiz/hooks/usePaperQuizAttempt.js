/**
 * The attempt: its state, its clock anchor, and its writes.
 *
 * One hook rather than state scattered across the page, because the three
 * things this has to guarantee are all about ORDER, and order is what gets
 * lost when state lives in five `useState`s in a render function:
 *
 *   1. **An answer is durable before the next render.** Every tap writes to
 *      the local mirror synchronously and to the server on a debounce. §1:
 *      "never batched in memory until submit, because memory is exactly what a
 *      reload destroys."
 *   2. **The clock is anchored, not counted.** `startAttempt` returns the
 *      server's `now` beside `expiresAt`; the offset between it and the
 *      device's clock is measured once and applied to every later reading.
 *   3. **Nothing but `abandon` ends an attempt.** A failed patch, a dropped
 *      connection, a backgrounded tab and a reload all leave the attempt
 *      exactly where it was.
 *
 * ── Practice runs offline; exam does not ─────────────────────────────────
 *
 * §1's table. Practice keeps its whole state locally and syncs the cursor when
 * it can, so a learner on a bus finishes their paper. Exam needs the network
 * to START (there is no honest clock otherwise) and to SUBMIT (the server
 * marks) — but NOT in between: a connection that drops mid-exam leaves the
 * runner working and the answers queued, because a paper lost to a tunnel is
 * the same loss as a paper lost to a reload.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { QUIZ_MODE, isExam } from '../lib/quizModes'
import { clockOffset, timeUsedSeconds } from '../lib/examClock'
import { fromServerRows, markPaper } from '../lib/attemptMarking'
import { mergeSessions, normalizeSession, resumeIndex, savedPlace, selectQuestions } from '../lib/practiceSession'
import { carryStimuli } from '../lib/stimulus'
import { mergeResumedAnswers } from '../lib/attemptResume'
import {
  abandonAttempt as callAbandon,
  patchAttempt as callPatch,
  savePracticeProgress as callSaveProgress,
  startAttempt as callStart,
  submitAttempt as callSubmit,
  QUIZ_CALL,
} from '../services/paperQuizService'
import { resolveVisitorId } from '../../../../utils/visitorId'

const LOCAL_PREFIX = 'zedexams:paperQuizRun:'
const ABANDON_PREFIX = 'zedexams:paperQuizAbandon:'
const PATCH_DEBOUNCE_MS = 900
// Practice's "Question N" cursor on the Papers list. Sent at most this often
// while a learner works, and again when the page is hidden or closed.
const PROGRESS_THROTTLE_MS = 5000

/** What the exam screen says when a hand-in could not be marked. */
const SUBMIT_ERROR = {
  [QUIZ_CALL.OFFLINE]: 'We could not reach the server to mark your paper. Your answers are safe. Check your connection and tap Try again.',
  [QUIZ_CALL.UNAUTHENTICATED]: 'You were signed out, so we could not mark your paper. Your answers are safe. Sign in again, then tap Try again.',
  [QUIZ_CALL.FAILED]: 'Something went wrong marking your paper. Your answers are safe. Tap Try again.',
}

/** The words a learner reads when a start fails. Each names a way forward. */
const START_ERROR = {
  [QUIZ_CALL.UNAUTHENTICATED]: 'Please sign in again to sit this as an exam. Practice works without signing in.',
  [QUIZ_CALL.NEEDS_FULL_PAPER]: 'Exam mode covers the whole paper. Practise the free section for now — your marks and answers are free either way.',
  [QUIZ_CALL.UNAVAILABLE]: 'This paper\'s quiz is not ready yet. Try another paper.',
  [QUIZ_CALL.OFFLINE]: 'You need a connection to start an exam, so the clock is honest. Practice works offline.',
  [QUIZ_CALL.FAILED]: 'Something went wrong starting your paper. Please try again.',
}

// One device copy per paper AND mode, so sitting the exam never overwrites the
// learner's practice run. The exam keeps the original key; a practice run
// saved there before the split is still read, and moved when either starts.
function localKey(paperId, uid, mode) {
  const base = `${LOCAL_PREFIX}${paperId}:${resolveVisitorId(uid)}`
  return mode === QUIZ_MODE.PRACTICE ? `${base}:practice` : base
}

function readLocal(paperId, uid, mode) {
  try {
    return JSON.parse(window.localStorage.getItem(localKey(paperId, uid, mode)) || 'null')
  } catch { return null }
}

function writeLocal(paperId, uid, value) {
  try {
    // `savedAtMs` lets a resume tell whether this copy is newer than the
    // server's (attemptResume.js).
    window.localStorage.setItem(localKey(paperId, uid, value.mode), JSON.stringify({ ...value, savedAtMs: Date.now() }))
  } catch { /* private mode, quota — the server copy is the durable one */ }
}

function clearLocal(paperId, uid, mode) {
  try { window.localStorage.removeItem(localKey(paperId, uid, mode)) } catch { /* ignore */ }
}

/** Move a practice run saved under the shared key to its own. */
function splitOldLocal(paperId, uid) {
  if (readLocal(paperId, uid, QUIZ_MODE.EXAM)?.mode !== QUIZ_MODE.PRACTICE) return
  try {
    const from = localKey(paperId, uid, QUIZ_MODE.EXAM)
    const to = localKey(paperId, uid, QUIZ_MODE.PRACTICE)
    if (!window.localStorage.getItem(to)) window.localStorage.setItem(to, window.localStorage.getItem(from))
    window.localStorage.removeItem(from)
  } catch { /* storage unavailable: nothing to move */ }
}

// Exams the learner chose not to count while the server could not be told.
// Kept on the device and sent again, because an attempt the server still
// thinks is running would be resumed, or marked when its clock runs out.
function abandonKey(uid) {
  return `${ABANDON_PREFIX}${resolveVisitorId(uid)}`
}

function readPendingAbandons(uid) {
  try {
    const list = JSON.parse(window.localStorage.getItem(abandonKey(uid)) || '[]')
    return Array.isArray(list) ? list.filter((a) => a?.attemptId) : []
  } catch { return [] }
}

function writePendingAbandons(uid, list) {
  try {
    if (list.length) window.localStorage.setItem(abandonKey(uid), JSON.stringify(list.slice(-20)))
    else window.localStorage.removeItem(abandonKey(uid))
  } catch { /* private mode, quota */ }
}

/** The server said no, rather than not being reached: there is nothing to retry. */
function abandonSettled(res) {
  return Boolean(res?.ok) || res?.reason === QUIZ_CALL.UNAVAILABLE || res?.reason === QUIZ_CALL.NEEDS_FULL_PAPER
}

/**
 * Send the waiting abandons, or only one paper's when `paperId` is given.
 * Resolves to a failed result, or null when the server has them all.
 */
async function sendPendingAbandons(uid, paperId = null) {
  let failed = null
  for (const item of readPendingAbandons(uid)) {
    if (paperId && item.paperId !== paperId) continue
    const res = await callAbandon({ attemptId: item.attemptId })
    if (abandonSettled(res)) {
      writePendingAbandons(uid, readPendingAbandons(uid).filter((a) => a.attemptId !== item.attemptId))
    } else failed = res
  }
  return failed
}

export function usePaperQuizAttempt({ paperId, uid }) {
  const [record, setRecord] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [flags, setFlags] = useState({})
  const [revealed, setRevealed] = useState({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [mode, setMode] = useState(QUIZ_MODE.EXAM)
  const [clockOffsetMs, setClockOffsetMs] = useState(0)
  const [resumed, setResumed] = useState(false)
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [startError, setStartError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [boardNote, setBoardNote] = useState(null)
  const [boardPoints, setBoardPoints] = useState(null)
  // True while the run on screen is a fix-up set, not the paper.
  const [isFixup, setIsFixup] = useState(false)
  const [marked, setMarked] = useState(null)
  const [timeUsedSec, setTimeUsedSec] = useState(null)
  const [finishReason, setFinishReason] = useState('')

  const patchTimer = useRef(null)
  const pendingPatch = useRef({ attemptId: null, answers: {}, flags: null })
  const progressTimer = useRef(null)
  const pendingProgress = useRef(null)
  const startedAtRef = useRef(0)
  // True while a hand-in is with the server: the clock can run out before the
  // reply to a tapped one arrives, and one exam is handed in once.
  const submittingRef = useRef(false)
  // A fix-up run is a slice of the paper; its taps are not the paper's
  // practice progress and must not overwrite the device copy of the run.
  const fixupRef = useRef(false)
  const questionsRef = useRef([])
  useEffect(() => { questionsRef.current = questions }, [questions])

  /** Send whatever answers are queued, now. Fire and forget. */
  const flushPendingPatch = useCallback(() => {
    if (patchTimer.current) { clearTimeout(patchTimer.current); patchTimer.current = null }
    const queued = pendingPatch.current
    pendingPatch.current = { attemptId: null, answers: {}, flags: null }
    if (!queued.attemptId) return
    if (Object.keys(queued.answers).length === 0 && queued.flags == null) return
    // A failed patch costs a cross-device resume, never the answer on screen:
    // the local mirror holds it, and the next start merges it back in.
    callPatch({ attemptId: queued.attemptId, answers: queued.answers, flags: queued.flags || undefined })
  }, [])

  const discardPendingPatch = useCallback(() => {
    if (patchTimer.current) { clearTimeout(patchTimer.current); patchTimer.current = null }
    pendingPatch.current = { attemptId: null, answers: {}, flags: null }
  }, [])

  const queuePatch = useCallback((attemptId, patch) => {
    if (pendingPatch.current.attemptId && pendingPatch.current.attemptId !== attemptId) flushPendingPatch()
    pendingPatch.current = {
      attemptId,
      answers: { ...pendingPatch.current.answers, ...(patch.answers || {}) },
      flags: patch.flags ?? pendingPatch.current.flags,
    }
    if (patchTimer.current) clearTimeout(patchTimer.current)
    patchTimer.current = setTimeout(flushPendingPatch, PATCH_DEBOUNCE_MS)
  }, [flushPendingPatch])

  /** Send the queued practice cursor, now. */
  const flushProgress = useCallback(() => {
    if (progressTimer.current) { clearTimeout(progressTimer.current); progressTimer.current = null }
    const queued = pendingProgress.current
    pendingProgress.current = null
    if (!queued) return
    callSaveProgress(queued)
  }, [])

  /**
   * Record practice progress for the Papers list. The WHOLE answered map of
   * the run is sent with `replace`, so a new run of a paper does not pile onto
   * the last one, and `finished` once the learner reaches the end.
   */
  const queueProgress = useCallback((answered, lastQuestionN, { finished = false, now = false } = {}) => {
    if (!uid || fixupRef.current) return
    pendingProgress.current = { paperId, lastQuestionN, answered, replace: true, finished }
    if (now) { flushProgress(); return }
    if (!progressTimer.current) progressTimer.current = setTimeout(flushProgress, PROGRESS_THROTTLE_MS)
  }, [uid, paperId, flushProgress])

  // The debounce means the last tap before a learner reloads, leaves or
  // backgrounds the app has not been sent yet, and that tap is the single most
  // likely one to matter. So it is sent the moment the page is hidden or
  // closed, and when this screen goes away.
  useEffect(() => {
    function sendNow() {
      flushPendingPatch()
      flushProgress()
    }
    function onVisibility() {
      if (document.visibilityState === 'hidden') sendNow()
    }
    window.addEventListener('pagehide', sendNow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', sendNow)
      document.removeEventListener('visibilitychange', onVisibility)
      sendNow()
    }
  }, [flushPendingPatch, flushProgress])

  // An exam left offline with "don't count this": tell the server as soon as
  // it can be reached.
  useEffect(() => {
    function send() { sendPendingAbandons(uid).catch(() => {}) }
    send()
    window.addEventListener('online', send)
    return () => window.removeEventListener('online', send)
  }, [uid])

  /**
   * Start or resume.
   *
   * For an EXAM this always goes to the server: the clock, the stripped
   * questions and the attempt id are all its answer, and a client that started
   * an exam on its own would be marking its own paper.
   *
   * For PRACTICE the local state is authoritative and the server call is an
   * optimisation — if it fails, practice starts anyway, because §1 says
   * practice is fully offline and a network failure must not be the thing that
   * stops a child studying.
   */
  const start = useCallback(async ({ mode: nextMode, strictForward, questions: catalogue, freeSet, unlocked }) => {
    setStartError('')
    setSubmitError('')
    setBoardNote(null)
    setBoardPoints(null)
    setIsFixup(false)
    setStarting(true)
    setMode(nextMode)
    setFinishReason('')
    setMarked(null)
    fixupRef.current = false
    splitOldLocal(paperId, uid)
    // The run being left keeps its place before the next one replaces it.
    flushProgress()
    try {
      const exam = isExam(nextMode)
      // An exam the learner chose not to count must be closed before anything
      // else starts on this paper, or the server would resume or mark it.
      const notClosed = await sendPendingAbandons(uid, paperId)
      const res = notClosed || await callStart({
        paperId,
        mode: nextMode,
        strictForward,
        clientVersion: '',
        // §5.5 — an offline start is anchored to the device clock and flagged.
        unverifiedTiming: typeof navigator !== 'undefined' && navigator.onLine === false,
      })

      if (!res.ok) {
        if (exam) {
          setStartError(START_ERROR[res.reason] || START_ERROR[QUIZ_CALL.FAILED])
          return { ok: false, reason: res.reason }
        }
        // Practice falls back to the catalogue the page already loaded. The
        // free set still bounds it, exactly as before.
        return startPracticeLocally({ catalogue, freeSet, unlocked })
      }

      const data = res.data
      const offset = clockOffset(data.attempt.serverNowMs, Date.now())
      setRecord(data.attempt)
      setClockOffsetMs(offset)
      startedAtRef.current = data.attempt.startedAtMs || Date.now()

      // Exam questions arrive stripped; practice's arrive whole (§5.1/§5.4).
      const served = Array.isArray(data.questions) && data.questions.length
        ? data.questions
        : catalogue
      const bounded = exam ? served : boundToFreeSet(served, freeSet, unlocked)
      setQuestions(bounded)

      // The server's answers, with any tap the device saved but the server
      // never got (a page closed inside the debounce) put back on top.
      const { answers: resumedAnswers, toPatch } = mergeResumedAnswers({
        serverAnswers: data.attempt.answers || {},
        serverUpdatedAtMs: data.attempt.updatedAtMs,
        local: readLocal(paperId, uid, nextMode),
        attemptId: data.attempt.attemptId,
        mode: nextMode,
        clockOffsetMs: offset,
      })
      if (Object.keys(toPatch).length) queuePatch(data.attempt.attemptId, { answers: toPatch })
      const carriedOn = Boolean(data.resumed) || Object.keys(resumedAnswers).length > 0
      setResumed(carriedOn)
      setAnswers(resumedAnswers)
      setFlags(Object.fromEntries((data.attempt.flags || []).map((id) => [id, true])))
      // A resumed PRACTICE run shows its coaching again for every question
      // already answered — the learner read it once, and hiding it now would
      // make a resume feel like a reset.
      setRevealed(exam ? {} : Object.fromEntries(Object.keys(resumedAnswers).map((id) => [id, true])))
      setCurrentIndex(resumeIndex({ questions: bounded, answered: resumedAnswers }))
      writeLocal(paperId, uid, { attemptId: data.attempt.attemptId, mode: nextMode, answers: resumedAnswers })
      return { ok: true, onServer: true, resumed: carriedOn, strictForward: data.attempt.strictForward === true }
    } finally {
      setStarting(false)
    }

    function startPracticeLocally({ catalogue, freeSet: fs, unlocked: un }) {
      const local = normalizeSession({ answered: readLocal(paperId, uid, QUIZ_MODE.PRACTICE)?.answers })
      const bounded = boundToFreeSet(catalogue, fs, un)
      setRecord(null)
      setQuestions(bounded)
      setAnswers(local.answered)
      setRevealed(Object.fromEntries(Object.keys(local.answered).map((id) => [id, true])))
      setFlags({})
      setCurrentIndex(resumeIndex({ questions: bounded, answered: local.answered }))
      setResumed(Object.keys(local.answered).length > 0)
      startedAtRef.current = Date.now()
      return { ok: true, resumed: Object.keys(local.answered).length > 0 }
    }
  }, [paperId, uid, queuePatch, flushProgress])

  /**
   * Where "Carry on" would open this learner's practice run, or null. The
   * device copy is read here; the page adds the account's cursor when it has
   * one. Nothing is started or sent.
   */
  const practicePlace = useCallback(({ questions: catalogue, freeSet, unlocked, cursor = null }) => {
    const own = readLocal(paperId, uid, QUIZ_MODE.PRACTICE)
    const shared = own ? null : readLocal(paperId, uid, QUIZ_MODE.EXAM)
    return savedPlace({
      questions: boundToFreeSet(catalogue, freeSet, unlocked),
      device: own || (shared?.mode === QUIZ_MODE.PRACTICE ? shared : null),
      cursor,
    })
  }, [paperId, uid])

  /**
   * Practice again from question 1: the account's place is emptied and its
   * open run closed BEFORE the device copy is dropped, so when the server
   * cannot be reached nothing has been lost and the learner can still carry on.
   */
  const startAgain = useCallback(async (options) => {
    setStartError('')
    setStarting(true)
    try {
      if (uid) {
        if (progressTimer.current) { clearTimeout(progressTimer.current); progressTimer.current = null }
        pendingProgress.current = null
        discardPendingPatch()
        const emptied = await callSaveProgress({ paperId, lastQuestionN: 0, answered: {}, replace: true, finished: false })
        const open = emptied.ok ? await callStart({ paperId, mode: QUIZ_MODE.PRACTICE }) : emptied
        const run = open.data?.attempt
        const closed = open.ok && Object.keys(run?.answers || {}).length > 0
          ? await callAbandon({ attemptId: run.attemptId })
          : open
        if (!closed.ok) {
          setStartError('We could not start again just now. Check your connection. You can still carry on.')
          return { ok: false, reason: closed.reason }
        }
      }
      splitOldLocal(paperId, uid)
      clearLocal(paperId, uid, QUIZ_MODE.PRACTICE)
    } finally {
      setStarting(false)
    }
    return start({ ...options, mode: QUIZ_MODE.PRACTICE, strictForward: false })
  }, [paperId, uid, start, discardPendingPatch])

  /** Record one answer. Returns nothing — the caller already knows the verdict. */
  const choose = useCallback(({ question, index, reveal }) => {
    if (!question) return
    // `index` is the chosen OPTION; the cursor is the question's place.
    const position = questionsRef.current.findIndex((q) => q?.id === question.id) + 1
    setAnswers((prev) => {
      const next = { ...prev, [question.id]: index }
      if (!fixupRef.current) {
        writeLocal(paperId, uid, { attemptId: record?.attemptId || null, mode, answers: next })
        // Practice's cursor for the Papers list, online or offline.
        if (!isExam(mode)) queueProgress(next, position)
      }
      return next
    })
    if (reveal) setRevealed((prev) => ({ ...prev, [question.id]: true }))
    if (record?.attemptId) queuePatch(record.attemptId, { answers: { [question.id]: index } })
  }, [paperId, uid, record, mode, queuePatch, queueProgress])

  const toggleFlag = useCallback((questionId) => {
    setFlags((prev) => {
      const next = { ...prev }
      if (next[questionId]) delete next[questionId]
      else next[questionId] = true
      if (record?.attemptId) queuePatch(record.attemptId, { flags: Object.keys(next) })
      return next
    })
  }, [record, queuePatch])

  const goTo = useCallback((index) => setCurrentIndex(index), [])

  /**
   * Submit.
   *
   * Exam: the server marks and returns the marked paper. If the call fails we
   * do NOT fall back to marking locally — the client does not hold the key, so
   * "marking locally" would mean scoring every answer wrong. It reports the
   * failure and leaves the attempt open to try again.
   *
   * Practice: marked here, because practice holds the whole question (§5.4).
   */
  const submit = useCallback(async ({ questions: qs }) => {
    if (submittingRef.current) return { ok: false }
    submittingRef.current = true
    setSubmitting(true)
    setSubmitError('')
    try {
      if (isExam(mode)) {
        flushPendingPatch()
        if (!record?.attemptId) {
          setSubmitError(SUBMIT_ERROR[QUIZ_CALL.FAILED])
          return { ok: false }
        }
        const res = await callSubmit({ attemptId: record.attemptId, answers })
        if (!res.ok) {
          // Shown on the exam screen with a Try again, which submits again:
          // the answers stay on screen and on the device, and nothing ends the
          // attempt but a hand-in that is marked.
          setSubmitError(SUBMIT_ERROR[res.reason] || SUBMIT_ERROR[QUIZ_CALL.FAILED])
          return { ok: false, reason: res.reason }
        }
        const data = res.data
        setBoardNote(data.boardNote || null)
        // Absent from a server that does not send it yet.
        setBoardPoints(Number(data.boardPoints) > 0 ? Number(data.boardPoints) : null)
        const m = fromServerRows(data.rows)
        setMarked(m)
        // The server returns the full questions WITH explanations at this
        // point — the paper is finished, so the key is no longer secret. The
        // results screen renders from these, not from the stripped copies the
        // runner held. Each question keeps the passage/map it was answered
        // against: a server that returns the marked paper without its
        // stimuli must not take the passage away from the review.
        if (Array.isArray(data.questions) && data.questions.length) setQuestions(carryStimuli(data.questions, qs))
        setTimeUsedSec(data.timeUsedSec ?? null)
        setFinishReason(data.status === 'expired' ? 'timeup' : 'submitted')
        clearLocal(paperId, uid, QUIZ_MODE.EXAM)
        return {
          ok: true,
          marked: m,
          timeUsedSec: data.timeUsedSec,
          result: {
            id: data.attemptId || record.attemptId,
            mode: QUIZ_MODE.EXAM,
            status: data.status,
            score: data.score || null,
            bySection: data.bySection || [],
            submittedAtMs: data.submittedAtMs ?? null,
          },
        }
      }
      const m = markPaper({ questions: qs, answers })
      setMarked(m)
      setTimeUsedSec(timeUsedSeconds({ startedAtMs: startedAtRef.current, submittedAtMs: Date.now() }))
      setFinishReason('completed')
      if (!fixupRef.current) {
        // Practice is not recorded (§1). A finished run is CLOSED on the
        // server, with no score, so the next Practice starts fresh rather than
        // resuming a run that is over; and the cursor says it is finished, so
        // the Papers list stops offering "Question N".
        discardPendingPatch()
        if (record?.attemptId) callAbandon({ attemptId: record.attemptId, completed: true })
        queueProgress(answers, qs.length, { finished: true, now: true })
        clearLocal(paperId, uid, QUIZ_MODE.PRACTICE)
      }
      return { ok: true, marked: m }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }, [record, mode, answers, paperId, uid, flushPendingPatch, discardPendingPatch, queueProgress])

  /**
   * "Leave for now": the exam is NOT ended. The last answers are sent, the
   * clock goes on, and Carry on the exam opens it where it was. Returns what
   * the cover shows about it.
   */
  const leaveForNow = useCallback(() => {
    flushPendingPatch()
    if (!record?.expiresAtMs) return null
    return {
      id: record.attemptId || null,
      expiresAtMs: record.expiresAtMs - clockOffsetMs,
      answered: Object.keys(answers).length,
    }
  }, [record, clockOffsetMs, answers, flushPendingPatch])

  /** The exit sheet's "End the exam with no score". The only thing that voids. */
  const abandon = useCallback(async () => {
    discardPendingPatch()
    setSubmitError('')
    if (record?.attemptId) {
      const { attemptId } = record
      // Noted before it is sent, so closing the app while the call hangs does
      // not lose the choice.
      writePendingAbandons(uid, [
        ...readPendingAbandons(uid).filter((a) => a.attemptId !== attemptId), { attemptId, paperId },
      ])
      const res = await callAbandon({ attemptId })
      if (abandonSettled(res)) {
        writePendingAbandons(uid, readPendingAbandons(uid).filter((a) => a.attemptId !== attemptId))
      }
    }
    clearLocal(paperId, uid, mode)
    setRecord(null)
    setAnswers({})
    setFlags({})
    setRevealed({})
    setCurrentIndex(0)
    setMarked(null)
  }, [record, mode, paperId, uid, discardPendingPatch])

  /** The fix-up set: the missed questions, in paper order, as practice. */
  const startFixup = useCallback((ids) => {
    const picked = selectQuestions(questions, ids)
    fixupRef.current = true
    setIsFixup(true)
    setSubmitError('')
    setBoardNote(null)
    setBoardPoints(null)
    setMode(QUIZ_MODE.PRACTICE)
    setRecord(null)
    setQuestions(picked)
    setAnswers({})
    setRevealed({})
    setFlags({})
    setCurrentIndex(0)
    setMarked(null)
    setResumed(false)
    startedAtRef.current = Date.now()
  }, [questions])

  /**
   * Show a finished run again (pastAnswers.js builds it). Nothing is sent or
   * saved: like a fix-up set, it must not touch the device copy of a run.
   */
  const review = useCallback((run) => {
    fixupRef.current = true
    setIsFixup(false)
    setSubmitError('')
    setBoardNote(null)
    setBoardPoints(null)
    setMode(run.mode)
    setRecord(run.unverifiedTiming ? { unverifiedTiming: true } : null)
    setQuestions(run.questions)
    setAnswers(run.answers)
    setRevealed({})
    setFlags({})
    setCurrentIndex(0)
    setMarked(run.marked)
    setTimeUsedSec(run.timeUsedSec)
    setFinishReason('review')
    setResumed(false)
  }, [])

  /** An exam on this paper left with "don't count this" that the server does not know about yet. */
  const abandonWaiting = useCallback(
    () => readPendingAbandons(uid).some((a) => a.paperId === paperId),
    [uid, paperId],
  )

  const reset = useCallback(() => {
    discardPendingPatch()
    // A fix-up set never had a copy: clearing here would drop a practice run.
    if (!fixupRef.current) clearLocal(paperId, uid, mode)
    fixupRef.current = false
    setIsFixup(false)
    setSubmitError('')
    setBoardNote(null)
    setBoardPoints(null)
    setRecord(null)
    setAnswers({})
    setFlags({})
    setRevealed({})
    setCurrentIndex(0)
    setMarked(null)
    setResumed(false)
    setFinishReason('')
  }, [paperId, uid, mode, discardPendingPatch])

  const secondsIn = useCallback(
    () => Math.max(0, Math.floor((Date.now() - (startedAtRef.current || Date.now())) / 1000)),
    [],
  )

  return useMemo(() => ({
    record,
    questions,
    answers,
    flags,
    revealed,
    currentIndex,
    clockOffsetMs,
    resumed,
    starting,
    submitting,
    startError,
    submitError,
    boardNote,
    boardPoints,
    isFixup,
    marked,
    timeUsedSec,
    finishReason,
    ready: questions.length > 0,
    start,
    startAgain,
    practicePlace,
    leaveForNow,
    choose,
    toggleFlag,
    goTo,
    submit,
    abandon,
    startFixup,
    review,
    abandonWaiting,
    reset,
    secondsIn,
  }), [
    record, questions, answers, flags, revealed, currentIndex, clockOffsetMs, resumed,
    starting, submitting, startError, submitError, boardNote, boardPoints, isFixup, marked,
    timeUsedSec, finishReason, start, startAgain, practicePlace, leaveForNow, choose, toggleFlag, goTo, submit, abandon, startFixup, review, abandonWaiting, reset, secondsIn,
  ])
}

/**
 * Bound a PRACTICE run to the free set.
 *
 * Exam mode never reaches here — it requires the whole paper by rule
 * (`examAccess`), so bounding it would be bounding something that cannot
 * happen. Practice keeps today's behaviour exactly: the free set ends on a
 * section boundary, nothing renders AT the boundary, and the results screen
 * that follows carries the score, the review and the weakest topic free.
 */
function boundToFreeSet(questions, freeSet, unlocked) {
  const list = Array.isArray(questions) ? questions : []
  if (unlocked || !freeSet || freeSet.coversWholePaper) return list
  const to = Number(freeSet.toQuestion)
  if (!Number.isFinite(to) || to <= 0) return list
  return list.slice(0, to)
}

export { mergeSessions }
