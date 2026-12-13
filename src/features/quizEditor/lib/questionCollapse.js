/**
 * questionCollapse — pure rules for collapsing question cards in the Quiz
 * Editor. A 50-question paper is one very long page; a finished card can be
 * folded to one row so the unfinished ones are easy to reach.
 *
 * Four things are decided here so a plain `node` test can pin them:
 *
 *   1. WHICH cards can collapse — ordinary (standalone) question cards only.
 *      A passage has its own Collapse, which folds its questions together.
 *
 *   2. WHAT "finished" means — the question has something in it, an answer
 *      where one is expected, nothing to fix, no review flag and no upload in
 *      flight. `correctAnswer` alone cannot say this: a brand-new question
 *      already stores 0 ("A"), so an empty card would count as answered.
 *
 *   3. WHAT the one-row summary shows — first line of the question, the
 *      correct answer, the marks, whether there is a picture.
 *
 *   4. THE SET of collapsed cards. It is view state, keyed by section id so
 *      it survives a reorder, and is never written to the quiz.
 *
 * Read-only: nothing here changes a section or a question.
 */

import { questionLacksAnswer } from './reviewUtils.js'
import { OPTION_LETTERS } from './mcqOptions.js'

export const SUMMARY_MAX_CHARS = 120

const TYPE_LABELS = {
  short_answer: 'Short answer',
  fill: 'Fill in the blank',
  fill_blanks: 'Fill in the blanks',
  numeric: 'Numeric',
  hotspot: 'Hotspot',
  diagram_label: 'Label the diagram',
  diagram: 'Diagram',
}

function isCollapsibleSection(section) {
  return Boolean(section && section.kind === 'standalone' && section.question && section.id)
}

function plainOf(value, toPlainText) {
  if (value == null) return ''
  try {
    return String(toPlainText(value) ?? '').replace(/\s+/g, ' ').trim()
  } catch {
    return ''
  }
}

/** True when the question shows a picture: an upload, a library figure or the printed page. */
export function questionHasPicture(question) {
  if (!question) return false
  if (typeof question.imageUrl === 'string' && question.imageUrl.trim()) return true
  if (question.imageDiagram && typeof question.imageDiagram === 'object') return true
  if (question.tickPage && typeof question.tickPage === 'object') return true
  if (Array.isArray(question.images) && question.images.length > 0) return true
  return false
}

function optionUploading(question) {
  return question?.optionImageUploadingIndex != null
}

/**
 * The correct answer as the collapsed row prints it, or '' when there is
 * nothing short to print. A letter for multiple choice, the word for
 * true/false, the typed answer for a text or number question.
 */
export function answerLabel(question) {
  if (!question) return ''
  const type = question.type || 'mcq'
  const answer = question.correctAnswer
  if (type === 'mcq' || type === 'tf' || type === 'truefalse') {
    if (questionLacksAnswer(question)) return ''
    const index = Number(answer)
    const options = Array.isArray(question.options) ? question.options : []
    if (!Number.isInteger(index) || index < 0) return ''
    if (type === 'mcq') {
      if (options.length && index >= options.length) return ''
      return OPTION_LETTERS[index] || String(index + 1)
    }
    return index === 0 ? 'True' : index === 1 ? 'False' : ''
  }
  if (type === 'numeric') {
    return typeof answer === 'number' && Number.isFinite(answer) ? String(answer) : ''
  }
  if (type === 'short_answer' || type === 'fill' || type === 'diagram') {
    const text = typeof answer === 'string' ? answer.replace(/\s+/g, ' ').trim() : ''
    return text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text
  }
  return ''
}

// Multiple choice only: the option the answer points at has no text and no
// picture. (True/False and tick-on-the-paper options are never blank.)
function chosenOptionIsBlank(question, toPlainText) {
  if (!question || (question.type || 'mcq') !== 'mcq' || questionLacksAnswer(question)) return false
  const index = Number(question.correctAnswer)
  const options = Array.isArray(question.options) ? question.options : []
  if (!Number.isInteger(index) || index < 0 || index >= options.length) return false
  if (plainOf(options[index], toPlainText)) return false
  const media = Array.isArray(question.optionMedia) ? question.optionMedia[index] : null
  const hasMedia = Boolean(media && typeof media === 'object' && (media.imageUrl || media.imageAssetId || media.diagram))
  return !hasMedia
}

