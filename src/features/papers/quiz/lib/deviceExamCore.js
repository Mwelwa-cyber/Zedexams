/**
 * What to do with an exam this phone still holds answers for.
 *
 * A learner can answer an exam with no internet, close the app and open it
 * again after the time is over. The answers were given in time, but the server
 * never got them, and the next Start on the paper would mark the exam without
 * them. So the phone's copy is settled first (services/deviceExam.js); the
 * decisions and the words are here.
 *
 * Pure: node-tested (test:paper-device-exam), no storage, no Firebase.
 */
import { cleanAnswers, mergeResumedAnswers } from './attemptResume.js'

/** After this long nobody is waiting to hear how an old exam went. */
const TELL_FOR_MS = 48 * 60 * 60 * 1000

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Has the exam's own time run out? `run` keeps the server's end time and how far this phone's clock is off. */
export function examTimeOver({ expiresAtMs, clockOffsetMs = 0 } = {}, nowMs = Date.now()) {
  const end = Number(expiresAtMs)
  if (!(end > 0)) return false
  return nowMs + (Number(clockOffsetMs) || 0) > end
}

/** Answers on this phone for one exam. `known` is false for a copy made before the end time was kept with it. */
export function deviceExam(run, nowMs = Date.now()) {
  const answered = Object.keys(cleanAnswers(run?.answers)).length
  if (!run?.attemptId || run.mode === 'practice' || answered === 0) return null
  return {
    attemptId: run.attemptId,
    answered,
    known: Number(run.expiresAtMs) > 0,
    over: examTimeOver(run, nowMs),
    expiresAtMs: Number(run.expiresAtMs) > 0 ? Number(run.expiresAtMs) - (Number(run.clockOffsetMs) || 0) : 0,
  }
}

/**
 * The exam still running as the cover tells it: the server's row with this
 * phone's answers counted too. Offline, the phone's own copy stands in.
 */
export function runningWithDevice(row, run, { offline = false, nowMs = Date.now() } = {}) {
  const mine = deviceExam(run, nowMs)
  if (row) {
    if (!mine || mine.attemptId !== row.id) return row
    const all = new Set([...(row.answeredIds || []), ...Object.keys(cleanAnswers(run.answers))])
    return { ...row, answered: Math.max(row.answered, all.size) }
  }
  if (!offline || !mine?.known || mine.over) return null
  return { id: mine.attemptId, expiresAtMs: mine.expiresAtMs, answered: mine.answered }
}

/**
 * What the server still needs, given the attempt as it stands there.
 *
 * `send` is only what this phone holds and the server does not, or holds
 * older: an answer changed later on another phone is left alone.
 *
 *   hand-in   time is over and the server has not closed it: hand it in
 *   save      still running: send the answers and leave the clock alone
 *   check     the phone cannot tell. It was measured slow at Start and may have
 *             been put right since, so handing in could end a running exam.
 *             Send the answers and ask the server what time it is.
 *   closed    already marked. `lost` answers reached it too late to count.
 *             Nothing can add them, or anybody could add answers after the end.
 *   forget    ended by the learner with no score
 *
 * With no `attempt` (it could not be read) the phone's own copy decides.
 * `serverNowMs` is the server's time when it is known: then nothing is guessed.
 */
export function planDeviceExam({ run, attempt, nowMs = Date.now(), serverNowMs = null }) {
  const clockOffsetMs = Number(run?.clockOffsetMs) || 0
  const next = (expiresAtMs) => {
    if (serverNowMs) return examTimeOver({ expiresAtMs }, serverNowMs) ? 'hand-in' : 'save'
    if (!examTimeOver({ expiresAtMs, clockOffsetMs }, nowMs)) return 'save'
    return examTimeOver({ expiresAtMs }, nowMs) ? 'hand-in' : 'check'
  }
  if (!attempt) return { action: next(run?.expiresAtMs), send: cleanAnswers(run?.answers) }
  const { toPatch: send } = mergeResumedAnswers({
    serverAnswers: attempt.answers,
    serverUpdatedAtMs: attempt.updatedAtMs,
    local: run,
    attemptId: run?.attemptId,
    mode: 'exam',
    clockOffsetMs,
  })
  if (attempt.status === 'in_progress') return { action: next(attempt.expiresAtMs), send }
  if (attempt.status === 'submitted' || attempt.status === 'expired') {
    return { action: 'closed', send: {}, lost: Object.keys(send).length }
  }
  return { action: 'forget', send: {} }
}

/** One line for the learner about a settled exam, or '' when there is nothing to say. */
export function settledExamWords({ score, status, answered = 0, lost = 0, savedAtMs = 0 } = {}, nowMs = Date.now()) {
  const right = Number(score?.right)
  const total = Number(score?.total)
  if (!Number.isFinite(right) || !(total > 0)) return ''
  if (Number(savedAtMs) > 0 && nowMs - savedAtMs > TELL_FOR_MS) return ''
  const got = `You got ${right} of ${total}.`
  if (lost > 0) {
    return `Your exam was marked before ${plural(lost, 'answer')} on this phone reached us, so ${lost === 1 ? 'it was' : 'they were'} not counted. ${got}`
  }
  if (status === 'submitted') return `Your exam was handed in. ${got}`
  return `Your exam time ran out. We handed in your ${plural(answered, 'answer')}. ${got}`
}

/** What the cover says while an exam's answers wait here for the internet. */
export function waitingExamWords(mine) {
  if (!mine) return ''
  return `Your exam is not marked yet. Your ${plural(mine.answered, 'answer')} ${mine.answered === 1 ? 'is' : 'are'} safe on this phone. We hand ${mine.answered === 1 ? 'it' : 'them'} in when you open the app with internet.`
}
