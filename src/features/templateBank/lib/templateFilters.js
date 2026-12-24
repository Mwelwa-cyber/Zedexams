import { SYLLABUS_OPTIONS, getActiveGradeForms, getSubjectsForGradeForm } from '../../../config/library.js'
import { gradeLabel, normalizeCurriculumType, subjectLabel } from '../../../utils/teachingProfileCore.js'

export const EMPTY_FILTERS = {
  curriculum: '', grade: '', subject: '', topic: '', subtopic: '',
  competency: '', specificOutcome: '', keywords: '',
}

const syllabi = (curriculum) => (curriculum ? [curriculum] : SYLLABUS_OPTIONS.map((o) => o.value))
const unique = (list) => [...new Set(list)]

/** Grades to pick from; with no curriculum chosen, the grades of both. */
export function gradeOptions(curriculum) {
  return unique(syllabi(curriculum).flatMap((s) => getActiveGradeForms(s).map((g) => g.value)))
}

export function subjectOptions(curriculum, grade) {
  return unique(syllabi(curriculum).flatMap((s) => getSubjectsForGradeForm(s, grade)))
}

const plain = (name) => String(name || '').toLowerCase().replace(/\s*\(.*\)$/, '').replace(/ language$/, '').trim()

/** "English" and "English Language" are one subject. */
export const sameSubject = (a, b) => plain(a) === plain(b)

/**
 * The grade and subject of the teacher's own class, as these filters name them.
 * '' for one the lists do not have. The profile keeps Forms as grades 8 to 12:
 * the new curriculum calls Grade 8 Form 1.
 */
export function filtersForClass(assignment) {
  const names = gradeLabel(assignment?.grade || '').replace(/\s*\(.*\)$/, '').split('/').map((n) => n.trim())
  const wanted = normalizeCurriculumType(assignment?.curriculumType) === 'cbc' ? names.reverse() : names
  const grade = wanted.find((n) => gradeOptions('').includes(n)) || ''
  const subject = grade
    ? subjectOptions('', grade).find((s) => sameSubject(s, subjectLabel(assignment.subject, assignment.grade))) || ''
    : ''
  return { grade, subject }
}
