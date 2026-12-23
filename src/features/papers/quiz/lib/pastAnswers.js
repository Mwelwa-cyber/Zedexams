/**
 * "See my answers": a paper the learner already finished, opened again.
 *
 * Built from what is already saved: a finished exam attempt holds the answers
 * and the score the server gave, and a finished practice run's cursor holds
 * the answers it was closed with. The questions are the paper's own, read now,
 * so one taken off the paper since cannot be shown (an answer is saved under
 * the question's id, with no number or words to name it by). `changed` says
 * the paper is not quite the one they sat, and the page says so.
 *
 * The score shown is the one the server recorded, never a new one: a question
 * edited since must not change a result the learner was already given.
 *
 * Pure: node-tested (test:paper-attempts), no React, no Firebase.
 */
import { markPaper } from './attemptMarking.js'
import { cleanAnswers } from './attemptResume.js'
import { countsForHistory } from './attemptHistory.js'
import { QUIZ_MODE } from './quizModes.js'

/** The exam or practice run a `?answers=` link asks to see, or null. */
export function answersModeFromSearch(search) {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search || ''))
  const v = params.get('answers')
  return v === QUIZ_MODE.EXAM || v === QUIZ_MODE.PRACTICE ? v : null
}

/** The page that shows a paper's marked answers. */
export function answersPath(paperId, mode) {
  return `/papers/${paperId}/quiz?answers=${mode === QUIZ_MODE.PRACTICE ? QUIZ_MODE.PRACTICE : QUIZ_MODE.EXAM}`
}

function ms(v) {
  if (typeof v?.toMillis === 'function') return Number(v.toMillis()) || 0
  return Number.isFinite(v) ? v : 0
}

/** The newest attempt that counts as a result (the rows are newest first). */
export function newestResult(attempts) {
  return (Array.isArray(attempts) ? attempts : []).find(countsForHistory) || null
}

/** Was a question they answered taken off the paper since? */
function lostQuestions(answers, questions) {
  const have = new Set(questions.map((q) => String(q?.id)))
  return Object.keys(answers).some((id) => !have.has(String(id)))
}

/** A finished exam attempt, ready for the results screen, or null. */
export function reviewFromAttempt(attempt, questions) {
  const list = Array.isArray(questions) ? questions : []
  if (!countsForHistory(attempt) || list.length === 0) return null
  const answers = cleanAnswers(attempt.answers)
  const marked = markPaper({ questions: list, answers })
  const total = Number(attempt.score.total) || marked.total
  const right = Number.isFinite(Number(attempt.score.right)) ? Number(attempt.score.right) : marked.right
  return {
    mode: QUIZ_MODE.EXAM,
    questions: list,
    answers,
    marked: {
      ...marked,
      right,
      total,
      percent: Math.round(Number(attempt.score.percent)),
      blanks: Math.max(0, total - Object.keys(answers).length),
    },
    changed: lostQuestions(answers, list) || right !== marked.right || total !== marked.total,
    timeUsedSec: Number.isFinite(Number(attempt.timeUsedSec)) ? Number(attempt.timeUsedSec) : null,
    flagCount: Array.isArray(attempt.flags) ? attempt.flags.length : 0,
    unverifiedTiming: attempt.unverifiedTiming === true,
    whenMs: ms(attempt.submittedAtMs) || ms(attempt.startedAtMs),
  }
}

/**
 * A finished practice run, or null when there is none. `limit` is how many
 * questions this learner practises (the free set, or the whole paper); a
 * question answered beyond it is shown too.
 */
export function reviewFromPractice(cursor, questions, { limit = Infinity } = {}) {
  if (cursor?.finished !== true) return null
  const answers = cleanAnswers(cursor.answered)
  const list = (Array.isArray(questions) ? questions : [])
    .filter((q, i) => i < limit || answers[q?.id] !== undefined)
  if (list.length === 0 || Object.keys(answers).length === 0) return null
  return {
    mode: QUIZ_MODE.PRACTICE,
    questions: list,
    answers,
    marked: markPaper({ questions: list, answers }),
    changed: lostQuestions(answers, list),
    timeUsedSec: null,
    flagCount: 0,
    unverifiedTiming: false,
    whenMs: ms(cursor.updatedAt),
  }
}
