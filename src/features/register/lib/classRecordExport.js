/**
 * src/utils/classRecordExport.js
 *
 * Adapt a Class Register marking record into the `schedule` artifact the
 * document exporters (markScheduleToXlsx / markScheduleToDocx /
 * reportCardsToDocx) expect. Pure + dependency-free so it's node-testable.
 *
 * SBA records export as a clean ECZ results sheet: a single "SBA Mark" column
 * rather than the raw per-task marks. Old-curriculum records hold each learner's
 * converted mark out of 10 (their 10% for the grade) — the figure submitted to
 * OMES. New-curriculum records hold the RAW total, because ECZ takes raw task
 * marks and applies the 30% weighting itself. Other record types export their
 * raw mark columns as-is.
 */

import { buildSchedule, termNumber } from '../../../shared/utils/markSchedule.js'
import { computeRecordRows, maxTotalOf } from '../../../utils/classRecordMath.js'
import { sbaYearFigure, sbaFinalOutOf30, recordCurriculum } from './sbaRecordConversion.js'
import { classGradeShortLabel, formatClassGrade } from '../../../shared/schemas/classRegister.js'

function header(record, register) {
  return {
    school: register.school || '',
    grade: register.grade ? classGradeShortLabel(register.grade) : '',
    // Full human label ("Form 1", "Baby Class") — the exporters' headings
    // prefer this over `grade`, so non-"Grade N" classes don't print as
    // "GRADE Form 1" / "GRADE Baby Class".
    gradeLabel: register.grade ? formatClassGrade(register.grade) : '',
    // The headings print the word themselves, so "Term 3" goes in as "3". An
    // SBA record runs all year: it never borrows the class's current term.
    term: termNumber(record.term || (String(record.type || '').startsWith('sba') ? '' : register.term)),
    year: record.year || register.year || '',
    // What the record is, so a mid-term test is not headed "End of term".
    title: record.title || '',
    assessmentType: record.assessmentType || '',
  }
}

/**
 * Build the exporter `schedule` for a record. Returns { header, subjects, pupils }
 * where pupils carry total, dense-ranked position and a teacher-voice comment
 * (via buildSchedule).
 */
export function recordToSchedule(record, register) {
  if (record.type === 'sba') {
    // One mark column: the ECZ /10 (old curriculum) or the raw total (new).
    const rawMax = maxTotalOf(record.columns || [])
    const rows = computeRecordRows({
      snapshot: record.rosterSnapshot || [],
      columns: record.columns || [],
      marks: record.marks || {},
    })
    const isCbc = recordCurriculum(record) === 'cbc'
    const subjects = [{ key: 'sba10', label: 'SBA Mark', max: isCbc ? rawMax : 10 }]
    const pupils = buildSchedule(
      rows.map((r, i) => ({
        sn: i + 1,
        name: r.fullName || '',
        marks: r.sat ? { sba10: isCbc ? r.total : sbaYearFigure(record, r.total, rawMax) } : {},
      })),
      subjects,
    )
    return { header: header(record, register), subjects, pupils }
  }

  if (record.type === 'sba_final' && recordCurriculum(record) === 'cbc') {
    // New curriculum: the grades' columns are raw totals of different sizes, so
    // export the one figure that matters — the weighted mark out of 30.
    const subjects = [{ key: 'final30', label: 'Final SBA /30', max: 30 }]
    const rows = computeRecordRows({
      snapshot: record.rosterSnapshot || [],
      columns: record.columns || [],
      marks: record.marks || {},
    })
    const pupils = buildSchedule(
      rows.map((r, i) => ({ sn: i + 1, name: r.fullName || '', marks: r.sat ? { final30: sbaFinalOutOf30(record, r.total) } : {} })),
      subjects,
    )
    return { header: header(record, register), subjects, pupils }
  }

  const subjects = (record.columns || []).map((c) => ({ key: c.key, label: c.label, max: Number(c.max) || 0 }))
  const pupils = buildSchedule(
    (record.rosterSnapshot || []).map((s, i) => ({
      sn: i + 1,
      name: s.fullName || '',
      marks: (record.marks && record.marks[s.rosterId]) || {},
    })),
    subjects,
  )
  return { header: header(record, register), subjects, pupils }
}
