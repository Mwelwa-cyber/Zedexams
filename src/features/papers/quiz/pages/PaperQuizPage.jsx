/**
 * /papers/:paperId/quiz — the past-paper quiz.
 *
 * Three screens behind one route: cover → runner → results. One route rather
 * than three, deliberately, and the reason is §1's "only one thing ends an
 * exam early": a route change is a back button away from ending an attempt,
 * and the browser back button is exactly the accident this design refuses to
 * punish. The screens are state, the attempt is the server's, and the URL does
 * not carry either.
 *
 * ── What replaced what ───────────────────────────────────────────────────
 *
 * This supersedes `PublicQuizRunner`, which was a single always-instant-
 * feedback runner with a free-set boundary and no exam mode. Two of that
 * file's properties are carried over intact and one is deliberately not:
 *
 *   • KEPT — nothing renders at the free-set boundary. Completing the last
 *     free question goes to the results screen, where the score, the wrong
 *     answers and the weakest topic are free on every plan. No modal, no
 *     wall, no route to a paywall.
 *   • KEPT — `useActivity('quiz_active')` for the whole run, so no gate can
 *     interrupt a learner mid-paper.
 *   • RETIRED — the zero-Firestore-write property, and with it that route's
 *     role as the Assessment Engine's Phase-3 canary. Exam mode needs a
 *     server-anchored attempt; a clock and a score the client owns are not an
 *     exam. `test:paper-quiz-zero-write` now pins the PRACTICE path instead,
 *     which is still the anonymous, crawled, write-free one.
 *
 * Anonymous visitors get practice, exactly as before — the cover offers exam
 * mode only to a signed-in learner who holds the whole paper, and says so
 * rather than hiding it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import '../../../../shared/styles/learnerTheme.css'

import { useAuth } from '../../../../contexts/AuthContext'
import { whenAppCheckReady } from '../../../../firebase/config'
import { hasPremiumAccess } from '../../../../engines/payment-engine/subscriptionConfig'
import { getPaperById } from '../../../../utils/pastPaperLookup'
import { LEARNER_QUIZ_PENDING_TEXT, paperQuizIsAttached, resolveStudioQuizId } from '../../../../utils/pastPaperQuizStatus'
import { QUIZ_LOAD, QUIZ_LOAD_TEXT, loadPublicQuiz } from '../../../../utils/pastPaperQuiz'
import { attachStimuli } from '../lib/stimulus'
import { freeSetDisclosure, resolveFreeSet } from '../../../../services/entitlements/freeSet'
import { useActivity } from '../../../../services/entitlements/activity'
import { validateQuizSubjectIntegrity } from '../../../../utils/quizSubjectIntegrity'
import { reportClientError } from '../../../../utils/clientErrorReporting'
import { capture } from '../../../../utils/analytics'
import { PAPER_SUBJECTS } from '../../../../config/curriculum'
import { WIN, publishLearnerWin } from '../../../../shared/utils/learnerWins'
import { publishPaperExamMarked } from '../../../../shared/utils/paperExamMarked'
import { gradeKey } from '../../../../shared/utils/topicQuizLinks'
import { getGradeNoteTitles, getTopicCatalog } from '../../../../utils/topicQuizCatalog'
import SeoHelmet from '../../../../shared/components/SeoHelmet'
import LearnerBackButton from '../../../../shared/components/LearnerBackButton'
import LearnerLoading from '../../../../shared/components/LearnerLoading'
import { useBackTo, useGoUp } from '../../../../shared/hooks/useGoBack'
import { useQuizDisplayPrefs } from '../../../../hooks/useQuizDisplayPrefs'
import { useQuizReadAloud } from '../../../../hooks/useQuizReadAloud'
import { PAPER_BOOKMARKS_KEY } from '../../lib/paperStorageKeys'

import { QUIZ_MODE, isExam, modeFeatures } from '../lib/quizModes'
import { explanationCoverage } from '../lib/coaching'
import { countsForHistory } from '../lib/attemptHistory'
import { runningWithDevice } from '../lib/deviceExamCore'
import { readRun } from '../lib/deviceRuns'
import { answersModeFromSearch, answersPath, newestResult, reviewFromAttempt, reviewFromPractice } from '../lib/pastAnswers'
import { weakTopicLinks } from '../lib/weakTopicLinks'
import { resolveExamSpec } from '../../../../utils/paperExamSpec'
import { QUIZ_EVENT, buildEventProps } from '../lib/quizAnalytics'
import { resolveExamAccess, unlockGateFor } from '../lib/examAccess'
import { useUnlockFlow } from '../../../../services/entitlements'
import { clockOffset } from '../lib/examClock'
import { fromServerRows, markPaper } from '../lib/attemptMarking'
import { correctIndexOf } from '../lib/answerKey'
import { resumeIndex } from '../lib/practiceSession'
import { usePaperQuizAttempt } from '../hooks/usePaperQuizAttempt'
import { TAP_GUARD_MS, tapClock } from '../../../../shared/hooks/useTapGuard'
import { modeFromSearch } from '../../lib/carryOnCore'
import { findOutIfGone, insteadLabel } from '../../lib/paperGone'
import { getPracticeCursor, getRunningExam, listPaperAttempts, readPaperList, summarizeAttempts } from '../services/paperQuizHistory'
import { claimVisitorWork, visitorWorkOn } from '../../../../shared/utils/visitorWork'
import PaperQuizCover from '../components/PaperQuizCover'
import QuizRunner from '../components/QuizRunner'
import QuizResults from '../components/QuizResults'
import '../paperQuiz.css'

const NOT_FOUND = 'This past paper may have been moved or taken down.'
const SCREEN = { COVER: 'cover', RUNNER: 'runner', RESULTS: 'results' }

/** Read the bookmark list the hub and the viewer share. */
function readBookmarks() {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(PAPER_BOOKMARKS_KEY) || '[]'))
  } catch { return new Set() }
}

