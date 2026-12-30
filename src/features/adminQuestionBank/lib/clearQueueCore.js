/**
 * What "Clear the waiting list" does with each question already in the review
 * queue. Pure, so every rule is unit-tested.
 *
 * Auto-approve (agentControl/qix.autoApprove) only acts while the checker is
 * reading a NEW question. Questions checked before it was turned on, and every
 * possible duplicate, stay in the queue until somebody deals with them.
 */
import { isAnswerMissing } from '../../../utils/quizValidation.js'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import { answerInDoubt, canEditAsPlainText } from './reviewQueueCore.js'

/** 'approve' | 'duplicate' (look at the original first) | 'keep' (a person decides). */
export function queueStep(row, question) {
  if (!question) return 'keep'
  if (row?.reviewStatus === 'duplicate') return row.duplicateOf ? 'duplicate' : 'keep'
  if (row?.reviewStatus !== 'needs_admin') return 'keep'
  if (isAnswerMissing(question)) return 'keep'
  const ai = row.aiReview || {}
  if (ai.recommendation !== 'approve' && ai.recommendation !== 'needs_admin') return 'keep'
  // A check that failed to run leaves no scores. It is not a verdict.
  return ai.scores && !answerInDoubt(row) ? 'approve' : 'keep'
}

const WORD_TYPES = new Set(['mcq', 'tf', 'short_answer'])
// Anything beyond words and choices. Two rows with one of these are never
// called the same: their pictures or tables cannot be compared here.
const EXTRAS = [
  'imageUrl', 'imageDiagram', 'images', 'diagramText', 'diagramLabels', 'tableData', 'subParts', 'tickPage',
  'passage', 'passageJSON', 'sharedInstruction', 'sharedInstructionJSON', 'statements', 'wordBank',
]

function holdsSomething(value) {
  if (value == null || value === '' || value === false) return false
  if (Array.isArray(value)) return value.some(holdsSomething)
  if (typeof value === 'object') return Object.values(value).some(holdsSomething)
  return true
}

/** The words of a field, or its stored form when it has maths or formatting. */
function words(value) {
  if (!canEditAsPlainText(value, extractRichTextPlain)) {
    return `raw:${typeof value === 'string' ? value : JSON.stringify(value)}`
  }
  return extractRichTextPlain(value).replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Everything that makes a question itself, or null when words alone cannot tell. */
function identity(q) {
  if (!q || !WORD_TYPES.has(q.type || 'mcq') || isAnswerMissing(q)) return null
  // It may have lost a map or passage it shared (utils/bankSharedPart.js).
  if (!('passage' in q)) return null
  if (EXTRAS.some((field) => holdsSomething(q[field]))) return null
  if ((q.optionMedia || []).some((m) => m?.imageUrl || m?.diagram)) return null
  const stem = words(q.text)
  if (!stem || /<img\b|"image"/i.test(stem)) return null
  const type = q.type || 'mcq'
  const options = Array.isArray(q.options) ? q.options.map(words) : []
  const answer = type === 'short_answer' ? words(String(q.correctAnswer ?? '')) : options[Number(q.correctAnswer)]
  if (type !== 'short_answer' && !answer) return null
  return JSON.stringify([type, stem, [...options].sort(), answer])
}

/**
 * True only when both say the same thing, offer the same choices (in any order)
 * and mark the same answer. Stricter than the checker's own duplicate test,
 * which drops signs: to it, 3 + 4 and 3 - 4 are one question.
 */
export function isSameQuestion(a, b) {
  const left = identity(a)
  return left !== null && left === identity(b)
}
