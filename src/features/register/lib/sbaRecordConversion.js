/**
 * Curriculum-aware conversion for Class Register SBA records.
 *
 * A record's `curriculum` field says which SBA instrument it follows. Records
 * saved before the new curriculum existed have no field and count as the old
 * (OBC) one, so their /10 and /30 figures never change.
 *
 *   old (OBC, Grades 5–7): a year record converts to a mark out of 10; the
 *     Final SBA record adds three /10 marks into a /30.
 *   new (CBC, Grades 4–5): ECZ takes the RAW task marks, so a year record
 *     shows a percentage; the Final SBA record adds the two grades' raw totals
 *     and weights the sum to 30.
 *
 * Pure and dependency-light so it runs under plain `node` for the scripts.
 */

import { maxTotalOf } from '../../../utils/classRecordMath.js'
import { SBA_GRADE_VALUES } from '../../../config/sba.js'
import { convertSbaCbcMark, SBA_CBC_GRADES } from '../../../config/sbaCbc.js'
import {
  SBA_CURRICULUM_CBC,
  SBA_CURRICULUM_OBC,
  convertSheetMark,
  sheetConversion,
} from '../../../config/sbaCurriculum.js'

/** 'cbc' only when the record says so; a missing field is the old curriculum. */
export function recordCurriculum(record) {
  return record?.curriculum === SBA_CURRICULUM_CBC ? SBA_CURRICULUM_CBC : SBA_CURRICULUM_OBC
}

/**
 * The grade (a number) a year record was made for. New records carry their own
 * `grade`; older ones don't, so they take the register's grade as the fallback.
 */
export function recordGrade(record, registerGrade) {
  const own = Number(record?.grade)
  if (Number.isInteger(own) && own > 0) return own
  return Number(registerGrade)
}

/** The converted per-learner figure of a year record (/10 old, percent new). */
export function sbaYearFigure(record, total, max) {
  return convertSheetMark(recordCurriculum(record), total, max)
}

/** Column heading and unit for a year record's converted figure. */
export function sbaYearLabel(record) {
  const isCbc = recordCurriculum(record) === SBA_CURRICULUM_CBC
  return { column: sheetConversion(recordCurriculum(record)).column, unit: isCbc ? '%' : '/10' }
}

/** A Final SBA learner's mark out of 30 from the record's own total. */
export function sbaFinalOutOf30(record, total) {
  if (recordCurriculum(record) !== SBA_CURRICULUM_CBC) return Number(total) || 0
  return convertSbaCbcMark(total, maxTotalOf(record.columns || []))
}

/** Grade values (G4/G5 or G5/G6/G7) the curriculum runs in. */
export function sbaGradeValues(curriculum) {
  return curriculum === SBA_CURRICULUM_CBC ? SBA_CBC_GRADES.map((g) => g.value) : SBA_GRADE_VALUES
}

/** 'G4'… for a register grade in the curriculum, or null when it has no SBA. */
export function sbaGradeFor(grade, curriculum) {
  const g = `G${String(grade || '').trim()}`
  return sbaGradeValues(curriculum).includes(g) ? g : null
}

/**
 * Which curriculum a class should use. Grade 4 exists only in the new one and
 * Grades 6–7 only in the old one; Grade 5 (and anything else) follows the
 * teacher's choice.
 */
export function curriculumForGrade(grade, preferred) {
  const g = String(grade || '').trim()
  if (g === '4') return SBA_CURRICULUM_CBC
  if (g === '6' || g === '7') return SBA_CURRICULUM_OBC
  return preferred
}

/** Subjects that already have a record of this type in this curriculum. */
export function subjectsWithRecord(records, type, curriculum) {
  const done = new Set()
  for (const r of records || []) {
    if (r?.type === type && r.subject && recordCurriculum(r) === curriculum) done.add(r.subject)
  }
  return done
}

/** The first subject without a record yet (so "create" lands on the next job). */
export function firstOpenSubject(subjects, done) {
  return (subjects.find((s) => !done.has(s.value)) || subjects[0] || {}).value || ''
}

/** How many learners in a record have at least one mark entered. */
export function markedLearnerCount(record) {
  const marks = record?.marks || {}
  return (record?.rosterSnapshot || []).filter((s) => {
    const m = marks[s.rosterId]
    return m && Object.values(m).some((v) => v !== '' && v != null && Number.isFinite(Number(v)))
  }).length
}

/**
 * Where each subject stands for the class, for the overview. `year` is one of
 * 'none' (no record), 'empty' (record, no marks), 'partial' (some learners
 * marked), 'done' (every learner has marks); `final` is 'none' or 'created'.
 */
export function subjectProgress(records, subjects, curriculum) {
  const pick = (type, subject) => (records || []).filter(
    (r) => r.type === type && r.subject === subject && recordCurriculum(r) === curriculum,
  )
  return subjects.map((sub) => {
    const yearRecs = pick('sba', sub.value)
    let year = 'none'
    let marked = 0
    let total = 0
    for (const rec of yearRecs) {
      const m = markedLearnerCount(rec)
      const t = rec.rosterSnapshot?.length || 0
      if (m > marked || (m === marked && t > total)) { marked = m; total = t }
    }
    if (yearRecs.length) {
      year = marked === 0 ? 'empty' : marked < total ? 'partial' : 'done'
    }
    return {
      value: sub.value,
      label: sub.label,
      year,
      marked,
      total,
      final: pick('sba_final', sub.value).length ? 'created' : 'none',
    }
  })
}
