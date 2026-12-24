/**
 * Move a class up a grade: create the next-grade register and copy the active
 * learners across. The old class and its marks are left exactly as they are.
 *
 * The plan (what the new class looks like, who travels) is pure and lives in
 * classPromotion.js; this file is only the Firestore wiring.
 */

import { createRegister, listTeacherRegisters } from '../../../utils/classRegister'
import { listRoster, bulkAddRoster } from '../../../utils/classRoster'
import { planClassPromotion } from './classPromotion'

const sameStream = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()

/**
 * @returns {Promise<{ id: string, fields: object, added: number, skipped: number, leftBehind: number }>}
 * `className` is the new class's name when the teacher changed the suggestion.
 * Throws an Error with a teacher-readable message when the class cannot move up
 * or its next-grade class already exists. If the class is created but copying
 * learners fails part-way, the thrown error carries `newClassId` so the caller
 * can still open the new class.
 */
export async function promoteClass(register, teacherUid, { className } = {}) {
  const roster = await listRoster(register.id)
  const plan = planClassPromotion(register, roster)
  if (!plan) throw new Error('This is the last grade on the register, so there is no next class to move to.')
  // The name the teacher settled on, checked for a clash and saved as typed.
  const chosen = String(className ?? '').trim()
  if (chosen) plan.fields.className = chosen

  // Only a live class of the same name counts as "already moved up": an
  // archived one, or a parallel class (Grade 5 Red beside Grade 5 Blue), is not.
  const existing = await listTeacherRegisters(teacherUid, { status: 'active', limit: 200 })
  const clash = existing.find((r) => (
    r.id !== register.id &&
    r.grade === plan.fields.grade &&
    Number(r.year) === plan.fields.year &&
    sameStream(r.stream, plan.fields.stream) &&
    sameStream(r.className, plan.fields.className)
  ))
  if (clash) throw Object.assign(new Error('The next-grade class already exists — open it from your class list.'), { existingClassId: clash.id })

  const id = await createRegister({ teacherUid, fields: plan.fields })
  try {
    const { added, skipped } = await bulkAddRoster(id, teacherUid, plan.entries, { dedupe: false })
    return { id, fields: plan.fields, added, skipped, leftBehind: plan.leftBehind }
  } catch (err) {
    throw Object.assign(new Error(`The new class was created but its learners could not all be copied: ${err.message || 'unexpected error'}`), { newClassId: id })
  }
}
