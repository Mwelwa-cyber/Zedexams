/**
 * optionSlots — how many answer-choice rows a question shows, and how a value
 * lands in one that the question does not store yet.
 *
 * A section set to five choices must offer five rows on a question that still
 * holds four, or the teacher is told to add an option with nowhere to type it.
 * How many choices are configured is the shared rule's answer
 * (`resolveConfiguredChoiceCount`); this only turns it into rows.
 */

import { resolveConfiguredChoiceCount } from '../../../utils/mcqChoices.js'
import { optionPlainText } from '../../../../functions/shared/text/richPlainText.js'

const BLANK_FOUR = ['', '', '', '']

/** True for a True/False pair stored as a multiple-choice question. */
export function isTrueFalsePair(options) {
  const filled = (options || []).map(o => (typeof o === 'string' ? o.trim() : o)).filter(Boolean)
  return filled.length === 2 && filled[0] === 'True' && filled[1] === 'False'
}

const TRUE_FALSE_TYPES = new Set(['tf', 'true_false', 'truefalse', 'true/false'])

/** The type and choices every new True / False question starts with. */
export const TRUE_FALSE_SEED = Object.freeze({
  type: 'tf', detectedType: 'tf', options: Object.freeze(['True', 'False']), correctAnswer: 0,
})

/**
 * An older True / False question, read as what it is.
 *
 * True / False used to be stored as a multiple choice with choices C and D left
 * empty, which can never be finished: the empty choices block every download.
 * Converted ONLY when the filled choices are exactly True and False, in that
 * order, and the empty ones hold no picture. Anything else is returned
 * untouched, as the same object.
 */
export function asTrueFalse(question) {
  if (!question || typeof question !== 'object') return question
  const type = question.type || 'mcq'
  const options = Array.isArray(question.options) ? question.options : []
  if (TRUE_FALSE_TYPES.has(type)) {
    const filled = options.filter(o => optionPlainText(o).trim())
    if (type === 'tf' && filled.length >= 2) return question
    return {
      ...question, type: 'tf', detectedType: 'tf',
      options: filled.length >= 2 ? options : [...TRUE_FALSE_SEED.options],
    }
  }
  if (type !== 'mcq' || options.length < 2) return question
  const texts = options.map(o => optionPlainText(o).trim().toLowerCase())
  if (texts[0] !== 'true' || texts[1] !== 'false' || texts.slice(2).some(Boolean)) return question
  const media = Array.isArray(question.optionMedia) ? question.optionMedia : []
  if (media.some(slot => slot && (slot.imageUrl || slot.imageAssetId || slot.diagram?.libraryKey))) return question
  return { ...question, type: 'tf', detectedType: 'tf', options: options.slice(0, 2) }
}

/** `asTrueFalse` over every question of a paper. Same array when nothing changed. */
export function trueFalseSections(sections) {
  if (!Array.isArray(sections)) return sections
  let changed = false
  const next = sections.map((section) => {
    if (Array.isArray(section?.passage?.questions)) {
      const questions = section.passage.questions.map(asTrueFalse)
      if (questions.every((q, i) => q === section.passage.questions[i])) return section
      changed = true
      return { ...section, passage: { ...section.passage, questions } }
    }
    const question = asTrueFalse(section?.question)
    if (question === section?.question) return section
    changed = true
    return { ...section, question }
  })
  return changed ? next : sections
}

/** The configured choice count for one question, or undefined when none is set. */
export function choiceCountFor({ paperMeta, parts, partId, question }) {
  const part = partId ? (parts || []).find(p => p.id === partId) : null
  return resolveConfiguredChoiceCount({
    paper: paperMeta,
    section: part,
    question,
    allowPerQuestion: Boolean(paperMeta?.allowPerQuestionChoiceCount),
    type: TRUE_FALSE_TYPES.has(question?.type) ? 'tf' : 'mcq',
  }) ?? undefined
}

/** Every row to draw: what the question stores, plus empty rows up to `count` (2–5). */
export function optionRows(options, count) {
  const stored = Array.isArray(options) && options.length ? options : BLANK_FOUR
  if (!(count >= 2 && count <= 5) || stored.length >= count || isTrueFalsePair(stored)) return stored
  return [...stored, ...Array(count - stored.length).fill('')]
}

/** The options, long enough to hold `index`, with no holes. Same array if they already are. */
export function optionsThrough(options, index) {
  const stored = Array.isArray(options) && options.length ? options : BLANK_FOUR
  if (index < stored.length) return stored
  return [...stored, ...Array(index + 1 - stored.length).fill('')]
}

/** The options with `value` written at `index`. */
export function withOption(options, index, value) {
  const next = [...optionsThrough(options, index)]
  next[index] = value
  return next
}

/** The option pictures as one slot per option, with `slot` written at `index`. */
export function withOptionMedia(optionMedia, options, index, slot) {
  const existing = Array.isArray(optionMedia) ? optionMedia : []
  const next = optionsThrough(options, index).map((_, i) => existing[i] || null)
  next[index] = slot
  return next
}
