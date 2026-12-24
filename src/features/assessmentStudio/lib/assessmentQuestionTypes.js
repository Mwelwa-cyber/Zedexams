/**
 * Canonical question-type constants shared by the studio's inline card select
 * (AssessmentQuestionBlock), the EditorSlide select (AssessmentSlideOvers),
 * and the passage-child type select (AssessmentBlocks).
 *
 * Single source of truth — add a type here and it appears everywhere.
 */

import { getRichPlainText, optionPlainText } from '../../../../functions/shared/text/richPlainText.js'
import { latexToUnicode } from '../../../utils/latexToUnicode.js'

/**
 * All 9 studio question types with display labels. Used to build <select>
 * option lists consistently across every type picker in the studio.
 */
export const STUDIO_QUESTION_TYPE_OPTIONS = [
  { value: 'mcq',          label: 'Multiple choice' },
  { value: 'tf',           label: 'True / False' },
  { value: 'short_answer', label: 'Short answer' },
  { value: 'diagram',      label: 'Structured / diagram' },
  { value: 'essay',        label: 'Essay' },
  { value: 'numeric',      label: 'Numeric / calculation' },
  { value: 'matching',     label: 'Matching' },
  { value: 'sequence',     label: 'Sequence / ordering' },
  { value: 'fill_blanks',  label: 'Fill in the blanks' },
]

/**
 * Fold legacy quiz-path type aliases onto the studio canonical for <select>
 * display. Bank-inserted questions may carry 'fill' or 'short' (from the quiz
 * editor path — see src/utils/questionType.js:34-37); coerce them to the
 * studio canonical so the select always shows a recognised option.
 *
 * NOTE: The tolerance branches in AssessmentSlideOvers.jsx and
 * AssessmentQuestionBlock.jsx that handle 'fill' / 'short' at render time are
 * intentionally kept — they serve legacy content already in Firestore.
 */
export function typeSelectValue(type) {
  if (type === 'fill' || type === 'fill_blank' || type === 'fill_in_blank') return 'fill_blanks'
  if (type === 'short') return 'short_answer'
  if (type === 'true_false' || type === 'truefalse') return 'tf'
  return type || 'mcq'
}

// Types whose correctAnswer is an INDEX into the choices, not text.
const CHOICE_TYPES = new Set(['mcq', 'multiple_choice', 'tf', 'true_false'])

/** Is this value a formatted answer — a Tiptap doc, live or as stored JSON? */
export function isRichAnswer(value) {
  if (value && typeof value === 'object') return true
  if (typeof value !== 'string' || !value.trimStart().startsWith('{')) return false
  try { return JSON.parse(value)?.type === 'doc' } catch { return false }
}

/**
 * A stored answer as the text a plain input or textarea can show. A formatted
 * answer is written out as readable text; a plain string is returned as typed.
 */
export function answerFieldText(value) {
  if (!isRichAnswer(value)) return String(value ?? '')
  const text = getRichPlainText(value)
  return /[\\^_]/.test(text) ? latexToUnicode(text) : text
}

