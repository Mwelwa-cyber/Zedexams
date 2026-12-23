/**
 * Typed answers between the input boxes and submit.
 *
 * The runner keeps what is in a box (`shortText`) apart from what has been
 * answered (`answers`). These rules join the two, so an answer the learner can
 * see on the screen always counts, whether or not they pressed Save or Check.
 *
 * Pure: no React, no network. The AI marker is passed in.
 */
import { isAnswerPending, isNumericType, isTextAnswerType } from '../../../utils/quizScoring.js'

/**
 * A copy of `list` with `value` at `index`. Rows before it that were never
 * filled get `filler`, never `undefined`: Firestore refuses an array that
 * holds `undefined`, so a skipped first blank used to block the whole submit.
 */
export function setRowAnswer(list, index, value, filler = '') {
  const prev = Array.isArray(list) ? list : []
  const next = Array.from({ length: Math.max(prev.length, index + 1) }, (_, i) => prev[i] ?? filler)
  next[index] = value
  return next
}

/** What a numeric box holds as an answer, or null when it is not a number. */
export function numericAnswer(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const value = Number(text)
  return Number.isFinite(value) ? { value } : null
}

/** `answers` plus everything typed in a box that has no saved answer yet. */
export function withTypedAnswers(questions, answers, shortText) {
  const merged = { ...answers }
  for (const question of questions || []) {
    if (merged[question.id] !== undefined) continue
    if (isNumericType(question.type)) {
      const answer = numericAnswer(shortText?.[question.id])
      if (answer) merged[question.id] = answer
    } else if (isTextAnswerType(question.type)) {
      const text = String(shortText?.[question.id] ?? '').trim()
      if (text) merged[question.id] = { text }
    }
  }
  return merged
}

/**
 * Mark the text answers nobody has marked yet. `check(question, text)` returns
 * the marker's verdict; one that fails or cannot mark leaves the answer
 * pending, never wrong. Resolves to a new answers map and never rejects.
 */
export async function markTypedAnswers(questions, answers, check) {
  const unmarked = (questions || []).filter((question) => {
    const answer = answers?.[question.id]
    return isTextAnswerType(question.type)
      && String(answer?.text ?? '').trim()
      && typeof answer.correct !== 'boolean'
      // Already tried and could not be marked: do not make the learner wait again.
      && answer.pending !== true
      && isAnswerPending(answer)
  })
  if (!unmarked.length) return answers
  const marked = await Promise.all(unmarked.map(async (question) => {
    const text = answers[question.id].text
    try {
      const verdict = await check(question, text)
      return typeof verdict?.correct === 'boolean' && verdict.graded !== false
        ? { text, correct: verdict.correct }
        : { text, pending: true }
    } catch {
      return { text, pending: true }
    }
  }))
  const next = { ...answers }
  unmarked.forEach((question, i) => { next[question.id] = marked[i] })
  return next
}
