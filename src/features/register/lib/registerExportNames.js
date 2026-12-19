/**
 * registerExportNames — what a register export is called.
 *
 * Pure module: no React, Firebase or DOM, so the node suite imports it
 * directly (registerExportNames.test.js).
 *
 * A downloaded file is found again by its name, weeks later, in a folder full
 * of downloads. So the name says what it is in the words a teacher uses —
 * "Grade 3 Register, January 2027.pdf" — instead of a slug.
 */

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** "2027-01-11" → "11 Jan" (or "11 Jan 2027" with the year). */
export function formatDayMonth(dateIso, withYear = false) {
  const iso = String(dateIso || '')
  const day = Number(iso.slice(8, 10))
  const month = MONTHS[Number(iso.slice(5, 7)) - 1]
  if (!day || !month) return ''
  return `${day} ${month.slice(0, 3)}${withYear ? ` ${iso.slice(0, 4)}` : ''}`
}

/**
 * A file name that every computer and phone accepts. Characters Windows
 * refuses become spaces, runs of spaces collapse, and a name that would be
 * empty falls back to "Register".
 */
export function exportFileName(stem, ext) {
  const safe = String(stem ?? '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+,/g, ',')
    .trim()
    .replace(/[. ]+$/, '')
  const extension = String(ext || '').replace(/^\./, '')
  return `${safe || 'Register'}${extension ? `.${extension}` : ''}`
}

/**
 * The month the Monthly register opens on: this month when the term has it,
 * else the latest month already begun, else the term's first month. 'term'
 * when there are no months at all (no calendar yet).
 */
export function defaultExportMonthKey(months, todayIso) {
  const list = Array.isArray(months) ? months : []
  if (!list.length) return 'term'
  const thisMonth = String(todayIso || '').slice(0, 7)
  if (list.some((m) => m.key === thisMonth)) return thisMonth
  const begun = list.filter((m) => m.key <= thisMonth)
  return (begun.length ? begun[begun.length - 1] : list[0]).key
}

/**
 * What the chosen dates are called: "Term 1 2027" for the whole term,
 * "January 2027" for a month, "11 Jan to 22 Jan 2027" for chosen dates (taken
 * from the days actually in range, so the name never promises days the sheet
 * does not hold).
 */
export function exportDatesLabel({ rangeMode, months = [], days = [], termName = 'Term' }) {
  if (rangeMode === 'term') return termName
  if (rangeMode === 'custom') {
    const first = days[0]?.date
    const last = days[days.length - 1]?.date
    if (!first) return termName
    return first === last
      ? formatDayMonth(first, true)
      : `${formatDayMonth(first)} to ${formatDayMonth(last, true)}`
  }
  return months.find((m) => m.key === rangeMode)?.label || termName
}