/**
 * What the collapsed row shows. `toPlainText` turns the editor's rich value
 * (HTML or a Tiptap doc) into text; it is injected so this stays DOM-free.
 */
export function collapseSummary(question, { toPlainText = String } = {}) {
  const full = plainOf(question?.text, toPlainText)
  const text = full.length > SUMMARY_MAX_CHARS
    ? `${full.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…`
    : full
  const type = question?.type || 'mcq'
  const marks = Number(question?.marks)
  // A new card already stores answer 0. Printing "Answer: A" over an option
  // nobody has typed would read as a key somebody chose.
  const blankChoice = chosenOptionIsBlank(question, toPlainText)
  return {
    text,
    answer: blankChoice ? '' : answerLabel(question),
    needsAnswer: blankChoice || questionLacksAnswer(question),
    typeLabel: TYPE_LABELS[type] || '',
    marks: Number.isFinite(marks) && marks > 0 ? marks : null,
    hasPicture: questionHasPicture(question),
  }
}

/**
 * "Finished": safe to fold away without hiding work that is still owed.
 * `issueCount` is the card's own "to fix" number from the editor's checklist.
 */
export function isQuestionFinished(question, { issueCount = 0, toPlainText = String } = {}) {
  if (!question) return false
  if (Number(issueCount) > 0) return false
  if (question.requiresReview) return false
  if (question.imageUploading || optionUploading(question)) return false
  if (questionLacksAnswer(question)) return false
  // Empty cards stay open — there is nothing finished about them, whatever
  // the default answer index says.
  if (!plainOf(question.text, toPlainText) && !questionHasPicture(question)) return false
  return true
}

/** Section ids of every card that can collapse, in sections[] order. */
export function collapsibleSectionIds(sections = []) {
  return (Array.isArray(sections) ? sections : []).filter(isCollapsibleSection).map(section => section.id)
}

/** Section ids of the finished cards. `issueCounts` is a Map keyed by question.localId (or null). */
export function finishedSectionIds(sections = [], issueCounts = null, { toPlainText = String } = {}) {
  return (Array.isArray(sections) ? sections : [])
    .filter(isCollapsibleSection)
    .filter(section => isQuestionFinished(section.question, {
      issueCount: issueCounts?.get?.(section.question.localId) || 0,
      toPlainText,
    }))
    .map(section => section.id)
}

/** A new Set with `id` flipped. */
export function toggleCollapsed(collapsed, id) {
  const next = new Set(collapsed)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** A new Set with every id in `ids` added. */
export function addCollapsed(collapsed, ids = []) {
  const next = new Set(collapsed)
  ids.forEach(id => next.add(id))
  return next
}

/**
 * The section to open for a jump to `localId`, or null when there is nothing
 * to open (unknown question, a passage question, or a card already open).
 */
export function collapsedSectionForQuestion(sections = [], collapsed, localId) {
  if (!localId || !collapsed?.size) return null
  const section = (Array.isArray(sections) ? sections : [])
    .find(entry => isCollapsibleSection(entry) && entry.question.localId === localId)
  return section && collapsed.has(section.id) ? section.id : null
}

/**
 * Counts for the buttons above the list. Ids of cards that no longer exist
 * are ignored, so a deleted card never leaves "Expand all" lit.
 */
export function collapseCounts(sections = [], collapsed, issueCounts = null, opts = {}) {
  const all = collapsibleSectionIds(sections)
  const finished = finishedSectionIds(sections, issueCounts, opts)
  const isIn = id => Boolean(collapsed?.has(id))
  return {
    total: all.length,
    collapsed: all.filter(isIn).length,
    finishedOpen: finished.filter(id => !isIn(id)).length,
  }
}