/** The correct choice of a choice question, as text ('' when it has none). */
function correctOptionText(question) {
  const index = question.correctAnswer
  const options = Array.isArray(question.options) ? question.options : []
  const text = optionPlainText(options[index])
  if (text.trim()) return /[\\^_]\{|\\[a-z]/i.test(text) ? latexToUnicode(text).trim() : text.trim()
  if (question.type === 'tf' || question.type === 'true_false') return ['True', 'False'][index] ?? ''
  return ''
}

/**
 * The answer a written question starts with after a type change. A choice
 * question's answer is an option INDEX, so it becomes that option's text — the
 * index itself would print in the marking key as if it were the answer.
 */
function writtenAnswer(question) {
  const value = question.correctAnswer
  const isChoice = question.type
    ? CHOICE_TYPES.has(question.type)
    : Array.isArray(question.options) && question.options.length > 0
  if (typeof value === 'number' && isChoice) return correctOptionText(question)
  return answerFieldText(value)
}

/** The option a written answer names, so switching to and fro keeps the key. */
function matchingOptionIndex(question) {
  const want = answerFieldText(question.correctAnswer).trim().toLowerCase()
  if (!want || !Array.isArray(question.options)) return 0
  const index = question.options.findIndex(option => optionPlainText(option).trim().toLowerCase() === want)
  return index === -1 ? 0 : index
}

/**
 * Build a patch object for a type change on an existing question. Seeds ONLY
 * the type-specific fields that are missing on the question, so existing
 * content (text, marks, topic) is never overwritten. Mirrors the handleBlockPick
 * defaults in AssessmentStudio.jsx.
 *
 * @param {object} question - Current question object.
 * @param {string} nextType - The new canonical type to switch to.
 * @returns {object} Patch to spread onto the question.
 */
export function patchForTypeChange(question, nextType) {
  const patch = { type: nextType, detectedType: nextType }

  switch (nextType) {
    case 'mcq':
      // Seed options only if missing; keep a valid correctAnswer index.
      // True / False choices are not a start for a multiple choice.
      if (!Array.isArray(question.options) || question.options.length === 0
        || typeSelectValue(question.type) === 'tf') {
        patch.options = ['', '', '', '']
        if (typeSelectValue(question.type) === 'tf') { patch.correctAnswer = 0; break }
      }
      if (typeof question.correctAnswer !== 'number'
        || (question.type && !CHOICE_TYPES.has(question.type))) {
        patch.correctAnswer = matchingOptionIndex(question)
      }
      break

    case 'tf': {
      // True and False are the whole question, so the choices are replaced. A
      // False the question already had as its answer stays the answer.
      patch.options = ['True', 'False']
      if (Array.isArray(question.optionMedia) && question.optionMedia.some(Boolean)) patch.optionMedia = []
      const current = typeof question.correctAnswer === 'number' && CHOICE_TYPES.has(question.type || 'mcq')
        ? correctOptionText(question)
        : answerFieldText(question.correctAnswer)
      patch.correctAnswer = current.trim().toLowerCase() === 'false' ? 1 : 0
      break
    }

    case 'short_answer':
    case 'diagram':
      // Text-answer types: correctAnswer is text, options not used. These two
      // have a field that can hold a formatted answer, so one is left alone.
      if (typeof question.correctAnswer !== 'string' && !isRichAnswer(question.correctAnswer)) {
        patch.correctAnswer = writtenAnswer(question)
      }
      break

    case 'essay':
      if (typeof question.correctAnswer !== 'string' || isRichAnswer(question.correctAnswer)) {
        patch.correctAnswer = writtenAnswer(question)
      }
      break

    case 'numeric':
      if (typeof question.correctAnswer !== 'string' || isRichAnswer(question.correctAnswer)) {
        patch.correctAnswer = writtenAnswer(question)
      }
      if (question.numericTolerance == null) patch.numericTolerance = 0
      if (question.numericUnit == null) patch.numericUnit = ''
      break

    case 'matching':
      if (!Array.isArray(question.matchingLeft) || question.matchingLeft.length === 0) {
        patch.matchingLeft = ['', '', '']
      }
      if (!Array.isArray(question.matchingRight) || question.matchingRight.length === 0) {
        patch.matchingRight = ['', '', '']
      }
      if (!Array.isArray(question.matchingAnswer) || question.matchingAnswer.length === 0) {
        patch.matchingAnswer = [-1, -1, -1]
      }
      if (typeof question.correctAnswer !== 'string') {
        patch.correctAnswer = ''
      }
      break

    case 'sequence':
      if (!Array.isArray(question.sequenceItems) || question.sequenceItems.length === 0) {
        patch.sequenceItems = ['', '', '', '']
      }
      if (!Array.isArray(question.sequenceAnswer) || question.sequenceAnswer.length === 0) {
        patch.sequenceAnswer = [0, 0, 0, 0]
      }
      if (typeof question.correctAnswer !== 'string') {
        patch.correctAnswer = ''
      }
      break

    case 'fill_blanks':
      if (!Array.isArray(question.statements) || question.statements.length === 0) {
        patch.statements = [
          { text: '', answers: [''] },
          { text: '', answers: [''] },
          { text: '', answers: [''] },
          { text: '', answers: [''] },
        ]
      }
      if (!Array.isArray(question.wordBank)) {
        patch.wordBank = []
      }
      if (typeof question.correctAnswer !== 'string') {
        patch.correctAnswer = ''
      }
      break

    default:
      break
  }

  return patch
}
