/**
 * Content Library quiz-card health checks. Pure — no React, no Firebase.
 *
 * Two things the library used to print as plain facts when they are faults:
 *  - a quiz with ZERO questions (an import that never produced any) read as a
 *    bare "0 Q" beside a normal-looking card;
 *  - a quiz whose TITLE names one grade while its grade FIELD says another
 *    ("Grade 7 English First Paper 2023" filed under Grade 5), which sends the
 *    quiz to the wrong learners' library.
 */

/** True when the count is genuinely empty (not "out of sync", not unknown). */
export function isEmptyQuiz(quiz) {
  if (!quiz || typeof quiz !== 'object') return false
  if (quiz.questionCount === undefined || quiz.questionCount === null) return false
  const none = (Number(quiz.questionCount) || 0) === 0
  const signals = (Number(quiz.reviewCount) || 0) + (Number(quiz.passageCount) || 0)
  return none && signals === 0
}

/** The grade a title names ("Grade 7 …"), or null. Only a leading mention counts. */
export function gradeNamedInTitle(title) {
  const m = /^\s*grade\s*([1-9]|1[0-2])\b/i.exec(String(title || ''))
  return m ? Number(m[1]) : null
}

/** `{titleGrade, fieldGrade}` when they disagree, else null. */
export function gradeMismatch(quiz) {
  if (!quiz) return null
  const titleGrade = gradeNamedInTitle(quiz.title)
  const fieldGrade = Number(String(quiz.grade ?? '').replace(/\D/g, ''))
  if (!titleGrade || !fieldGrade) return null
  return titleGrade === fieldGrade ? null : { titleGrade, fieldGrade }
}

/** "1 quiz needs classification" / "3 quizzes need classification". */
export function classificationTitle(n) {
  return n === 1 ? '1 quiz needs classification' : `${n} quizzes need classification`
}
