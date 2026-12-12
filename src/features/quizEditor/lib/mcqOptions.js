/**
 * mcqOptions — adding and removing an answer option on a multiple-choice
 * question in the Quiz Editor. Pure, so the rules are pinned by a plain
 * `node` test.
 *
 * The editor had no way to change how many options a question has: an
 * imported question that arrived with three options could never get its
 * fourth, and a stray fifth could not be taken away.
 *
 * Three rules:
 *
 * 1. BOUNDS are 2–6, the same range the answer-key grid and the tick-page
 *    rings already work in (A–F). The question schema itself allows more;
 *    the editor does not offer it.
 *
 * 2. THE ANSWER FOLLOWS ITS OPTION. `correctAnswer` is an index, so removing
 *    an option above the correct one must shift the index down or the key
 *    silently moves to the next option. Adding only ever appends, so it never
 *    moves the answer.
 *
 * 3. THE CORRECT OPTION CANNOT BE REMOVED. A blank answer is stored as 0 on
 *    save, so "remove the correct option and leave the answer blank" would
 *    come back from a reload as "A is correct" without anyone having chosen
 *    A. The admin marks another option correct first.
 *
 * Each function returns a PATCH ({ field: value }) for the card to apply
 * through its normal per-field setter, or null when the change is not allowed.
 * `optionMedia` (the parallel per-option picture array) is kept index-aligned.
 */

export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 6
export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

function optionsOf(question) {
  return Array.isArray(question?.options) ? question.options : []
}

// Only plain multiple choice. True/False is a fixed pair, and a tick-page
// question's options are the printed letters its rings sit on.
function isEditableMcq(question) {
  return (question?.type ?? 'mcq') === 'mcq' && !question?.tickPage
}

// An option picture upload is addressed by option INDEX; changing the option
// list mid-upload would land the picture on the wrong option.
function optionUploadInFlight(question) {
  return question?.optionImageUploadingIndex != null
}

function correctIndexOf(question) {
  const raw = question?.correctAnswer
  return Number.isInteger(raw) ? raw : null
}

export function canAddOption(question) {
  return isEditableMcq(question) &&
    !optionUploadInFlight(question) &&
    optionsOf(question).length < MAX_OPTIONS
}

/**
 * Why option `index` cannot be removed, or null when it can.
 * 'not-mcq' | 'uploading' | 'min' | 'range' | 'correct'
 */
export function removeOptionBlocker(question, index) {
  if (!isEditableMcq(question)) return 'not-mcq'
  if (optionUploadInFlight(question)) return 'uploading'
  const options = optionsOf(question)
  if (options.length <= MIN_OPTIONS) return 'min'
  if (!Number.isInteger(index) || index < 0 || index >= options.length) return 'range'
  if (correctIndexOf(question) === index) return 'correct'
  return null
}

function alignedMedia(question, length) {
  const media = Array.isArray(question?.optionMedia) ? question.optionMedia : []
  return Array.from({ length }, (_, i) => media[i] ?? null)
}

/** Patch that appends one empty option, or null at the maximum. */
export function addOptionPatch(question) {
  if (!canAddOption(question)) return null
  const options = [...optionsOf(question), '']
  const patch = { options }
  // Only touch optionMedia when the question already uses it.
  if (Array.isArray(question.optionMedia) && question.optionMedia.length) {
    patch.optionMedia = alignedMedia(question, options.length)
  }
  return patch
}

/** Patch that removes option `index`, or null when that is not allowed. */
export function removeOptionPatch(question, index) {
  if (removeOptionBlocker(question, index)) return null
  const options = optionsOf(question).filter((_, i) => i !== index)
  const patch = { options }
  if (Array.isArray(question.optionMedia) && question.optionMedia.length) {
    patch.optionMedia = alignedMedia(question, options.length + 1).filter((_, i) => i !== index)
  }
  const correct = correctIndexOf(question)
  if (correct != null && correct > index) patch.correctAnswer = correct - 1
  return patch
}
