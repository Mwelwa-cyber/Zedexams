/**
 * lessonPlanText — small print rules that the preview, the print window, the
 * PDF and the Word file must all apply the same way.
 *
 * Pure: no DOM, no Firebase, no docx.
 */

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/**
 * A lesson date as it is written on paper: "2027-01-11" → "11 January 2027".
 * Formatted when the plan is printed, so plans saved with the raw date are
 * right too. Anything that is not a plain date is printed as it was typed.
 *
 * @param {unknown} value
 * @param {{ short?: boolean }} [opts]  short → "11 Jan 2027" (file names)
 * @returns {string}
 */
export function formatPlanDate(value, { short = false } = {}) {
  const raw = String(value ?? '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(raw)
  if (!m) return raw
  const month = MONTHS[Number(m[2]) - 1]
  const day = Number(m[3])
  if (!month || day < 1 || day > 31) return raw
  return `${day} ${short ? month.slice(0, 3) : month} ${m[1]}`
}

/**
 * One line of a progression cell, split into the mark it prints with and its
 * words. A numbered line keeps its own number ("1.") and gets no dash, so
 * exercise questions read as a numbered list; every other line gets one dash,
 * whether or not it was typed with one.
 *
 * @param {unknown} line
 * @returns {{ mark: string, text: string }}
 */
export function cellLine(line) {
  const s = String(line ?? '').replace(/^\s*[–—•*-]\s*/, '').trim()
  // A space or a letter must follow the point: "1.5 litres" is not a number line.
  const numbered = /^(\d{1,2})[.)](?:\s+|(?=[A-Za-z]))(?:[–—•*-]\s+)?(\S[\s\S]*)$/.exec(s)
  if (numbered) return { mark: `${numbered[1]}.`, text: numbered[2] }
  if (/^(?:question|task)\s*\d{1,2}\s*[:.)]/i.test(s)) return { mark: '', text: s }
  return { mark: '–', text: s }
}

/**
 * What "No of pupils" prints for boys and girls: the numbers when they are
 * known, otherwise a line to write on.
 *
 * @param {{ boys?: unknown, girls?: unknown }} [meta]
 * @returns {{ boys: string, girls: string, total: string }}
 */
export function pupilCounts(meta = {}) {
  const BLANK = '______'
  const count = (v) => {
    const s = String(v ?? '').trim()
    return /^\d{1,3}$/.test(s) ? String(Number(s)) : ''
  }
  const boys = count(meta?.boys)
  const girls = count(meta?.girls)
  return {
    boys: boys || BLANK,
    girls: girls || BLANK,
    total: boys && girls ? String(Number(boys) + Number(girls)) : BLANK,
  }
}
