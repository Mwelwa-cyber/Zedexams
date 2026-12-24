// The subjects a picture can be filed under, and how a stored one is written.
import { TEACHER_SUBJECTS } from '../../../config/teacherTaxonomy'

export const SUBJECT_OPTIONS = [
  { value: '_generic', label: 'All subjects' },
  ...TEACHER_SUBJECTS.filter((s) => s.value),
]

export function subjectLabel(value) {
  const key = String(value || '')
  const words = key.replace(/_/g, ' ').trim()
  return SUBJECT_OPTIONS.find((s) => s.value === key)?.label
    || words.charAt(0).toUpperCase() + words.slice(1)
}
