/**
 * Sending the server what this phone still holds about an exam: answers given
 * without internet, and exams the learner chose not to count.
 *
 * It must run before anything else starts on the paper, because the server
 * closes an exam whose time is over at the next Start and marks it on the
 * answers it has. It also runs when the app opens and when the internet comes
 * back (hooks/useResultOutboxSync.js), so the answers do not wait for the
 * learner to open that paper again.
 */
import { doc, getDocFromServer } from 'firebase/firestore'
import { auth, db } from '../../../../firebase/config'
import { resolveVisitorId } from '../../../../utils/visitorId'
import { publishPaperExamMarked } from '../../../../shared/utils/paperExamMarked'
import { countsForHistory } from '../lib/attemptHistory'
import { deviceExam, planDeviceExam, settledExamWords } from '../lib/deviceExamCore'
import { clearRun, examRunsOf, readRun } from '../lib/deviceRuns'
import { QUIZ_MODE } from '../lib/quizModes'
import { QUIZ_CALL, abandonAttempt, patchAttempt, submitAttempt } from './paperQuizService'

const ABANDON_PREFIX = 'zedexams:paperQuizAbandon:'

// ── Exams left with "no score" while the server could not be told ─────────

function abandonKey(uid) {
  return `${ABANDON_PREFIX}${resolveVisitorId(uid)}`
}

