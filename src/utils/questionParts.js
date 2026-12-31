/**
 * src/utils/questionParts.js
 *
 * Shared helpers for SHORT-ANSWER SUB-PARTS — the "(a) … (b) … (c) …" structure
 * a Zambian test paper uses when one numbered question carries an instruction
 * stem and several lettered follow-ups:
 *
 *   17. Fill in the blanks to complete the sentences below.            (3 marks)
 *       (a) Foods such as meat, eggs and fish belong to the group called …… [1]
 *       (b) Fats and oils give our bodies …… [1]
 *       (c) Eating too little food leads to a condition called …… [1]
 *
 * Stored on the question as `subParts` (NOT `parts` — that word is already taken
 * by the paper-level Part groupings in quizSections.js):
 *
 *   question.subParts = [
 *     { text, answer, marks, answerFormat, answerLines },
 *     …
 *   ]
 *
 *   - text          the sub-question / sentence. A blank may be authored inline
 *                   as a run of underscores ("____"), dots ("....") or an
 *                   ellipsis ("…"); the renderers turn it into a ruled gap.
 *   - answer        the expected answer for the marking key.
 *   - marks         per-sub-part marks. The question's total auto-sums these.
 *   - answerFormat  'inline' (default — the space fits the part: a dotted
 *                   blank inside a sentence, Q17 style, or full ruled lines
 *                   under a part that asks a whole question, one per mark; see
 *                   partAnswerSpace), 'lines' (N ruled lines under the part) or
 *                   'none' (no space — e.g. the part is answered on a diagram).
 *   - answerLines   ruled-line count for the 'lines' format (default 2).
 *
 * The (a)(b)(c) LABEL is always derived from the part's position via
 * subPartLabel(), so adding / removing / reordering parts re-letters them
 * automatically — the teacher never types a label.
 *
 * Pure + dependency-free so it can be unit-tested with plain `node` and shared
 * across the editor, the printed-paper renderers and the DOCX export without
 * dragging in React or Firebase.
 */

// Allowed per-sub-part answer-space formats.
export const SUBPART_FORMATS = new Set(['inline', 'lines', 'none'])

// A blank inside a sub-part's text: a run of 2+ underscores, 2+ dots, or one or
// more ellipsis characters. Forgiving so a teacher can type "__", "...." or "…"
// and get the same single ruled gap.
const PART_BLANK_RE = /_{2,}|\.{2,}|…+/g

// Ruled lines a part set to 'lines' gets when no number was chosen.
const DEFAULT_PART_LINES = 2

/**
 * Sub-part label by position: 0 → 'a', 1 → 'b', … 25 → 'z', 26 → 'aa'. Mirrors a
 * spreadsheet column label (lower-case) so a long question never runs out of
 * letters. Returns '' for a non-integer / negative index.
 */
export function subPartLabel(index) {
  let i = Number(index)
  if (!Number.isInteger(i) || i < 0) return ''
  let out = ''
  do {
    out = String.fromCharCode(97 + (i % 26)) + out
    i = Math.floor(i / 26) - 1
  } while (i >= 0)
  return out
}

/** Count the inline blanks authored in a sub-part's text. */
export function countPartBlanks(text) {
  if (typeof text !== 'string') return 0
  const matches = text.match(PART_BLANK_RE)
  return matches ? matches.length : 0
}

/**
 * Split a sub-part's text into the literal segments around its blanks.
 * `segments.length === countPartBlanks(text) + 1`. A blank sits between each
 * adjacent pair of segments. Always returns at least `['']`.
 */
export function splitPartBlanks(text) {
  if (typeof text !== 'string' || text === '') return ['']
  return text.split(PART_BLANK_RE)
}

// "State …", "Why …", "Give …": a part that asks for an answer in the learner's
// own words, even when its full stop was left off.
const ASKS_RE = /^(?:how|what|why|when|where|which|who|whose|whom|is|are|was|were|do|does|did|can|could|will|would|should|state|give|name|list|describe|explain|define|identify|mention|outline|suggest|compare|contrast|distinguish|differentiate|discuss|write|draw|label|calculate|work out|find|show|prove|solve|simplify|evaluate|estimate|convert|express|arrange|complete|use|tell|predict|justify|classify|copy|round|measure|construct)\b/i

// "3.47 + 2.86", "Work out 3/5 + 1/5", "7.30 - 4.65 =": a sum on its own. Its
// answer is one number, so its line stays beside it.
const SUM_RE = /^(?:(?:work out|calculate|find|evaluate|simplify|add|subtract|multiply|divide)\b[:\s]*)?(?=.*\d)(?=.*[+\-−–×*÷/=])[\dK$\s.,+\-−–×x*÷/=()%°]+$/i

/** The most ruled lines one part is given by its marks. */
const MAX_LINES_BY_MARKS = 10

/**
 * The space one part leaves for its answer, decided once for the preview, the
 * PDF and Word:
 *
 *   { kind: 'none',   text }          nothing
 *   { kind: 'lines',  text, count }   full ruled lines under the part
 *   { kind: 'blanks', text }          the gaps typed inside the sentence
 *   { kind: 'after',  text }          one short gap after the text
 *
 * An 'inline' part used to get the short gap whatever it asked. "Describe the
 * process of fertilisation … [3]" had a third of a line to answer on, and when
 * the question filled its row the gap fell to the next one by itself. A part
 * that asks a whole question now gets full lines, one for each mark.
 */