export default function PaperQuizPage() {
  const { paperId } = useParams()
  const navigate = useNavigate()
  // "Back to past papers" on the results; the pill at the top of every screen
  // here is `back`, which is also what the phone's own Back does.
  const goToPapers = useGoUp('/papers')
  const back = useBackTo(`/papers/${paperId}`)
  const { currentUser, userProfile, isAdmin, isLearner } = useAuth()
  const uid = currentUser?.uid || null
  const unlocked = useMemo(() => hasPremiumAccess(userProfile), [userProfile])

  const { prefs, displayVars } = useQuizDisplayPrefs()
  const readAloud = useQuizReadAloud(prefs.readAloud)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Another paper to practise, when this one is gone.
  const [instead, setInstead] = useState(null)
  // Bumped by Try again: the paper and its quiz are read afresh.
  const [loadTry, setLoadTry] = useState(0)
  const [paper, setPaper] = useState(null)
  // An admin is looking at a quiz learners cannot open yet.
  const [notLive, setNotLive] = useState(false)
  const [catalogueQuestions, setCatalogueQuestions] = useState([])
  // This learner's handed-in exams on the paper, newest first; null until read.
  const [attempts, setAttempts] = useState(null)
  const history = useMemo(() => summarizeAttempts(attempts || []), [attempts])
  // Their exam still on the clock, if there is one.
  const [runningExam, setRunningExam] = useState(null)
  const [now, setNow] = useState(() => Date.now())
  // The account's place in practice on this paper; null until read, or none.
  const [practiceCursor, setPracticeCursor] = useState(null)
  // A finished paper opened again (`?answers=`): { whenMs, changed, flagCount }.
  const [review, setReview] = useState(null)
  // The address changes a render after the learner leaves their answers; until
  // it has, the effect below must not open them again.
  const leavingAnswers = useRef(false)
  const [notice, setNotice] = useState('')
  const [topicData, setTopicData] = useState(null)
  // Bumped when an exam is handed in, so the best-score card is read again
  // and "Try the whole paper again" shows the score just earned.
  const [historyVersion, setHistoryVersion] = useState(0)
  const [screen, setScreen] = useState(SCREEN.COVER)
  // `?mode=practice` (the Papers list's Carry on card) opens the cover on the
  // run the learner is continuing; Start then resumes it. Exam otherwise.
  const [searchParams, setSearchParams] = useSearchParams()
  const answersMode = answersModeFromSearch(searchParams)
  const [mode, setMode] = useState(() => modeFromSearch(searchParams))
  const [strictForward, setStrictForward] = useState(false)
  const [bookmarked, setBookmarked] = useState(false)
  const modeReported = useRef(null)

  // The whole run is a blocked context: even a surface that forgot to ask the
  // interruption budget is refused while a learner is working (§8).
  useActivity('quiz_active')

  const attempt = usePaperQuizAttempt({ paperId, uid, user: currentUser })
  const { abandonWaiting, review: openReview, reset: resetAttempt } = attempt

  // ── Load the paper and its quiz ────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setScreen(SCREEN.COVER)
    setReview(null)
    setNotice('')

    ;(async () => {
      try {
        // Same cold-native-load race the hub and viewer gate against: on
        // Android, App Check init is deferred off the boot path, so a read
        // that fires immediately can race ahead of Play Integrity
        // attestation and come back permission-denied — which used to read
        // as "Paper not found." rather than a retriable load failure.
        // Never rejects, bounded 3s timeout.
        await whenAppCheckReady()
        const p = await getPaperById(paperId).catch(async (err) => {
          const gone = await findOutIfGone(err, paperId, readPaperList)
          if (!gone) throw err
          if (!cancelled) setInstead(gone.instead)
          return null
        })
        if (cancelled) return
        if (!p) { setError(NOT_FOUND); return }
        // The rules already refuse a draft to a learner. This is for the copy
        // their device kept from when the paper was still live.
        if (!isAdmin && p.status && p.status !== 'published') { setError(NOT_FOUND); return }
        setPaper(p)
        // Derived, not `!p.quizId`: a paper published with the Studio's Quiz
        // step skipped can carry the id of a quiz with no questions in it.
        // An admin gets the quiz still being written: this is the Studio's
        // "Preview as learner", opened before the paper is published. The
        // Firestore rules refuse that quiz to everyone else.
        const attached = paperQuizIsAttached(p)
        const quizId = attached ? p.quizId : (isAdmin ? resolveStudioQuizId(p) : null)
        if (!quizId) { setError(LEARNER_QUIZ_PENDING_TEXT); return }
        // The server only starts an exam on a published paper.
        if (!attached || (isAdmin && p.status !== 'published')) setMode(QUIZ_MODE.PRACTICE)

        const payload = await loadPublicQuiz(quizId)
        if (cancelled) return
        if (payload.outcome !== QUIZ_LOAD.OK) {
          reportClientError(
            payload.error || new Error(`past-paper quiz ${payload.outcome}`),
            `past-paper-quiz:${payload.outcome}`,
          )
          setError(QUIZ_LOAD_TEXT[payload.outcome] || QUIZ_LOAD_TEXT[QUIZ_LOAD.FAILED])
          return
        }
        // FAIL CLOSED on a subject/grade mismatch between the paper and its
        // linked quiz — we must never render a Maths question under a Social
        // Studies heading.
        // A quiz that is not live is refused too, except to an admin, who opens
        // it from "Preview as learner" to check it before it goes out.
        const integrity = validateQuizSubjectIntegrity(
          { paper: p, quiz: payload.quiz, questions: payload.questions },
          { requirePublished: !isAdmin },
        )
        if (!integrity.ok) {
          console.error('[PaperQuizPage] subject-integrity check failed — refusing to render', {
            paperId, quizId, violations: integrity.violations.map((v) => v.code),
          })
          setError('This quiz is temporarily unavailable while we check its content. Please try another paper.')
          return
        }
        // The catalogue is what practice runs on when the start call fails,
        // so it carries each question's passage/map exactly as the server's
        // payload does — otherwise a comprehension section offline is a list
        // of "According to the passage…" with no passage.
        setNotLive(isAdmin && (!attached || p.status !== 'published'
          || !payload.quiz?.isPublished || !payload.quiz?.publicAccess))
        setCatalogueQuestions(attachStimuli(payload.questions, payload.quiz?.passages))
        capture(QUIZ_EVENT.MODE_SELECTED, buildEventProps(QUIZ_EVENT.MODE_SELECTED, { mode: 'cover_opened', paperId }))
      } catch (err) {
        console.warn('[PaperQuizPage] load failed', err)
        if (!cancelled) setError('We could not load this quiz. Please try again.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [paperId, isAdmin, loadTry])

  // The learner's own history for this paper — the best-score card.
  useEffect(() => {
    let cancelled = false
    setAttempts(null)
    setRunningExam(null)
    setPracticeCursor(null)
    if (!uid || !paperId) return undefined
    getPracticeCursor(uid, paperId)
      .then((cursor) => { if (!cancelled) setPracticeCursor(cursor) })
      .catch(() => { /* the button then reads Start practising, which still carries on */ })
    if (!abandonWaiting()) {
      getRunningExam(uid, paperId)
        .then((row) => {
          if (cancelled) return
          const offline = navigator.onLine === false
          setNow(Date.now())
          setRunningExam(runningWithDevice(row, readRun(paperId, uid, QUIZ_MODE.EXAM), { offline }))
        })
        .catch(() => {})
    }
    // `listPaperAttempts` already swallows its own failures and resolves to
    // [], so the catch here is the lint rule's belt to that braces — a
    // rejection would leave the cover with no best-score card, which is the
    // same as a learner's first attempt and is a fine thing to render.
    listPaperAttempts(uid, paperId)
      .then((rows) => { if (!cancelled) setAttempts(rows) })
      .catch(() => { if (!cancelled) setAttempts([]) })
    return () => { cancelled = true }
  }, [uid, paperId, historyVersion, abandonWaiting])

  // Keep the cover's "minutes left" true while the learner looks at it.
  const onCover = screen === SCREEN.COVER
  useEffect(() => {
    if (!runningExam || !onCover) return undefined
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [runningExam, onCover])

  // It ran out while they looked at the cover: hand in what this phone holds.
  const { settled, settleExam } = attempt
  const ranOut = onCover && Boolean(runningExam) && now >= runningExam.expiresAtMs
  useEffect(() => {
    if (!ranOut) return
    setRunningExam(null)
    settleExam().catch(() => {})
  }, [ranOut, settleExam])
  // An exam handed in just now belongs in the best score below.
  useEffect(() => {
    if (settled?.marked) { setRunningExam(null); setHistoryVersion((v) => v + 1) }
  }, [settled])

  useEffect(() => { setBookmarked(readBookmarks().has(paperId)) }, [paperId])

  const total = catalogueQuestions.length
  const freeSet = useMemo(() => resolveFreeSet(paper, total), [paper, total])
  const examAccess = useMemo(
    () => resolveExamAccess({ signedIn: Boolean(uid), unlocked, freeSet, totalQuestions: total }),
    [uid, unlocked, freeSet, total],
  )
  const minutesLeft = runningExam ? Math.ceil((runningExam.expiresAtMs - now) / 60_000) : 0
  const running = examAccess.allowed && minutesLeft > 0
    ? { minutesLeft, answered: runningExam.answered }
    : null
  const { practicePlace, lastDone, startAgain, leaveForNow } = attempt
  // Goes up when practice done before signing in becomes this account's own.
  const [kept, setKept] = useState(0)
  // Read again each time the cover comes back: the run just left is on the device.
  const place = useMemo(
    () => (onCover && total > 0
      ? practicePlace({ questions: catalogueQuestions, freeSet, unlocked, cursor: practiceCursor })
      : null),
    [onCover, total, practicePlace, catalogueQuestions, freeSet, unlocked, practiceCursor, kept], // eslint-disable-line react-hooks/exhaustive-deps
  )
  // Hidden while a run is half done: the button already offers that one.
  const lastPractice = useMemo(() => (onCover && !place ? lastDone() : null), [onCover, place, lastDone, kept]) // eslint-disable-line react-hooks/exhaustive-deps
  // Somebody practised here before signing in. On a shared phone that may not
  // be this learner, so they are asked.
  const foundPractice = useMemo(() => (onCover && !place ? visitorWorkOn(paperId, uid) : null), [onCover, place, paperId, uid, kept]) // eslint-disable-line react-hooks/exhaustive-deps
  const practiceFeatures = useMemo(() => {
    const seen = unlocked || freeSet?.coversWholePaper
      ? catalogueQuestions
      : catalogueQuestions.slice(0, Number(freeSet?.toQuestion) || catalogueQuestions.length)
    return modeFeatures(QUIZ_MODE.PRACTICE, {
      fullyExplained: explanationCoverage(seen).coverage === 1,
      freeLine: freeSetDisclosure(freeSet, { unlocked }),
    })
  }, [catalogueQuestions, freeSet, unlocked])
  const subjectMeta = paper && PAPER_SUBJECTS.find((s) => s.id === paper.subject)

  // What the paper itself says it is — the length and the count — resolved by
  // the module the SERVER stamps `expiresAtMs` with. The cover used to default
  // to 90 minutes on its own, so a paper printing "EXACTLY 60 MINUTES" offered
  // a 90-minute exam and nothing in the product disagreed with it.
  const examSpec = useMemo(
    () => resolveExamSpec({ paper, questions: catalogueQuestions }),
    [paper, catalogueQuestions],
  )
  const durationMin = examSpec.durationMinutes

  /** Take `?answers=` off the address, keeping the place in history. */
  const leaveAnswers = useCallback(() => {
    if (!answersMode) return
    leavingAnswers.current = true
    setSearchParams({}, { replace: true })
  }, [answersMode, setSearchParams])

  // "See my answers": `?answers=exam` or `?answers=practice` opens the last
  // finished one, marked, from what is already saved.
  const reviewing = Boolean(review)
  useEffect(() => {
    let cancelled = false
    if (!answersMode) {
      leavingAnswers.current = false
      // The Back button took the learner from their answers to the cover.
      if (reviewing) { resetAttempt(); setReview(null); setScreen(SCREEN.COVER) }
      return undefined
    }
    if (leavingAnswers.current) return undefined
    if (loading || catalogueQuestions.length === 0 || reviewing) return undefined
    const show = (run) => {
      if (cancelled) return
      if (!run) {
        setNotice('We could not find your answers for this paper.')
        setSearchParams({}, { replace: true })
        return
      }
      setNotice('')
      setMode(run.mode)
      openReview(run)
      setReview({ whenMs: run.whenMs, changed: run.changed, flagCount: run.flagCount })
      setScreen(SCREEN.RESULTS)
    }
    if (answersMode === QUIZ_MODE.EXAM) {
      if (!uid) show(null)
      else if (attempts) show(reviewFromAttempt(newestResult(attempts), catalogueQuestions))
    } else {
      const limit = unlocked ? Infinity : Number(freeSet?.toQuestion) || Infinity
      const here = lastDone()
      const open = (cursor) => {
        // The newer of the account's finished run and this phone's.
        const account = reviewFromPractice(cursor, catalogueQuestions, { limit })
        const phone = reviewFromPractice(here, catalogueQuestions, { limit })
        show(phone && (!account || phone.whenMs >= account.whenMs) ? phone : account)
      }
      if (!uid) open(null)
      else getPracticeCursor(uid, paperId).then(open).catch(() => open(null))
    }
    return () => { cancelled = true }
  }, [answersMode, reviewing, loading, catalogueQuestions, attempts, uid, paperId, unlocked, freeSet, lastDone, openReview, resetAttempt, setSearchParams])

  // Links for the weak topics, read only when there are some to link.
  const hasWeakTopics = screen === SCREEN.RESULTS && (attempt.marked?.weakTopics.length || 0) > 0
  const learnerHere = Boolean(uid) && Boolean(isLearner)
    && gradeKey(userProfile?.grade) === gradeKey(paper?.grade)
  useEffect(() => {
    if (!hasWeakTopics || !paper?.grade) return undefined
    let cancelled = false
    Promise.all([
      getTopicCatalog().catch(() => null),
      learnerHere ? getGradeNoteTitles(gradeKey(paper.grade)).catch(() => []) : [],
    ]).then(([catalog, notes]) => { if (!cancelled) setTopicData({ catalog, notes }) })
      .catch(() => { /* the topics stay plain boxes */ })
    return () => { cancelled = true }
  }, [hasWeakTopics, learnerHere, paper?.grade])
  const topicLinks = useMemo(() => {
    if (!topicData || !attempt.marked) return {}
    return Object.fromEntries(attempt.marked.weakTopics.slice(0, 3).map((t) => [t.topicId, weakTopicLinks({
      topic: t.topic,
      subjects: [subjectMeta?.label, paper?.subject].filter(Boolean),
      grade: paper?.grade,
      learner: learnerHere,
      notes: topicData.notes,
      catalog: topicData.catalog,
      unlocked,
    })]))
  }, [topicData, attempt.marked, subjectMeta, paper, learnerHere, unlocked])

  // The mode choice is announced once per selection, not once per render.
  useEffect(() => {
    if (modeReported.current === mode) return
    modeReported.current = mode
    capture(QUIZ_EVENT.MODE_SELECTED, buildEventProps(QUIZ_EVENT.MODE_SELECTED, { mode, paperId }))
  }, [mode, paperId])

  const toggleBookmark = useCallback(() => {
    const next = readBookmarks()
    if (next.has(paperId)) next.delete(paperId)
    else next.add(paperId)
    try { window.localStorage.setItem(PAPER_BOOKMARKS_KEY, JSON.stringify([...next])) } catch { /* private mode */ }
    setBookmarked(next.has(paperId))
  }, [paperId])

  // A tap on the locked Exam card opens the same unlock sheet every other
  // padlock does (prices + checkout). Only a reason a purchase can fix gets a
  // handler: signed-out and empty-paper cards stay plain disabled buttons.
  const { requestUnlock } = useUnlockFlow()
  const unlockGate = unlockGateFor(examAccess.reason)
  const handleLockedExamTap = useCallback(() => {
    if (!unlockGate) return
    requestUnlock(unlockGate, {
      screen: 'paper-quiz-cover',
      paperId,
      paperYear: paper?.year || '',
      paperTitle: paper?.title || '',
    })
  }, [unlockGate, requestUnlock, paperId, paper])

  const startIn = useCallback(async (nextMode, { again = false } = {}) => {
    const options = { mode: nextMode, strictForward, questions: catalogueQuestions, freeSet, unlocked }
    const started = await (again ? startAgain(options) : attempt.start(options))
    if (!started.ok) return
    if (again) setPracticeCursor(null)
    setNotice('')
    // The run in hand is the exam that was still going, strict order included.
    if (isExam(nextMode)) { setRunningExam(null); setStrictForward(started.strictForward) }
    // The server closes a running exam when practice starts there. Practice
    // begun offline never reached it, so that exam is still going.
    else if (started.onServer) setRunningExam(null)
    setScreen(SCREEN.RUNNER)
    capture(
      isExam(nextMode) ? QUIZ_EVENT.EXAM_STARTED : QUIZ_EVENT.PRACTICE_STARTED,
      buildEventProps(isExam(nextMode) ? QUIZ_EVENT.EXAM_STARTED : QUIZ_EVENT.PRACTICE_STARTED, {
        paperId,
        questions: total,
        durationMin,
        durationSource: examSpec.durationSource,
        strictForward,
        resumed: started.resumed,
      }),
    )
  }, [attempt, startAgain, strictForward, catalogueQuestions, freeSet, unlocked, paperId, total, durationMin, examSpec.durationSource])
  const handleStart = useCallback(() => startIn(mode), [startIn, mode])
  const handleStartAgain = useCallback(() => startIn(QUIZ_MODE.PRACTICE, { again: true }), [startIn])
  const handleCarryOnExam = useCallback(() => {
    setMode(QUIZ_MODE.EXAM)
    return startIn(QUIZ_MODE.EXAM)
  }, [startIn])

  const handleChoose = useCallback((question, index) => {
    const correct = isExam(mode)
      ? null
      : correctIndexOf(question) === index
    attempt.choose({ question, index, reveal: !isExam(mode) })
    if (!isExam(mode)) {
      capture(QUIZ_EVENT.PRACTICE_ANSWER, buildEventProps(QUIZ_EVENT.PRACTICE_ANSWER, { paperId, correct }))
      capture(QUIZ_EVENT.COACHING_SHOWN, buildEventProps(QUIZ_EVENT.COACHING_SHOWN, {
        paperId,
        approved: question?.explanationStatus === 'approved',
        hasDistractorCopy: Boolean(question?.distractors && Object.keys(question.distractors).length),
      }))
    }
    return correct === true
  }, [attempt, mode, paperId])

  const handleSubmit = useCallback(async ({ reason }) => {
    const out = await attempt.submit({ questions: attempt.questions })
    if (!out.ok) return
    setScreen(SCREEN.RESULTS)
    // Nothing left to carry on, whatever the account said when it was read.
    if (!isExam(mode) && !attempt.isFixup) setPracticeCursor(null)
    // Handed in blank is not a win, and is not a study day either.
    const worked = Object.keys(attempt.answers).length > 0
    if (worked) publishLearnerWin({ event: WIN.QUIZ })
    if (isExam(mode)) {
      // The streak and the XP are recorded by this channel's listener: the
      // attempt itself is written by the server, and this route writes nothing.
      // Practice is not recorded.
      if (worked && uid && countsForHistory(out.result)) {
        publishPaperExamMarked({
          uid,
          attemptId: out.result.id,
          percentage: Number(out.result.score.percent),
          at: Number(out.result.submittedAtMs) || Date.now(),
        })
      }
      setHistoryVersion((v) => v + 1)
      capture(
        reason === 'timeup' ? QUIZ_EVENT.EXAM_TIMEUP : QUIZ_EVENT.EXAM_SUBMITTED,
        buildEventProps(reason === 'timeup' ? QUIZ_EVENT.EXAM_TIMEUP : QUIZ_EVENT.EXAM_SUBMITTED, {
          paperId,
          percent: out.marked?.percent,
          blanks: out.marked?.blanks,
          answered: Object.keys(attempt.answers).length,
          timeUsedSec: out.timeUsedSec,
        }),
      )
    }
  }, [attempt, mode, paperId, uid])

  const handleAbandon = useCallback(async () => {
    capture(QUIZ_EVENT.EXAM_ABANDONED, buildEventProps(QUIZ_EVENT.EXAM_ABANDONED, {
      paperId,
      answered: Object.keys(attempt.answers).length,
      secondsIn: attempt.secondsIn(),
    }))
    await attempt.abandon()
    setRunningExam(null)
    setScreen(SCREEN.COVER)
  }, [attempt, paperId])

  // The second tap of a double tap on "Leave for now" lands on the cover, where
  // Practice (which ends the exam) sits under the finger. It is not counted.
  const leftAtRef = useRef(-Infinity)
  const ignoreSecondTap = (e) => {
    if (tapClock.now() - leftAtRef.current >= TAP_GUARD_MS) return
    e.preventDefault()
    e.stopPropagation()
  }

  // The exam goes on without them, so nothing here may touch `abandon`.
  const handleLeaveForNow = useCallback(() => {
    const run = leaveForNow()
    leftAtRef.current = tapClock.now()
    setNow(Date.now())
    setRunningExam(run)
    setScreen(SCREEN.COVER)
  }, [leaveForNow])

  const handleSwitchToPractice = useCallback(async () => {
    setMode(QUIZ_MODE.PRACTICE)
    const started = await attempt.start({
      mode: QUIZ_MODE.PRACTICE, strictForward: false, questions: catalogueQuestions, freeSet, unlocked,
    })
    if (started.ok) setScreen(SCREEN.RUNNER)
    else setScreen(SCREEN.COVER)
  }, [attempt, catalogueQuestions, freeSet, unlocked])

  const handleFixup = useCallback(() => {
    const ids = attempt.marked?.rows.filter((r) => !r.correct).map((r) => r.questionId) || []
    capture(QUIZ_EVENT.FIXUP_STARTED, buildEventProps(QUIZ_EVENT.FIXUP_STARTED, { paperId, count: ids.length }))
    setMode(QUIZ_MODE.PRACTICE)
    attempt.startFixup(ids)
    setReview(null)
    leaveAnswers()
    setScreen(SCREEN.RUNNER)
  }, [attempt, paperId, leaveAnswers])

  const handleRetry = useCallback(() => {
    attempt.reset()
    setReview(null)
    leaveAnswers()
    setScreen(SCREEN.COVER)
  }, [attempt, leaveAnswers])

  // ── Render ─────────────────────────────────────────────────────────────

  // Opening their answers: the cover would only flash past.
  const openingAnswers = Boolean(answersMode && (uid || answersMode === QUIZ_MODE.PRACTICE) && !error && onCover && !reviewing)

  if (loading || openingAnswers || error || !paper) {
    const waiting = loading || openingAnswers
    return (
      <div className="pq">
        <div className="pq-cover">
          <div className="pq-cover-inner">
            <LearnerBackButton label={back.label} onClick={back.go} />
            {waiting ? (
              <LearnerLoading
                className="pq-wait"
                label={openingAnswers ? 'Opening your answers…' : 'Opening the quiz…'}
                onRetry={loading ? () => setLoadTry((n) => n + 1) : undefined}
              />
            ) : (
              <div className="pq-failed">
                <h1 className="pq-title">{error === NOT_FOUND ? 'Paper not found' : 'Quiz not available'}</h1>
                <p className="pq-tagline">{error || 'We could not load this quiz.'}</p>
                <div className="lhx-btn-stack">
                  <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={goToPapers}>
                    See all past papers
                  </button>
                  {error === NOT_FOUND && instead && (
                    <Link to={`/papers/${instead.id}/quiz`} className="lhx-btn lhx-btn-second lhx-btn-block">
                      {insteadLabel(instead, PAPER_SUBJECTS.find((s) => s.id === instead.subject)?.label)}
                    </Link>
                  )}
                  {error !== NOT_FOUND && error !== LEARNER_QUIZ_PENDING_TEXT && (
                    <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => setLoadTry((n) => n + 1)}>
                      Try again
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (screen === SCREEN.RUNNER && attempt.ready) {
    return (
      <div style={displayVars.style} {...displayVars.attrs}>
        <SeoHelmet
          title={`${paper.title} — ${isExam(mode) ? 'exam' : 'practice'}`}
          description={`Sitting the ${paper.title} past paper.`}
          path={`/papers/${paperId}/quiz`}
          noIndex
        />
        <QuizRunner
          mode={mode}
          questions={attempt.questions}
          attempt={attempt.record}
          clockOffsetMs={attempt.clockOffsetMs}
          answers={attempt.answers}
          flags={attempt.flags}
          revealed={attempt.revealed}
          strictForward={strictForward}
          currentIndex={attempt.currentIndex}
          resumed={attempt.resumed}
          readAloud={readAloud}
          submitting={attempt.submitting}
          submitError={attempt.submitError}
          freeSet={freeSet}
          unlocked={unlocked}
          onChoose={handleChoose}
          onNavigate={attempt.goTo}
          onToggleFlag={attempt.toggleFlag}
          onSubmit={handleSubmit}
          onAbandon={handleAbandon}
          onSwitchToPractice={handleSwitchToPractice}
          onLeaveForNow={handleLeaveForNow}
          onExit={() => setScreen(SCREEN.COVER)}
          report={uid && paper?.quizId ? {
            uid,
            surface: 'past_paper',
            quizId: paper.quizId,
            context: paper.title || '',
          } : null}
        />
      </div>
    )
  }

  if (screen === SCREEN.RESULTS && attempt.marked) {
    return (
      <>
        <SeoHelmet
          title={`${paper.title} — results`}
          description={`Your score on the ${paper.title} past paper.`}
          path={`/papers/${paperId}/quiz`}
          noIndex
        />
        <QuizResults
          paper={paper}
          mode={mode}
          marked={attempt.marked}
          questions={attempt.questions}
          timeUsedSec={attempt.timeUsedSec}
          flagCount={review ? review.flagCount : Object.keys(attempt.flags).length}
          reason={attempt.finishReason}
          unverifiedTiming={attempt.record?.unverifiedTiming}
          boardNote={attempt.boardNote}
          boardPoints={attempt.boardPoints}
          fixup={attempt.isFixup}
          review={review}
          topicLinks={topicLinks}
          freeSet={freeSet}
          unlocked={unlocked}
          visitor={!uid}
          onFixup={handleFixup}
          onRetry={handleRetry}
          onDone={goToPapers}
          back={back}
          onOpenNote={(topicId) => capture(QUIZ_EVENT.NOTE_OPENED, buildEventProps(QUIZ_EVENT.NOTE_OPENED, { paperId, topicId }))}
          onOpenGame={(slug) => capture(QUIZ_EVENT.GAME_OPENED, buildEventProps(QUIZ_EVENT.GAME_OPENED, { paperId, slug }))}
        />
      </>
    )
  }

  return (
    <div onClickCapture={ignoreSecondTap} className="pq">
      <SeoHelmet
        title={`${paper.title} — past-paper quiz`}
        description={`Practise ${paper.title} with instant feedback, or sit it as a timed exam.`}
        path={`/papers/${paperId}/quiz`}
      />
      {notLive && (
        <p role="note" className="mx-auto max-w-xl px-4 py-2 text-center text-sm font-bold rounded-xl border-2 border-amber-300 bg-amber-50 text-amber-900">
          Preview. This quiz is not live yet, so learners cannot open it.
        </p>
      )}
      <PaperQuizCover
        paper={paper}
        totalQuestions={total}
        durationMin={durationMin}
        durationExact={examSpec.exact}
        subjectLabel={subjectMeta?.label}
        history={history}
        running={running}
        place={place}
        onStartAgain={handleStartAgain}
        lastPractice={lastPractice}
        foundPractice={foundPractice}
        onKeepFound={() => { claimVisitorWork(paperId, uid); setKept((n) => n + 1) }}
        onOpenPracticeAnswers={() => navigate(answersPath(paperId, QUIZ_MODE.PRACTICE))}
        notice={notice || settled?.words || ''}
        practiceFeatures={practiceFeatures}
        examAccess={examAccess}
        mode={mode}
        onModeChange={setMode}
        onLockedExamTap={unlockGate ? handleLockedExamTap : undefined}
        strictForward={strictForward}
        onStrictForwardChange={setStrictForward}
        onStart={handleStart}
        onCarryOnExam={handleCarryOnExam}
        starting={attempt.starting}
        startError={attempt.startError}
        bookmarked={bookmarked}
        onToggleBookmark={toggleBookmark}
        onOpenAnswers={() => navigate(answersPath(paperId, QUIZ_MODE.EXAM))}
        back={back}
      />
    </div>
  )
}

/** Re-exported for the tests, which drive the marking without a DOM. */
export { markPaper, fromServerRows, clockOffset, resumeIndex }
