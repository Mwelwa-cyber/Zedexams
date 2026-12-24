/**
 * classCounts — boys and girls for the plan's header, from the teacher's own
 * Class List.
 *
 * Only when exactly ONE class is this grade: a teacher with 5A and 5B did not
 * say which one the lesson is for, and a wrong number on a printed plan is
 * worse than a blank to fill in by hand. The same goes for a class with any
 * learner whose gender is not recorded.
 */
import { normalizeLearnerStatus } from '../../../utils/learnerStatus.js'
import { studioGradeFrom } from './lessonLinkContext.js'

/** The one active class for this grade, or null. */
export function onlyClassForGrade(registers, grade) {
  const mine = (registers || []).filter((r) => (
    r?.status !== 'archived' && Boolean(grade) && studioGradeFrom(r?.grade) === grade
  ))
  return mine.length === 1 ? mine[0] : null
}

/** { boys, girls } from a roster, or null when it cannot say for every learner. */
export function countBoysAndGirls(roster) {
  const active = (roster || []).filter((l) => normalizeLearnerStatus(l?.status) === 'active')
  if (!active.length || active.some((l) => l.gender !== 'M' && l.gender !== 'F')) return null
  const boys = active.filter((l) => l.gender === 'M').length
  return { boys, girls: active.length - boys }
}

/**
 * Look both up. Never throws and never takes longer than `waitMs`: a finished
 * plan must not wait for it.
 */
export async function classCountsFor({ uid, grade, listRegisters, listRoster, waitMs = 4000 }) {
  const lookUp = (async () => {
    const one = onlyClassForGrade(await listRegisters(uid), grade)
    return one ? countBoysAndGirls(await listRoster(one.id)) : null
  })().catch(() => null)
  let timer
  const tooSlow = new Promise((resolve) => { timer = setTimeout(() => resolve(null), waitMs) })
  const counts = await Promise.race([lookUp, tooSlow])
  clearTimeout(timer)
  return counts
}
