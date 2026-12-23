/**
 * Can the SERVER renderer draw this paper as the teacher made it?
 *
 * There are two exporters. The browser's (src/utils/assessmentPaperLayout.js
 * and the renderers that walk it) draws everything the studio can author. The
 * server's (functions/assessmentExports/renderModel.js) draws much less: plain
 * text, marks, text options, ruled lines and one picture per question. It used
 * to be handed every saved paper, so a diagram, a table, sub-questions, a
 * superscript or a cover page simply vanished from the downloaded file, and the
 * PDF printed nonsense for a square root or the letter eng.
 *
 * This module is the list of what the server CAN draw. Anything else goes to
 * the browser exporter: the studio reads it to choose the route, and the
 * callables read it so an older app that still asks gets a failure it already
 * knows how to fall back from. It never says a paper is unfinished — that is
 * `exportReadinessCore` — only which exporter must draw it.
 *
 * Wrong in the safe direction on purpose: a paper refused here for nothing
 * costs a cached download; one accepted by mistake prints forty bad copies.
 *
 * Teach the server renderer a new feature → remove its line here and bump
 * EXPORT_TEMPLATE_VERSION.
 */

import { asTiptapDoc } from './richTextContentCore.js'
import { canonicalizeQuestionType } from './questionTypeCore.js'

export const UNSUPPORTED_CONTENT = 'UNSUPPORTED_CONTENT'

/** Types whose stem, options, answer space and answer the server prints. */
const DRAWABLE_TYPES = new Set(['mcq', 'multiple_choice', 'tf', 'short_answer', 'short', 'essay', 'long_answer'])

const PLAIN_NODES = new Set(['doc', 'paragraph', 'text', 'hardBreak'])

const TRUSTED_IMAGE = /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com|[a-z0-9.-]+\.firebasestorage\.app|[a-z0-9.-]+\.appspot\.com)\//i

const hasText = (value) => String(value ?? '').trim().length > 0
const hasItems = (value) => (typeof value === 'string' ? hasText(value) : Array.isArray(value) && value.some((item) => {
  if (item == null) return false
  return typeof item === 'object' ? Object.keys(item).length > 0 : hasText(item)
}))
const isSet = (value) => value != null && value !== '' && value !== 'auto'

function plainNode(node) {
  if (!node || typeof node !== 'object' || !PLAIN_NODES.has(node.type)) return false
  if (Array.isArray(node.marks) && node.marks.length > 0) return false
  if (node.type === 'text' && hasLatex(node.text)) return false
  return !Array.isArray(node.content) || node.content.every(plainNode)
}

