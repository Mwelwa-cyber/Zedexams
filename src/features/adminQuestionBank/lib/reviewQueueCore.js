/**
 * Pure helpers for the admin question review queue (/admin/question-review).
 * No Firebase, so they are unit-tested directly.
 */

const text = (v) => (typeof v === 'string' ? v.trim() : '')

/** True when the question carries a topic. Qix marks curriculum fit down without one. */
export function hasTopic(row) {
  return Boolean(text(row?.topic))
}

/** True when Qix itself recommended approving, yet the question still came here. */
export function aiSaysApprove(row) {
  return row?.reviewStatus !== 'duplicate' && text(row?.aiReview?.recommendation).toLowerCase() === 'approve'
}

/** Below this, the checker doubts the marked answer or the facts. */
export const ANSWER_FLOOR = 70

/** True when a person has decided the answer of this version (functions/questionBankAnswers/). */
export function answerSettled(row) {
  return Boolean(row?.answerCheck) && row.answerCheck.settled === (row.version || 1)
}

/** True when Claude corrected this version's answer by itself: the checker's doubt was about the old one. */
export function answerCorrected(row) {
  return Boolean(row?.answerCheck) && row.answerCheck.fixed === (row.version || 1)
}

const CHOICE_TYPES = new Set(['mcq', 'tf', 'truefalse'])
const WRITTEN_TYPES = new Set(['short_answer', 'numeric'])

/** 'choice' | 'written' | null: how its answer can be changed on this page. Other kinds keep theirs in fields of their own. */
export function answerKind(question) {
  if (!question || typeof question !== 'object') return null
  const type = question.type || 'mcq'
  if (CHOICE_TYPES.has(type)) return Array.isArray(question.options) && question.options.length > 1 ? 'choice' : null
  return WRITTEN_TYPES.has(type) ? 'written' : null
}

/** The marked choice's place, or null when nobody has chosen one. */
export function markedChoice(question) {
  if (answerKind(question) !== 'choice' || question.answerKnown === false || text(String(question.correctAnswer ?? '')) === '') return null
  const i = Number(question.correctAnswer)
  return Number.isInteger(i) && i >= 0 && i < question.options.length ? i : null
}

/** A row as it is after its answer was changed or put back: `saved` is what the server answered for it. */
export function withSavedAnswer(row, saved) {
  if (!row || !saved || saved.id !== row.id || saved.version <= (row.version || 1)) return row
  return { ...row, data: saved.data, version: saved.version, answerCheck: { ...row.answerCheck, settled: saved.settled ? saved.version : null, fixed: saved.fixed ? saved.version : null } }
}

/** True when the checker scored the marked answer or the facts low: look at these first. */
export function answerInDoubt(row) {
  const scores = row?.aiReview?.scores
  if (!scores || row.reviewStatus === 'duplicate' || answerSettled(row) || answerCorrected(row)) return false
  return !(Number(scores.answerCorrectness) >= ANSWER_FLOOR && Number(scores.accuracy) >= ANSWER_FLOOR)
}

/** The sweep runs every 30 minutes; past this it has stopped. */
const SWEEP_FRESH_MS = 2 * 60 * 60 * 1000

/**
 * What the checker's own work on the waiting list looks like now, from
 * agentControl/qix: 'off' | 'paused' | 'starting' (no run yet) | 'late' | 'working'.
 */
export function sweepState(control, nowMs) {
  if (!control?.autoApprove) return 'off'
  if (control.paused) return 'paused'
  const last = control.sweep?.lastRunAt
  const ms = typeof last?.toMillis === 'function' ? last.toMillis() : null
  if (ms === null) return 'starting'
  return nowMs - ms > SWEEP_FRESH_MS ? 'late' : 'working'
}

const HELD = {
  budget: 'Half of this month’s AI budget is used, so for now it only does what needs no AI.',
  day: 'It has used today’s AI checks and carries on with the rest tomorrow.',
  ai_down: 'The AI did not answer on the last run. It tries again on the next one.',
}

/** Why the last run left AI work for later, in words, or ''. */
export function sweepHeldNote(sweep) {
  return HELD[sweep?.held] || ''
}

/** The topic the checker suggests for a question that has none, or ''. */
export function suggestedTopic(row) {
  return hasTopic(row) ? '' : text(row?.aiReview?.suggestedTopic)
}

export const QUEUE_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'doubt', label: 'Answer may be wrong' },
  { value: 'no_topic', label: 'No topic' },
  { value: 'ai_approve', label: 'Checker says approve' },
  { value: 'duplicate', label: 'Possible duplicates' },
]

export function matchesQueueFilter(row, filter) {
  switch (filter) {
    case 'doubt': return answerInDoubt(row)
    case 'no_topic': return !hasTopic(row)
    case 'ai_approve': return aiSaysApprove(row)
    case 'duplicate': return row?.reviewStatus === 'duplicate'
    default: return true
  }
}