export function readPendingAbandons(uid) {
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

/**
 * The server said no, rather than not being reached: there is nothing to retry.
 * "Not your attempt" is not that. On a shared phone it means another child has
 * signed in meanwhile, and this one's answers are still waiting.
 */
function settledCall(res) {
  return Boolean(res?.ok) || res?.reason === QUIZ_CALL.UNAVAILABLE
}

/** A call goes out as whoever is signed in now, so each one asks first. */
const signedInAs = (uid) => auth.currentUser?.uid === uid
const OTHER_ACCOUNT = { ok: false, reason: QUIZ_CALL.UNAUTHENTICATED }

/** End an exam with no score. Noted first, so closing the app while the call hangs keeps the choice. */
export async function endWithNoScore(uid, { attemptId, paperId }) {
  const others = () => readPendingAbandons(uid).filter((a) => a.attemptId !== attemptId)
  writePendingAbandons(uid, [...others(), { attemptId, paperId }])
  if (settledCall(await abandonAttempt({ attemptId }))) writePendingAbandons(uid, others())
}

/**
 * Send the waiting ones, or only one paper's when `paperId` is given.
 * Resolves to a failed result, or null when the server has them all.
 */
export async function sendPendingAbandons(uid, paperId = null) {
  let failed = null
  for (const item of readPendingAbandons(uid)) {
    if (paperId && item.paperId !== paperId) continue
    if (!signedInAs(uid)) return OTHER_ACCOUNT
    const res = await abandonAttempt({ attemptId: item.attemptId })
    if (settledCall(res)) {
      writePendingAbandons(uid, readPendingAbandons(uid).filter((a) => a.attemptId !== item.attemptId))
    } else failed = res
  }
  return failed
}

// ── Answers given without internet ───────────────────────────────────────

// The exam open on screen hands itself in; nothing here may do it as well.
let onScreen = null
export function examOnScreen(attemptId) { onScreen = attemptId || null }

const inFlight = new Map()

/**
 * Settle this phone's exam on one paper with the server.
 *
 * @returns {Promise<null | {state: 'running'|'failed'|'marked', reason?: string, words?: string}>}
 *   null when the phone holds nothing. `failed` means answers are waiting and
 *   nothing may be started on the paper yet; `marked` carries what to tell the
 *   learner. Never rejects.
 */
export function settleDeviceExam(paperId, uid) {
  if (!uid || !paperId) return Promise.resolve(null)
  const key = `${uid}:${paperId}`
  if (!inFlight.has(key)) {
    inFlight.set(key, settle(paperId, uid)
      .catch((err) => {
        console.warn('[paperQuiz] could not settle the exam on this phone', err?.message || err)
        return { state: 'failed', reason: QUIZ_CALL.FAILED }
      })
      .finally(() => inFlight.delete(key)))
  }
  return inFlight.get(key)
}

async function settle(paperId, uid) {
  const run = readRun(paperId, uid, QUIZ_MODE.EXAM)
  const mine = deviceExam(run)
  if (!mine || mine.attemptId === onScreen) return null
  if (readPendingAbandons(uid).some((a) => a.attemptId === mine.attemptId)) return null
  // Still running: Start resumes it with these answers, so a failure here
  // stops nothing.
  const failed = (reason) => ({ state: mine.known && !mine.over ? 'running' : 'failed', reason })
  if (navigator.onLine === false) return failed(QUIZ_CALL.OFFLINE)

  // Best effort: a read that fails (or is refused, as one for an attempt that
  // is not there is) leaves the phone's copy to decide, and the call below
  // gives the server's answer.
  const read = () => getDocFromServer(doc(db, 'paperQuizAttempts', mine.attemptId))
    .then((snap) => snap.data() || null)
    .then((row) => row && { ...row, updatedAtMs: row.updatedAt?.toMillis?.() ?? null })
    .catch(() => null)
  let attempt = await read()
  let plan = planDeviceExam({ run, attempt })
  const told = { answered: mine.answered, savedAtMs: run.savedAtMs }
  if (!signedInAs(uid)) return failed(OTHER_ACCOUNT.reason)

  if (plan.action === 'save' || plan.action === 'check') {
    const res = plan.action === 'check' || Object.keys(plan.send).length
      ? await patchAttempt({ attemptId: mine.attemptId, answers: plan.send })
      : { ok: true }
    if (!settledCall(res)) return failed(res.reason)
    if (plan.action === 'save') return { state: 'running' }
    // The save stamped the exam with the server's own time. Read it back.
    attempt = await read()
    if (!attempt?.updatedAtMs) return { state: 'running' }
    plan = planDeviceExam({ run, attempt, serverNowMs: attempt.updatedAtMs })
    if (plan.action === 'save') return { state: 'running' }
    if (!signedInAs(uid)) return failed(OTHER_ACCOUNT.reason)
  }
  if (plan.action === 'hand-in') {
    const res = await submitAttempt({ attemptId: mine.attemptId, answers: plan.send })
    if (!res.ok && !settledCall(res)) return failed(res.reason)
    forget(paperId, uid, mine.attemptId)
    if (!res.ok) return null
    return marked({ uid, attemptId: mine.attemptId, result: { ...res.data, mode: QUIZ_MODE.EXAM }, told })
  }
  forget(paperId, uid, mine.attemptId)
  if (plan.action !== 'closed') return null
  return marked({ uid, attemptId: mine.attemptId, result: attempt, told: { ...told, lost: plan.lost } })
}

/** Drop the phone's copy, unless a new exam has taken its place meanwhile. */
function forget(paperId, uid, attemptId) {
  if (readRun(paperId, uid, QUIZ_MODE.EXAM)?.attemptId === attemptId) clearRun(paperId, uid, QUIZ_MODE.EXAM)
}

function marked({ uid, attemptId, result, told }) {
  if (countsForHistory(result)) {
    // The day the work was done, not the day it was sent.
    publishPaperExamMarked({ uid, attemptId, percentage: Number(result.score.percent), at: told.savedAtMs })
  }
  return { state: 'marked', words: settledExamWords({ ...told, score: result.score, status: result.status }) }
}

/** Every exam this phone holds for one learner. Resolves to what there is to tell them. */
export async function settleDeviceExams(uid) {
  await sendPendingAbandons(uid)
  const words = []
  for (const paperId of examRunsOf(uid)) {
    if (!signedInAs(uid)) break
    const out = await settleDeviceExam(paperId, uid)
    if (out?.words) words.push(out.words)
  }
  return words
}
