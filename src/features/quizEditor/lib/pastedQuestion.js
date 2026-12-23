/**
 * pastedQuestion — split a pasted "question plus lettered options" into the
 * Question Text box and the option boxes of a multiple-choice question in the
 * Quiz Editor. Pure and model-free, so the rules are pinned by a plain `node`
 * test.
 *
 *   12. Which gas do plants take in?
 *   A. Oxygen
 *   B. Carbon dioxide        →  stem + ['Oxygen', 'Carbon dioxide', …]
 *   C. Nitrogen
 *   D. Hydrogen
 *
 * WHY NOT THE IMPORTER'S PARSER. `services/quizImport/documentQuizParserCore`
 * splits options too, but its helpers are private to a whole-document parser
 * (numbering runs, answer keys, passages) and stop at D. The Assessment
 * Studio's `pasteQuestionParser` reads a whole list of questions, to H. This
 * reads ONE question and goes to F, the editor's own limit. The label
 * conventions are the same.
 *
 * Rules:
 *
 * 1. LABELS are `A.` `A)` `(A)` `A:` in either case, on separate lines or all
 *    on one line. A bare `A  Oxygen` (Word's tab-separated options) counts
 *    only at the start of a line and only as a capital.
 *
 * 2. LETTERS MUST RUN A, B, C… FROM A. A label that is not the next letter is
 *    ordinary text ("Mr. B. Banda"), so it stays inside the option or stem it
 *    sits in.
 *
 * 3. 2 TO 6 OPTIONS (`mcqOptions`). A seventh label, an option with no text,
 *    or no stem in front of option A means "not a question we can split" and
 *    the result is null — the caller then pastes as ordinary text.
 *
 * 4. NOTHING IS OVERWRITTEN. `canSplitInto` is true only for a plain
 *    multiple-choice question whose stem and every option are still empty.
 *
 * 5. AN `Answer: B` LINE marks B correct. With none, the answer is not
 *    touched.
 */

import { MIN_OPTIONS, MAX_OPTIONS } from './mcqOptions.js'

const A = 65

// "12. " / "12) " / "Q12: " / "Question 12. " in front of the stem. The space
// after the punctuation is required so "3.5 kg" keeps its 3.
const LEADING_NUMBER_RE = /^(?:q(?:uestion)?\s*)?\d{1,3}\s*[.):]\s+/i

// A trailing "Answer: B" / "Ans - (b)" / "Correct answer: C." line or tail.
const TRAILING_ANSWER_RE = /(?:^|\s)(?:correct\s+answer|answer|ans)\s*[:-]\s*\(?([A-Fa-f])\)?[.)]?\s*$/i

// Label at the start of a line: (A) | A. | A) | A:
const LINE_LABEL_RE = /^(?:\(([A-Za-z])\)|([A-Za-z])\s*[.):])\s*(.*)$/
// Bare capital then a space: "A  Oxygen".
const LINE_BARE_RE = /^([A-Z])\s+(\S.*)$/
// Label anywhere in running text; it must follow whitespace and be followed
// by whitespace, so "e.g." and "3.5" are never labels.
const INLINE_LABEL_RE = /(^|\s)(?:\(([A-Za-z])\)|([A-Za-z])[.):])(?=\s)/g

function normalize(raw) {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\t]/g, ' ')
}

