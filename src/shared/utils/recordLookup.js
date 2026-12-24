/**
 * Finding the record of work a teacher already keeps for a class.
 *
 * One record runs for a whole term, so the Record of Work studio offers the
 * saved one instead of starting a second, and the Weekly Forecast's "Update
 * Record of Work" opens it at the right week.
 *
 * Pure: pass in the saved `record_of_work` documents.
 * Run tests: npm run test:record-of-work-planning
 */

import { toKbSubjectKey } from './paperTaxonomy.js'
import { studioLabelToKbGrade } from './curriculumSelectorConstants.js'
import { schemeGradeOf, schemeSubjectKeyOf, schemeSavedMs } from './schemePicker.js'
import { genTerm, genYear } from '../../utils/prepareThisWeek.js'

const newestFirst = (rows) => [...rows].sort((a, b) => schemeSavedMs(b) - schemeSavedMs(a))

const usable = (rows) => (Array.isArray(rows) ? rows : [])
  .filter((r) => r && r.id && Array.isArray(r.output?.weeks) && r.output.weeks.length)

const sameTerm = (r, { term, year }) =>
  genTerm(r) === Number(term) && Number(genYear(r)) === Number(year)

/** The newest saved record for this class, subject, term and year, or null. */
export function findSavedRecord(rows, { grade, subject, term, year } = {}) {
  const wantGrade = grade ? studioLabelToKbGrade(String(grade).trim()) : ''
  const wantSubject = toKbSubjectKey(String(subject || '').trim())
  if (!wantGrade || !wantSubject || !term || !year) return null
  return newestFirst(usable(rows).filter((r) =>
    sameTerm(r, { term, year }) &&
    schemeGradeOf(r) === wantGrade &&
    schemeSubjectKeyOf(r) === wantSubject))[0] || null
}

/**
 * The records to offer when the studio opens: this term's, newest first, or the
 * latest three when the term has none yet (a holiday, the start of a term).
 */
export function recordsToOffer(rows, { term, year } = {}) {
  const all = newestFirst(usable(rows))
  const thisTerm = all.filter((r) => sameTerm(r, { term, year }))
  return thisTerm.length
    ? { records: thisTerm.slice(0, 8), thisTerm: true }
    : { records: all.slice(0, 3), thisTerm: false }
}

/** The studio address for a saved record, on one week when a number is given. */
export function recordOfWorkPath(id, week) {
  const n = Number(week)
  return `/teacher/generate/record-of-work?gen=${encodeURIComponent(id)}${Number.isInteger(n) && n > 0 ? `&week=${n}` : ''}`
}
