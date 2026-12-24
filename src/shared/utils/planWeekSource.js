/**
 * planWeekSource — which saved document says what a teacher teaches in ONE
 * school week: that week's Weekly Forecast, else that week's row of the newest
 * Scheme of Work.
 *
 * `week` everywhere is getCurrentForecastWeek()'s answer: the week we are in,
 * or week 1 of the next term during the holidays. A forecast or a scheme for
 * another week, term or year is never used: showing week 9 of last term as
 * "this week's lesson" is the bug this file exists for.
 *
 * Pure — no React, no Firebase. Tested by planWeekSource.test.js.
 */

const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : 0
}

const isComplete = (row, list) =>
  Boolean(row) && row.status === 'complete' && Array.isArray(row.output?.[list]) && row.output[list].length > 0

/** Same term, and the same year when the document states one. */
function sameTerm(header, week) {
  if (!header || !week) return false
  if (num(header.term ?? header.termNumber) !== week.termNumber) return false
  const year = num(header.year ?? header.academicYear)
  return !year || year === week.year
}

/** The newest forecast written for exactly this week, or null. Rows are newest first. */
export function forecastForWeek(rows, week) {
  if (!week) return null
  return (Array.isArray(rows) ? rows : []).find((row) => {
    if (!isComplete(row, 'days')) return false
    const header = row.output.header || {}
    return sameTerm(header, week) && num(header.weekNumber) === week.weekNumber
  }) || null
}

/** This term's schemes, newest first. */
export function schemesForTerm(rows, week) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => isComplete(row, 'weeks') && sameTerm(row.output.header, week))
    .map((row) => ({
      id: row.id,
      grade: row.output.header.grade || '',
      subject: row.output.header.subject || '',
      curriculumMode: /^(obc|previous|2013)/i.test(String(row.output.header.curriculum || '')) ? 'previous' : 'cbc',
      weeks: row.output.weeks
        .map((w, i) => ({
          week: num(w?.week ?? w?.weekNumber) || i + 1,
          topic: String(w?.topic || '').trim(),
          subtopic: plainSubtopic(w?.subtopic),
        }))
        .filter((w) => w.topic),
    }))
}

/** "4.1.2 Blood (cont.)" → "4.1.2 Blood": the syllabus has no "(cont.)". */
export function plainSubtopic(value) {
  return String(value || '').replace(/\(\s*cont(?:inued|\.)?\s*\)/gi, '').replace(/\s+/g, ' ').trim()
}

/** The scheme's row for a week, or null. */
export function schemeRow(scheme, weekNumber) {
  return scheme?.weeks?.find((w) => w.week === weekNumber) || null
}

/**
 * What to plan next from a scheme: this week's row, or the first later row
 * whose sub-topic has no lesson plan yet.
 *
 * @param {object} scheme          one schemesForTerm() entry
 * @param {number} weekNumber
 * @param {(row: {week: number, topic: string, subtopic: string}) => boolean} [isPlanned]
 */
export function nextInScheme(scheme, weekNumber, isPlanned = () => false) {
  return (scheme?.weeks || [])
    .filter((w) => w.week >= weekNumber)
    .sort((a, b) => a.week - b.week)
    .find((w) => !isPlanned(w)) || null
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

/** A forecast numbers its days 1 to 5; older ones name them. */
export function namedForecastDays(days) {
  return (Array.isArray(days) ? days : []).map((d) => {
    const n = Number(d?.day)
    return Number.isInteger(n) && n >= 1 && n <= 5 ? { ...d, day: DAY_NAMES[n - 1] } : d
  })
}
