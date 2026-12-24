// The admin Reports inbox — what to show first, and what each message is.
//
// `contactMessages` is written by the shared ContactDialog ("Report a
// problem", "Suggest a feature", "Message support", the public contact form)
// and by the server when a learner reports that the guardian linked to their
// account is not their grown-up (deletionFlow `reportWrongGuardian`, which
// marks it `category: 'child_safety'`, `priority: 'urgent'`). Until this page
// no admin screen read the collection: the bell opened /admin/feedback, which
// reads `feedback` only.
//
// Pure and dependency-free so it runs in the plain-node test suite.

export const REPORT_STATUSES = Object.freeze(['new', 'in_progress', 'done'])

export const REPORT_STATUS_LABELS = Object.freeze({
  new: 'New',
  in_progress: 'In progress',
  done: 'Done',
})

export const REPORT_FILTERS = Object.freeze([
  ['open', 'Open'],
  ['child_safety', 'Child safety'],
  ['problems', 'Problems'],
  ['all', 'All'],
])

// Where in the app the message was sent from. Anything not listed (a new
// button, the marketing page's own sources) falls back to a readable form of
// the raw value rather than disappearing.
const SOURCE_LABELS = {
  'learner-wrong-guardian': 'Learner: wrong guardian linked',
  'learner-guardian-contact': 'Learner: has no grown-up’s number',
  'settings-report': 'Learner: report a problem',
  'settings-feature': 'Learner: feature idea',
  'settings-contact': 'Learner: message support',
  'learner-delete': 'Learner: deleting account',
  'teacher-help-report': 'Teacher: report a problem',
  'teacher-help-contact': 'Teacher: message support',
  'teacher-help': 'Teacher: help page',
  'marketing-page': 'Website contact form',
  'child-safety': 'Child safety report',
  whatsapp: 'WhatsApp message',
  'suggestion-box': 'Suggestion box',
}

export function sourceLabel(source) {
  const raw = String(source || '').trim()
  if (!raw) return 'Contact form'
  if (SOURCE_LABELS[raw]) return SOURCE_LABELS[raw]
  const words = raw.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function isChildSafety(message) {
  return message?.category === 'child_safety' ||
    message?.source === 'learner-wrong-guardian' || message?.source === 'child-safety'
}

/** A problem report: the two "Report a problem" rows, or anything Echo filed as a bug. */
export function isProblemReport(message) {
  return /report/.test(String(message?.source || '')) || message?.echoClassification === 'bug'
}

/**
 * Status as the inbox shows it. Messages from the public form cannot carry a
 * status (the create rule forbids it) and older ones predate the server
 * stamping one, so a missing or unknown value reads as New.
 */
export function reportStatus(message) {
  const s = message?.status
  return REPORT_STATUSES.includes(s) ? s : 'new'
}

export function isOpen(message) {
  return reportStatus(message) !== 'done'
}

function millis(ts) {
  if (!ts) return 0
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (typeof ts.seconds === 'number') return ts.seconds * 1000
  const n = new Date(ts).getTime()
  return Number.isFinite(n) ? n : 0
}

/** Open child-safety reports first, then everything else, newest first. Pure. */
export function sortReports(messages) {
  const rank = (m) => (isChildSafety(m) && isOpen(m) ? 0 : 1)
  return [...(messages || [])].sort((a, b) =>
    rank(a) - rank(b) || millis(b.createdAt) - millis(a.createdAt))
}

export function filterReports(messages, filter = 'open') {
  const list = messages || []
  switch (filter) {
    case 'child_safety': return list.filter(isChildSafety)
    case 'problems': return list.filter(isProblemReport)
    case 'all': return list
    case 'open':
    default: return list.filter(isOpen)
  }
}

export function countOpen(messages) {
  return (messages || []).filter(isOpen).length
}