function squash(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

function sameCase(a, b) {
  return (a === a.toUpperCase()) === (b === b.toUpperCase())
}

/**
 * `pieces` is the text cut at every candidate label:
 *   [{ label: 'A' | null, text }]  (label null = text with no label)
 * Returns { stem, options } using the LAST option A from which the letters
 * run in order, or null. Returns 'too-many' when a seventh label follows F.
 */
function assemble(pieces, rejoin) {
  for (let start = pieces.length - 1; start >= 0; start -= 1) {
    const first = pieces[start].label
    if (!first || first.toUpperCase() !== 'A') continue

    const options = [pieces[start].text]
    let tooMany = false
    for (let i = start + 1; i < pieces.length; i += 1) {
      const piece = pieces[i]
      const isNext = piece.label &&
        sameCase(piece.label, first) &&
        piece.label.toUpperCase().charCodeAt(0) === A + options.length
      if (isNext && options.length >= MAX_OPTIONS) { tooMany = true; break }
      if (isNext) options.push(piece.text)
      else options[options.length - 1] = rejoin(options[options.length - 1], piece)
    }
    if (tooMany) return 'too-many'
    if (options.length < MIN_OPTIONS) continue

    const stem = pieces.slice(0, start).reduce((text, piece) => rejoin(text, piece), '')
    return { stem, options }
  }
  return null
}

function byLines(lines, { bare }) {
  const pieces = lines.map(line => {
    const marked = line.match(LINE_LABEL_RE)
    if (marked) return { label: marked[1] || marked[2], text: marked[3], raw: line }
    const plain = bare ? line.match(LINE_BARE_RE) : null
    if (plain) return { label: plain[1], text: plain[2], raw: line }
    return { label: null, text: line, raw: line }
  })
  return assemble(pieces, (text, piece) => (text ? `${text} ${piece.raw}` : piece.raw))
}

function inline(text) {
  const labels = []
  INLINE_LABEL_RE.lastIndex = 0
  let match
  while ((match = INLINE_LABEL_RE.exec(text)) !== null) {
    labels.push({
      label: match[2] || match[3],
      start: match.index + match[1].length,
      end: INLINE_LABEL_RE.lastIndex,
    })
  }
  if (!labels.length) return null
  const pieces = [{ label: null, text: text.slice(0, labels[0].start), raw: text.slice(0, labels[0].start) }]
  labels.forEach((item, i) => {
    const stop = labels[i + 1] ? labels[i + 1].start : text.length
    pieces.push({ label: item.label, text: text.slice(item.end, stop), raw: text.slice(item.start, stop) })
  })
  return assemble(pieces, (soFar, piece) => `${soFar}${piece.raw}`)
}

function finish(found, correctLetter) {
  if (!found || found === 'too-many') return null
  const stem = squash(found.stem)
  const options = found.options.map(squash)
  if (options.some(option => !option)) return null
  const unnumbered = stem.replace(LEADING_NUMBER_RE, '').trim()
  const text = unnumbered || stem
  if (!text) return null

  const result = { text, options }
  if (correctLetter) {
    const index = correctLetter.toUpperCase().charCodeAt(0) - A
    if (index >= 0 && index < options.length) result.correctAnswer = index
  }
  return result
}

/**
 * Split pasted plain text into `{ text, options, correctAnswer? }`, or null
 * when it is not one question with 2–6 lettered options.
 */
export function splitPastedQuestion(raw) {
  let text = normalize(raw).trim()
  if (!text) return null

  let correctLetter = null
  const answer = text.match(TRAILING_ANSWER_RE)
  if (answer) {
    correctLetter = answer[1]
    text = text.slice(0, answer.index).trim()
  }

  const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
  // One option per line is the surest reading, so it is tried first. Options
  // printed two to a line ("A. x   B. y" / "C. z   D. w") fail it, because C
  // does not follow A at a line start, and fall through to the inline reading.
  // Bare letters come last: "A cat…" is far more often a sentence.
  const best = byLines(lines, { bare: false }) ||
    inline(lines.join(' ')) ||
    byLines(lines, { bare: true })
  return finish(best, correctLetter)
}

function hasContent(value) {
  if (value == null) return false
  if (typeof value === 'string') {
    if (/<(img|table|svg|math)\b/i.test(value)) return true
    // Any visible character outside a tag. This only ANSWERS "is it empty";
    // the string is never cleaned and handed on as HTML.
    return /(?:^|>)[^<]*[^\s<][^<]*(?:<|$)/.test(value.replace(/&nbsp;/gi, ' '))
  }
  if (Array.isArray(value)) return value.some(hasContent)
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text.trim().length > 0
    // Any node that is not a container or a line break is content in itself
    // (a fraction, a formula, a picture).
    const type = value.type
    if (type && !['doc', 'paragraph', 'hardBreak'].includes(type) && !Array.isArray(value.content)) return true
    return hasContent(value.content)
  }
  return true
}

/**
 * True when a paste may be split into this question: plain multiple choice,
 * no option picture upload running, and nothing typed or attached yet in the
 * stem or any option.
 */
export function canSplitInto(question) {
  if (!question || (question.type ?? 'mcq') !== 'mcq' || question.tickPage) return false
  if (question.optionImageUploadingIndex != null) return false
  if (hasContent(question.text)) return false
  const options = Array.isArray(question.options) ? question.options : []
  if (options.some(hasContent)) return false
  const media = Array.isArray(question.optionMedia) ? question.optionMedia : []
  return !media.some(Boolean)
}

// A plain string that looks like markup would be read as HTML by the editor,
// so "<" is escaped and the text handed over as one paragraph.
function editorValue(text) {
  if (!/<[a-z/!]/i.test(text)) return text
  return `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
}

/**
 * The patch that puts a split paste into `question`, plus `undo`, the patch
 * that restores what was there. Null when the paste does not split or the
 * question is not empty.
 */
export function pastedQuestionPatch(question, raw) {
  if (!canSplitInto(question)) return null
  const parsed = splitPastedQuestion(raw)
  if (!parsed) return null

  const patch = {
    text: editorValue(parsed.text),
    options: parsed.options.map(editorValue),
  }
  const undo = {
    text: question.text ?? '',
    options: Array.isArray(question.options) ? [...question.options] : [],
  }
  if (Array.isArray(question.optionMedia) && question.optionMedia.length) {
    patch.optionMedia = parsed.options.map(() => null)
    undo.optionMedia = [...question.optionMedia]
  }
  if (parsed.correctAnswer != null) {
    patch.correctAnswer = parsed.correctAnswer
    undo.correctAnswer = question.correctAnswer ?? null
  } else if (Number.isInteger(question.correctAnswer) && question.correctAnswer >= parsed.options.length) {
    // Fewer options than before: an answer pointing past the end goes back
    // to the first option, which is what a save would store anyway.
    patch.correctAnswer = 0
    undo.correctAnswer = question.correctAnswer
  }
  return { patch, undo, optionCount: parsed.options.length }
}
