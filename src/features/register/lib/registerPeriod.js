/**
 * Which term a class's register opens on. Pure (no React or Firebase).
 *
 * The term saved on the class wins. A class with none (the normal case: a
 * class runs all year) follows the school calendar: the term running now;
 * between terms the one that has just closed, or the next one once it opens
 * within two weeks. A class for another year opens on that year's nearest term.
 */

import { TERMS, filterRecordsByPeriod, recordMatchesPeriod } from '../../../utils/classTerms.js'
import { getMostRecentTerm, getNextTerm, daysUntil } from '../../../utils/moeCalendar.js'

const OPENS_SOON_DAYS = 14

/** Today's term by the school calendar: { term: 'Term 1', year }. */
export function currentPeriod(date = new Date()) {
  const recent = getMostRecentTerm(date)
  const next = recent?.phase === 'in-term' ? null : getNextTerm(date)
  const pick = next && (!recent || daysUntil(next.term.open, date) <= OPENS_SOON_DAYS) ? next : recent
  return pick
    ? { term: TERMS[pick.termIndex], year: pick.year }
    : { term: TERMS[0], year: date.getFullYear() }
}

export function registerPeriod(register, date = new Date()) {
  const now = currentPeriod(date)
  const year = Number(register?.year) || now.year
  if (TERMS.includes(register?.term)) return { term: register.term, year }
  if (year === now.year) return now
  return { term: year > now.year ? TERMS[0] : TERMS[TERMS.length - 1], year }
}

/**
 * Which records a learner added today is offered into: this term's. A class
 * with no term saved also has older records filed with none, and they count.
 */
export function newLearnerScope(register, date = new Date()) {
  return { ...registerPeriod(register, date), includeNoTerm: !register?.term }
}

/**
 * The records a class page shows for the term picked in its View menu. For a
 * class with no term saved, "This term" is the school calendar's, the one its
 * new records are filed under, and older records filed with no term stay in
 * view beside them.
 */
export function recordsInView(records, view, register, date = new Date()) {
  const period = registerPeriod(register, date)
  if (register?.term || (view && view !== 'current')) return filterRecordsByPeriod(records, view, period)
  return (records || []).filter((r) => (
    recordMatchesPeriod(r, period) || (!r.term && Number(r.year) === period.year)
  ))
}
