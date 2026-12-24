/**
 * Moving a class up a grade: work out what the new register inherits and which
 * learners travel with it. Pure — no Firebase — so it loads under plain `node`
 * for scripts/test-class-promotion.mjs. The caller does the writes.
 *
 * The new register is a NEW class (the old one and its marks stay untouched as
 * the record of the year just finished). Learners keep their permanent
 * `learnerId`, so the same child is recognisable across the two years; what
 * belongs to the old class — dates joined/left, the old class number — stays
 * behind.
 */

import {
  CLASS_REGISTER_GRADES,
  formatClassGrade,
  suggestClassName,
} from '../../../shared/schemas/classRegister.js'

// Grades firestore.rules (_validRegGrade) lets a register be created with. The
// schema's ladder runs further (Forms 5–6), but a class created there would be
// rejected, so a move up stops at the last grade the rules accept.
const WRITABLE_GRADES = new Set(['reception', '1', '2', '3', '4', '5', '6', '7', 'form-1', 'form-2', 'form-3', 'form-4'])

/** The grade after this one on the school ladder, or null when there is none. */
export function nextRegisterGrade(grade) {
  const idx = CLASS_REGISTER_GRADES.indexOf(String(grade ?? ''))
  if (idx === -1) return null
  const next = CLASS_REGISTER_GRADES[idx + 1] ?? null
  return next && WRITABLE_GRADES.has(next) ? next : null
}

// "5" from grade '5', "1" from 'form-1'; '' for a worded grade.
const gradeNumber = (grade) => String(grade ?? '').match(/\d+$/)?.[0] ?? ''

/** What the class is called once it has moved up. The teacher can change it. */
export function promotedClassName(register, newGrade = nextRegisterGrade(register?.grade)) {
  const oldLabel = formatClassGrade(register.grade)
  const typed = String(register.className ?? '').trim()
  // Named by default ("Grade 4A") → name the new class the same way.
  // (Before 2026-12 a longer stream was joined on without a space: "Grade 6Blue".)
  const stream = String(register.stream ?? '').trim()
  if (!typed || typed === suggestClassName(register.grade, stream) || (stream && typed === `${oldLabel}${stream}`)) {
    return suggestClassName(newGrade, register.stream)
  }
  // Custom name that mentions the grade ("Grade 4 Blue") → swap the grade.
  if (typed.includes(oldLabel)) return typed.replace(oldLabel, formatClassGrade(newGrade))
  // Starts with the grade's number ("5B", "5 Blue") → change the number.
  const from = gradeNumber(register.grade)
  const to = gradeNumber(newGrade)
  if (from && to && new RegExp(`^${from}(?!\\d)`).test(typed)) return typed.replace(from, to)
  // Anything else ("Eagles") is the teacher's own name; keep it.
  return typed
}

/**
 * What the next-grade class looks like.
 * Returns { fields, entries, leftBehind }, or null when the class cannot move up.
 *  - fields      the new register's fields (for createRegister)
 *  - entries     the active learners, ready for bulkAddRoster
 *  - leftBehind  learners not carried over (transferred, withdrawn…)
 */
export function planClassPromotion(register, roster) {
  const newGrade = nextRegisterGrade(register?.grade)
  if (!newGrade) return null

  const all = Array.isArray(roster) ? roster : []
  const active = all
    .filter((e) => (e.status || 'active') === 'active')
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))

  const entries = active.map((e) => ({
    learnerId: e.learnerId,
    fullName: e.fullName,
    gender: e.gender ?? null,
    dateOfBirth: e.dateOfBirth ?? null,
    parentPhone: e.parentPhone ?? null,
    admissionNumber: e.admissionNumber ?? null,
    linkedUid: e.linkedUid ?? null,
    status: 'active',
    learnerNumber: '',
    admissionDate: null,
    joinedClassOn: null,
    leftClassOn: null,
    source: 'manual',
  }))

  return {
    fields: {
      className: promotedClassName(register, newGrade),
      grade: newGrade,
      stream: register.stream ?? null,
      year: (Number(register.year) || new Date().getFullYear()) + 1,
      school: register.school ?? null,
      classTeacherName: register.classTeacherName ?? null,
      classTeacherUid: register.classTeacherUid ?? null,
      curriculum: register.curriculum ?? null,
    },
    entries,
    leftBehind: all.length - active.length,
  }
}
