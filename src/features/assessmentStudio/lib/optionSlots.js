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

const BLANK_FOUR = ['', '', '', '']

/** True for a True/False pair stored as a multiple-choice question. */
export function isTrueFalsePair(options) {
  const filled = (options || []).map(o => (typeof o === 'string' ? o.trim() : o)).filter(Boolean)
  return filled.length === 2 && filled[0] === 'True' && filled[1] === 'False'
}

/** The configured choice count for one question, or undefined when none is set. */
export function choiceCountFor({ paperMeta, parts, partId, question }) {
  const part = partId ? (parts || []).find(p => p.id === partId) : null
  return resolveConfiguredChoiceCount({
    paper: paperMeta,
    section: part,
    question,
    allowPerQuestion: Boolean(paperMeta?.allowPerQuestionChoiceCount),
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