/** LaTeX the browser typesets and the server would print as source. */
function hasLatex(text) {
  return /\\[a-zA-Z]+|\\[([]|\$[^$\n]+\$/.test(String(text ?? ''))
}

/** True when flattening this value to plain text loses nothing. */
function isPlain(value) {
  if (value == null || value === '') return true
  if (typeof value === 'number' || typeof value === 'boolean') return true
  const doc = asTiptapDoc(value)
  if (doc) return plainNode(doc)
  if (typeof value !== 'string') return false
  if (hasLatex(value)) return false
  if (!/<[a-z][^>]*>/i.test(value)) return true
  // Paragraphs and line breaks survive the flattening. Every other tag — bold,
  // underline, a superscript, a list, a table, a maths node — does not.
  const tags = value.match(/<\/?[a-z][^>]*>/gi) || []
  if (!tags.every((tag) => /^<\/?(p|br|div)\b/i.test(tag) || /^<\/?span\s*>$/i.test(tag))) return false
  if (tags.some((tag) => /\bdata-/i.test(tag))) return false
  return !/&(?!(?:nbsp|amp|lt|gt|quot|#39);)#?[a-z0-9]+;/i.test(value)
}

/** The text of a value `isPlain` accepted, for the character check. */
function textOf(value) {
  const doc = asTiptapDoc(value)
  if (doc) {
    const out = []
    const walk = (node) => {
      if (typeof node?.text === 'string') out.push(node.text)
      if (Array.isArray(node?.content)) node.content.forEach(walk)
    }
    walk(doc)
    return out.join(' ')
  }
  return typeof value === 'object' ? '' : String(value ?? '')
}

/** The characters Windows-1252 adds above Latin-1's control range. */
const CP1252_EXTRAS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'

/**
 * The server PDF uses the built-in Helvetica, which holds Windows-1252 and
 * nothing else: no root sign, no ≤, no Greek, no ŋ, no ⅓.
 */
export function fitsServerPdfFont(text) {
  for (const ch of String(text ?? '')) {
    const code = ch.codePointAt(0)
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue
    if (code >= 0x20 && code <= 0x7e) continue
    if (code >= 0xa0 && code <= 0xff) continue
    if (!CP1252_EXTRAS.includes(ch)) return false
  }
  return true
}

/** Baby Class / Nursery / Reception print big, round type and a, b letters. */
function isEarlyYears(grade) {
  return /^(ece|baby|nursery|reception|pre)/i.test(String(grade ?? '').trim())
}

function paperReasons(a, questions) {
  const reasons = []
  const add = (when, reason) => { if (when) reasons.push(reason) }

  add(isSet(a.headerStyle?.design) && a.headerStyle.design !== 'current', 'header-design')
  add(a.firstPage?.kind === 'cover', 'cover-page')
  add(hasText(a.schoolLogoUrl) && a.headerStyle?.showBadge !== false, 'school-badge')
  add(hasText(a.footerText), 'school-footer')
  // Words the teacher typed for the foot of the paper; the server prints none.
  add(a.footerCodeSource === 'manual' && hasText(a.footerCode), 'footer-code')
  add(hasText(a.endOfPaperText) && !/^\W*end of paper\W*$/i.test(a.endOfPaperText.trim()), 'closing-line')
  const layout = a.layout || {}
  add(isSet(layout.pageSize) && layout.pageSize !== 'a4', 'page-size')
  add(isSet(layout.orientation) && layout.orientation !== 'portrait', 'orientation')
  add(isSet(layout.margins) && layout.margins !== 'normal', 'margins')
  add(isSet(layout.bodyFont) || isSet(layout.bodySize), 'type-settings')
  add(isEarlyYears(a.grade), 'early-years')
  add(a.optionLetterCase === 'lower', 'option-letters')
  add(a.mcqOptionLayout === 'horizontal', 'option-layout')
  add(isSet(a.nameFieldStyle) && a.nameFieldStyle !== 'name', 'name-field')
  add(a.showQuestionMarks === false, 'hidden-marks')
  add(hasItems(a.pagebreaks), 'page-breaks')
  const paperCount = a.answerChoiceCount ?? a.mcqAnswerChoiceCount
  add(isSet(paperCount) && (Number(paperCount) > 4 || Number(paperCount) !== Number(a.mcqAnswerChoiceCount)), 'choice-count')
  add(!isPlain(a.coverInstructions), 'rich-text')

  const parts = Array.isArray(a.parts) ? a.parts : []
  for (const part of parts) {
    add(part.marksMode === 'uniform' || part.showMarks === false, 'section-marks')
    // An unset override is saved as 0.
    add(Number(part.answerChoiceCount) >= 2, 'choice-count')
    // The server prints its own "SECTION A" in front of the title.
    add(/^\s*(section|part)\s+[a-z0-9]\b/i.test(textOf(part.title)), 'section-title')
    add(!isPlain(part.title) || !isPlain(part.instructions), 'rich-text')
  }
  // The server always prints loose questions first.
  const partIds = new Set(parts.map((p) => p.id))
  const loose = questions.some((q) => !partIds.has(q.partId))
  add(parts.length > 0 && loose && Number(a.ungroupedOrder) > 0, 'section-order')

  for (const passage of Array.isArray(a.passages) ? a.passages : []) {
    add(hasText(passage.imageUrl) || Boolean(passage.imageDiagram?.libraryKey), 'passage-picture')
    add(passage.manualMarks != null && passage.manualMarks !== '', 'passage-marks')
    add(!isPlain(passage.passageText) || !isPlain(passage.title), 'rich-text')
    add(!questions.some((q) => q.passageId === passage.id), 'passage-alone')
  }
  return reasons
}

function questionReasons(q, a, mode) {
  const reasons = []
  const add = (when, reason) => { if (when) reasons.push(reason) }
  const type = canonicalizeQuestionType(q.type || q.detectedType || 'mcq')

  // `structured`, `diagram`, matching, sequence, fill-in, numeric with its
  // tolerance and any type added later: all drawn by the browser only.
  add(!DRAWABLE_TYPES.has(type), 'question-type')
  add(Boolean(q.imageDiagram?.libraryKey), 'diagram')
  add(hasItems(q.images), 'extra-pictures')
  add(Array.isArray(q.optionMedia) && q.optionMedia.some((m) => m?.imageUrl || m?.diagram), 'option-pictures')
  add(Boolean(q.tableData), 'table')
  add(hasItems(q.subParts), 'sub-questions')
  add(hasItems(q.wordBank) || hasItems(q.blankLabels), 'word-bank')
  add(hasItems(q.matchingLeft) || hasItems(q.matchingRight), 'matching')
  add(hasItems(q.statements) || hasItems(q.sequenceItems), 'statements')
  add(!isPlain(q.diagramText) || hasText(textOf(q.diagramText)) || hasItems(q.diagramLabels), 'diagram-labels')
  add(Boolean(q.oral), 'oral')
  add(isSet(q.answerFormat) && q.answerFormat !== 'lines', 'answer-space')
  add(hasText(q.imageUrl) && !TRUSTED_IMAGE.test(String(q.imageUrl).trim()), 'picture-source')
  add(hasText(q.imageUrl) && isSet(q.imageWidth) && q.imageWidth !== 'full', 'picture-size')
  add(!isPlain(q.text ?? q.questionText ?? q.question), 'rich-text')

  if (type === 'mcq' || type === 'multiple_choice') {
    const options = Array.isArray(q.options) ? q.options : []
    add(!options.every(isPlain), 'rich-text')
    add(options.length > 5 || options.some((o) => !hasText(textOf(o))), 'options')
    // "A. digestive" would print as "A. A. digestive".
    add(options.some((o) => /^\s*\(?[a-e][.)]\s/i.test(textOf(o))), 'options')
    add(Boolean(a.allowPerQuestionChoiceCount) && Number(q.answerChoiceCount) >= 2, 'choice-count')
  } else if (type !== 'tf') {
    // Zero lines means "answered on the picture"; the server prints its default.
    add(q.answerLines != null && q.answerLines !== '' && Number(q.answerLines) === 0, 'answer-space')
  }

  if (mode === 'scheme') {
    // The browser's key prints the marking note; the server's has no place for it.
    add(!isPlain(q.explanation) || hasText(textOf(q.explanation)), 'marking-notes')
    const answer = q.correctAnswer ?? q.answer ?? q.markingScheme
    if (type !== 'mcq' && type !== 'multiple_choice' && type !== 'tf') {
      add(typeof answer === 'number' || !isPlain(answer), 'answer')
    }
  }
  return reasons
}

function printedText(a, questions) {
  const parts = Array.isArray(a.parts) ? a.parts : []
  const passages = Array.isArray(a.passages) ? a.passages : []
  return [
    a.subject, a.paperName, a.schoolName, a.motto, a.address, a.emisNumber, a.grade, a.duration,
    a.coverInstructions,
    ...parts.flatMap((p) => [p.title, p.instructions]),
    ...passages.flatMap((p) => [p.title, p.passageText]),
    ...questions.flatMap((q) => [
      q.text ?? q.questionText ?? q.question,
      ...(Array.isArray(q.options) ? q.options : []),
      q.correctAnswer, q.answer, q.markingScheme,
    ]),
  ]
}

/**
 * @param {object} assessment the paper
 * @param {Array}  questions  its questions
 * @param {{format?: 'docx'|'pdf', mode?: 'paper'|'scheme'}} [opts]
 * @returns {{supported: boolean, reasons: string[]}} `reasons` are short codes
 *   for logs and tests, never words for a teacher.
 */
export function assessServerExportSupport(assessment, questions, { format = 'docx', mode = 'paper' } = {}) {
  const a = assessment || {}
  const list = (Array.isArray(questions) ? questions : []).filter(Boolean)
  const reasons = new Set(paperReasons(a, list))
  for (const q of list) for (const reason of questionReasons(q, a, mode)) reasons.add(reason)
  if (format === 'pdf' && !printedText(a, list).every((v) => fitsServerPdfFont(textOf(v)))) {
    reasons.add('pdf-characters')
  }
  return { supported: reasons.size === 0, reasons: [...reasons] }
}
