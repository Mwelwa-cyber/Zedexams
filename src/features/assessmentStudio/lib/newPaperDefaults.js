/**
 * newPaperDefaults — what a new paper starts with (T3-26).
 *
 * It used to open as Grade 4, Integrated Science, Term 1 for everyone. Now the
 * class and subject come from the teacher's Teaching Profile and the term and
 * year from the school calendar (between terms, the one about to open). A link
 * that names its own class, subject or term still wins, and anything unknown
 * keeps the studio's own default.
 *
 * Pure apart from the profile seed the caller reads.
 */

import { resolveTeachingContext } from '../../../utils/calendarResolver.js'
import { normalizeSubject } from '../../../config/curriculum.js'
import { assessmentDefaultsFromParams } from './assessmentDeepLink.js'

/** Term and year from the school calendar, as the form stores them. */
export function termDefaults(now = new Date()) {
  const context = resolveTeachingContext({ referenceDate: now })
  if (context.status !== 'ok' || !context.termNumber) return {}
  return { term: String(context.termNumber), year: context.academicYear }
}

/**
 * Class, subject, topic and term a link names. The subject is put the way a
 * saved paper is read back ("Science" → "Integrated Science"), so a paper does
 * not change its subject and name the first time it is reopened.
 */
export function linkDefaults(params) {
  const found = assessmentDefaultsFromParams(params)
  return found.subject ? { ...found, subject: normalizeSubject(found.subject) } : found
}

/**
 * Class, subject and curriculum from a Teaching Profile seed
 * (`{curriculum:'cbc'|'previous', grade:'G5', subject:'mathematics'}`).
 */
export function profileDefaults(seed) {
  if (!seed) return {}
  const found = linkDefaults({ get: key => seed[key] || null })
  if (!found.grade && !found.subject) return {}
  return { ...found, framework: seed.curriculum === 'previous' ? '2013' : '2023' }
}

export function newPaperDefaults({ seed = null, now } = {}) {
  return { ...termDefaults(now), ...profileDefaults(seed) }
}
