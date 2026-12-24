/**
 * The admin dashboard's pure decisions: what needs an admin's attention, and
 * how a recent result is read.
 *
 * Pure — no React, no Firebase, no DOM. Lifted out of `AdminDashboard.jsx`
 * unchanged during the Wave 4 admin migration (slice 4), for the reason
 * `demoTrialsCore` records: pinning pure logic AS it is lifted is what stops a
 * move becoming a regression. Every rule below was inline in the component and
 * had no test of any kind.
 *
 * The list of what waits is the shell's (`features/adminShell`); this module
 * adds only the AI documents to it.
 */

/** Recent scores below this percentage are counted under "Recent results". */
export const LOW_SCORE_THRESHOLD = 40

/**
 * Score bands for the recent-results table. Kept as names rather than colours
 * so the table owns its palette — `monochrome.js` checks printed ink, and a
 * hex in a pure module is a hex no renderer can override.
 */
export function scoreBand(percentage) {
  if (percentage >= 70) return 'green'
  if (percentage >= 50) return 'amber'
  return 'red'
}

/**
 * How many of these results fall below the threshold.
 *
 * Guards the type rather than trusting it: a result whose `percentage` never
 * got written is not a low score, it is an unknown one, and counting it would
 * page an admin about a document that says nothing.
 */
export function countLowScores(results) {
  if (!Array.isArray(results)) return 0
  return results.filter(r => typeof r?.percentage === 'number' && r.percentage < LOW_SCORE_THRESHOLD).length
}

/** English plural for a count. */
const plural = (n, one, many) => (n === 1 ? one : many)

/**
 * AI documents that need a look, as rows for the "Needs you today" list. They
 * come after the shell's own waiting rows (adminShell's waitingRows). A count
 * that is not known gives no row; the page says separately that it is missing.
 */
export function aiDocumentRows({ flagged = 0, failed = 0 } = {}) {
  const rows = []
  if (flagged > 0) {
    rows.push({ key: 'aiFlagged', to: '/admin/generations', count: flagged, label: plural(flagged, 'AI document marked for a check', 'AI documents marked for a check') })
  }
  if (failed > 0) {
    rows.push({ key: 'aiFailed', to: '/admin/generations', count: failed, label: plural(failed, 'AI document that failed', 'AI documents that failed') })
  }
  return rows
}

/**
 * A Firestore timestamp, a Date or a date string as the table prints it.
 *
 * Returns the em-dash for anything it cannot read, including an Invalid Date,
 * because a results table that throws takes the whole dashboard with it and a
 * row whose date is unknown is still a row worth showing.
 */
export function formatResultDate(value) {
  if (!value) return '—'
  try {
    const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value)
    if (!date || Number.isNaN(date.getTime?.())) return '—'
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return '—'
  }
}
