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

export const QUEUE_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'no_topic', label: 'No topic' },
  { value: 'ai_approve', label: 'Qix says approve' },
  { value: 'duplicate', label: 'Possible duplicates' },
]

export function matchesQueueFilter(row, filter) {
  switch (filter) {
    case 'no_topic': return !hasTopic(row)
    case 'ai_approve': return aiSaysApprove(row)
    case 'duplicate': return row?.reviewStatus === 'duplicate'
    default: return true
  }
}

/** Counts for the filter chips, over the questions loaded so far. */
export function summarizeQueue(rows = []) {
  const out = { all: 0, no_topic: 0, ai_approve: 0, duplicate: 0 }
  for (const r of rows) {
    out.all += 1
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

/** Qix's recommendation in words. */
export function recommendationLabel(row) {
  if (row?.reviewStatus === 'duplicate') return 'Possible duplicate'
  const rec = text(row?.aiReview?.recommendation).toLowerCase()
  if (rec === 'approve') return 'Qix suggests approving'
  if (rec === 'reject') return 'Qix suggests rejecting'
  return 'Qix wants a person to check'
}