export function partAnswerSpace(part) {
  const text = String(part?.text ?? '').trim()
  const format = part?.answerFormat || 'inline'
  if (format === 'none') return { kind: 'none', text }
  if (format === 'lines') {
    const n = part?.answerLines == null ? NaN : Number(part.answerLines)
    return { kind: 'lines', text, count: Number.isFinite(n) && n >= 0 ? n : DEFAULT_PART_LINES }
  }
  const marks = Math.round(Number(part?.marks)) || 0
  const byMarks = Math.min(MAX_LINES_BY_MARKS, Math.max(1, marks))
  const blanks = countPartBlanks(text)
  if (blanks > 0) {
    // "Give TWO ways … thunderstorm. ____": the question is finished before the
    // gap, and two answers do not fit in it.
    const [head, tail] = splitPartBlanks(text)
    if (blanks === 1 && marks >= 2 && !tail.trim() && /[.?!:]$/.test(head.trim())) {
      return { kind: 'lines', text: head.trim(), count: byMarks }
    }
    return { kind: 'blanks', text }
  }
  if (!text || (SUM_RE.test(text) && marks <= 2)) return { kind: 'after', text }
  if (/=$/.test(text) && marks <= 2) return { kind: 'after', text }
  if (/[.?!:;]$/.test(text) || ASKS_RE.test(text) || marks >= 2) {
    return { kind: 'lines', text, count: byMarks }
  }
  // "Foods such as meat and eggs belong to the group called": a sentence the
  // learner finishes.
  return { kind: 'after', text }
}

/**
 * The text around the blanks, cut so that a blank never starts a row by itself:
 * each blank carries the word before it and the punctuation after it, and a
 * renderer keeps those three together.
 *
 *   ['Food goes to the ', '.'] → [{ text: 'Food goes to ' },
 *                                 { before: 'the ', index: 0, after: '.' }]
 */
export function gluedBlanks(segments) {
  const list = Array.isArray(segments) ? segments.map((s) => String(s ?? '')) : ['']
  const out = []
  let rest = list[0] || ''
  for (let i = 0; i < list.length - 1; i += 1) {
    const [, lead, before] = /^([\s\S]*?)(\S*[^\S\n]*)$/.exec(rest)
    if (lead) out.push({ text: lead })
    const next = list[i + 1]
    const after = /^[.,;:?!)\]'"’”%]+/.exec(next)?.[0] || ''
    out.push({ before, index: i, after })
    rest = next.slice(after.length)
  }
  if (rest) out.push({ text: rest })
  return out
}

/**
 * One part's line of print, as the pieces of gluedBlanks. The marks ride on the
 * last piece, so "[1]" never falls to a row of its own either.
 */
export function partPieces(space, marks = 0) {
  const text = String(space?.text ?? '')
  let pieces = [{ text }]
  if (space?.kind === 'blanks') pieces = gluedBlanks(splitPartBlanks(text))
  if (space?.kind === 'after') pieces = gluedBlanks([text ? `${text} ` : '', ''])
  if (!(marks > 0)) return pieces
  const last = pieces.pop()
  if (last.text == null) return [...pieces, { ...last, marks }]
  const [, head, word] = /^([\s\S]*?)(\S*)\s*$/.exec(last.text)
  return [...pieces, ...(head ? [{ text: head }] : []), { text: word, marks }]
}

/** Normalise + clamp a single sub-part for storage / rendering. */
export function normalizeSubPart(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const answerFormat = SUBPART_FORMATS.has(r.answerFormat) ? r.answerFormat : 'inline'
  // 0 means "not set", never "no lines": Number(null) is 0, so a part whose
  // lines were never chosen printed no space at all once it had been read twice,
  // and some papers were saved that way. "No space" is its own answer format.
  const rawLines = Number(r.answerLines)
  const answerLines = Number.isFinite(rawLines) && rawLines > 0
    ? Math.min(20, Math.round(rawLines))
    : null
  const rawMarks = Number(r.marks)
  const marks = Number.isFinite(rawMarks) && rawMarks >= 0
    ? Math.min(99, Math.round(rawMarks))
    : 1
  return {
    // `prompt` is accepted as an alias for `text` because the AI generator and
    // the lesson-activity convention both emit { label, prompt, marks, answer }.
    text: String(r.text ?? r.prompt ?? '').slice(0, 2000),
    answer: String(r.answer ?? r.correctAnswer ?? '').slice(0, 1000),
    marks,
    answerFormat,
    answerLines,
  }
}

/** Normalise + clamp a whole subParts array for storage / rendering. */
export function normalizeSubParts(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(p => p && typeof p === 'object')
    .map(normalizeSubPart)
    .slice(0, 12)
}

/** Sum the marks across a question's sub-parts (the auto question total). */
export function sumSubPartMarks(list) {
  return normalizeSubParts(list).reduce((sum, p) => sum + (Number(p.marks) || 0), 0)
}

/** True when a question carries at least one usable sub-part. */
export function hasSubParts(question) {
  const list = question?.subParts
  return Array.isArray(list) && list.some(p => p && typeof p === 'object')
}

/** A blank sub-part for the editor's "+ Add part" action. */
export function emptySubPart(overrides = {}) {
  return normalizeSubPart({ text: '', answer: '', marks: 1, answerFormat: 'inline', ...overrides })
}
