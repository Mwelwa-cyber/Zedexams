import { SUBJECTS } from '../../../config/curriculum.js'
import { LESSON_GRADES, LESSON_TERMS } from './lessonConstants.js'

/**
 * The class, subject and term a new slide lesson starts on: the teacher's own,
 * when slide lessons cover them. Anything unknown is left out, so the empty
 * lesson's own value stands.
 *
 * @param {{ grade?: string, subject?: string }|null} assignment from the Teaching Profile
 * @param {number|string|null} termNumber the school calendar's term
 */
export function lessonStartDetails(assignment, termNumber) {
  const grade = String(assignment?.grade || '').replace(/^G/i, '')
  const subject = SUBJECTS.find((s) => s.canonicalId === assignment?.subject || s.id === assignment?.subject)?.label
  const term = String(termNumber || '')
  return {
    ...(LESSON_GRADES.includes(grade) ? { grade } : {}),
    ...(subject ? { subject } : {}),
    ...(LESSON_TERMS.includes(term) ? { term } : {}),
  }
}
