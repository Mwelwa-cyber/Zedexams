/**
 * The Grade 7 subjects that have notes, by the name curriculum.js gives them.
 *
 * /grade-7 is read by visitors and saved as a ready-made page, and a visitor
 * may not read the published notes list, so the page cannot ask. The names are
 * written here instead, and gradeNotes.test.js fails when the notes we ship
 * gain or lose a subject.
 */
const GRADE_7_SUBJECTS_WITH_NOTES = [
  'English', 'Mathematics', 'Integrated Science', 'Social Studies', 'Technology Studies',
]

export const hasGrade7Notes = (subject) => GRADE_7_SUBJECTS_WITH_NOTES.includes(subject)
