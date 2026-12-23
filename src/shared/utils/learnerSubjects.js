/**
 * The subjects a learner picked (`users.learnerSubjects`), read one way.
 *
 * Setup asks for them and Settings › Learning changes them. They decide what
 * comes FIRST, never what is hidden: an empty or missing pick means "every
 * subject the grade takes".
 *
 * Pure: `test:learner-subjects`.
 */

/**
 * Which of the grade's subjects are picked. A stored subject the grade does
 * not take is dropped: a learner who picked in Grade 6 and moved up to Grade 7
 * must not carry a subject the new grade does not sit.
 */
export function resolveSetupSubjects(picked, gradeSubjectIds) {
  const all = Array.isArray(gradeSubjectIds) ? gradeSubjectIds : []
  if (!Array.isArray(picked) || picked.length === 0) return all
  const kept = picked.filter((id) => all.includes(id))
  return kept.length > 0 ? kept : all
}

/** The list with the picked subjects first; both halves keep their own order. */
export function pickedSubjectsFirst(list, picked, idOf = (s) => s.id) {
  const rows = Array.isArray(list) ? list : []
  const on = new Set(resolveSetupSubjects(picked, rows.map(idOf)))
  if (on.size === 0 || on.size === rows.length) return rows
  return [...rows.filter((s) => on.has(idOf(s))), ...rows.filter((s) => !on.has(idOf(s)))]
}

/**
 * The pick to store after one subject is switched. Every subject on, or none,
 * is stored as [] ("no preference"), the same as an untouched setup.
 */
export function togglePickedSubject(picked, gradeSubjectIds, id) {
  const all = Array.isArray(gradeSubjectIds) ? gradeSubjectIds : []
  const on = new Set(resolveSetupSubjects(picked, all))
  if (on.has(id)) on.delete(id)
  else on.add(id)
  return on.size === all.length ? [] : all.filter((x) => on.has(x))
}