/** Counts for the filter chips, over the questions loaded so far. */
export function summarizeQueue(rows = []) {
  const out = { all: 0, doubt: 0, no_topic: 0, ai_approve: 0, duplicate: 0 }
  for (const r of rows) {
    out.all += 1
    if (answerInDoubt(r)) out.doubt += 1
    if (!hasTopic(r)) out.no_topic += 1
    if (aiSaysApprove(r)) out.ai_approve += 1
    if (r?.reviewStatus === 'duplicate') out.duplicate += 1
  }
  return out
}

/** 'special-paper-1' / 'social_studies' → 'Special Paper 1' / 'Social Studies'; labels stay. */
export function readableLabel(value) {
  const raw = text(value)
  if (!raw || !/^[a-z0-9_-]+$/.test(raw)) return raw
  return raw.split(/[-_]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
}

/** 'G7' / '7' / 'Grade 7' → 'Grade 7'; anything else as written. */
export function gradeLabel(value) {
  const raw = text(value) || (typeof value === 'number' ? String(value) : '')
  if (!raw) return ''
  const m = raw.match(/^(?:g|grade\s*)?(\d{1,2})$/i)
  if (m) return `Grade ${Number(m[1])}`
  const f = raw.match(/^(?:f|form\s*)(\d)$/i)
  if (f) return `Form ${Number(f[1])}`
  return raw
}

const SOURCES = {
  quiz_studio: 'From a quiz',
  assessment_studio: 'From a test paper',
  test_paper_studio: 'From a test paper',
  exam_paper_studio: 'From an exam paper',
  past_paper: 'From a past paper',
  homework_studio: 'From homework',
  manual: 'Added by hand',
}

/** Where a question came from, in words. */
export function sourceLabel(source) {
  const raw = text(source)
  return raw ? SOURCES[raw] || readableLabel(raw) : ''
}

/** Qix's recommendation in words. */
export function recommendationLabel(row) {
  if (row?.reviewStatus === 'duplicate') return 'Possible duplicate'
  const rec = text(row?.aiReview?.recommendation).toLowerCase()
  if (rec === 'approve') return 'The checker suggests approving'
  if (rec === 'reject') return 'The checker suggests rejecting'
  return 'The checker wants a person to look'
}

/* ---------------- editing a stored field in a plain text box --------------- */

function parseDoc(value) {
  if (value && typeof value === 'object') return value.type === 'doc' ? value : null
  if (typeof value !== 'string' || !value.trim().startsWith('{')) return null
  try {
    const parsed = JSON.parse(value)
    return parsed?.type === 'doc' ? parsed : null
  } catch { return null }
}

/** Only paragraphs of unformatted text: nothing a plain text box would drop. */
function docIsPlain(node) {
  if (!node || typeof node !== 'object') return false
  if (node.type === 'text') return !node.marks?.length
  if (node.type === 'hardBreak' || node.type === 'hard_break') return true
  if (node.type !== 'doc' && node.type !== 'paragraph') return false
  const align = node.attrs?.textAlign
  if (align && align !== 'left') return false
  return (node.content || []).every(docIsPlain)
}

const TAG = /<\/?[a-z][^>]*>/i
const PLAIN_TAG = /<(?:\/p|p|br\s*\/?)>/gi

/**
 * Can this stored value be edited as plain text without losing anything?
 *
 * The bank keeps the editor's own shapes (a Tiptap document or HTML). Reading
 * one into a text box flattens fractions, tables, lists, bold and pictures, and
 * saving the box back stored the flattened copy. Those are not editable here.
 * `toPlain` is the reader the box is filled with.
 */
export function canEditAsPlainText(value, toPlain) {
  if (value == null || value === '') return true
  const doc = parseDoc(value)
  if (doc) return docIsPlain(doc)
  if (typeof value !== 'string') return false
  if (TAG.test(value)) return !TAG.test(value.replace(PLAIN_TAG, ''))
  // Unmarked text: safe only if the reader hands back the same words (it turns
  // LaTeX, for one, into something else).
  const words = (s) => String(s).replace(/\s+/g, ' ').trim()
  return words(toPlain(value)) === words(value)
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** `text` in the shape `original` was stored in, so line breaks survive the edit. */
export function plainTextInShapeOf(original, text) {
  const lines = String(text ?? '').split(/\n+/).map((l) => l.trim()).filter(Boolean)
  if (parseDoc(original)) {
    const doc = {
      type: 'doc',
      content: (lines.length ? lines : ['']).map((l) => (l
        ? { type: 'paragraph', content: [{ type: 'text', text: l }] }
        : { type: 'paragraph' })),
    }
    return typeof original === 'string' ? JSON.stringify(doc) : doc
  }
  if (typeof original === 'string' && TAG.test(original)) {
    return lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')
  }
  return String(text ?? '')
}
