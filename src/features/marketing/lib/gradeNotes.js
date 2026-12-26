/**
 * Which Grade 7 subjects have notes, by the name curriculum.js gives them.
 *
 * /grade-7 is read by visitors and saved as a ready-made page, and a visitor
 * may not read the published notes list, so the page cannot ask. Only the
 * subjects still WITHOUT notes are written here (the rest come from the
 * catalogue), and gradeNotes.test.js fails when the notes we ship gain or lose
 * a subject.
 */
const GRADE_7_SUBJECTS_WITHOUT_NOTES = ['Home Economics']

export const hasGrade7Notes = (subject) => !GRADE_7_SUBJECTS_WITHOUT_NOTES.includes(subject)
