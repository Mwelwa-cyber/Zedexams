/**
 * A teacher reads the papers and nothing else: no quiz, timed practice, score
 * or attempts (owner, 2026-12-26: "they just need the past papers only. They
 * don't need to do the quiz"). An admin counts as a teacher everywhere else in
 * the app, and keeps the quizzes to check them. One answer for the list, the
 * paper page and the quiz routes (app/guards/PapersOnlyForTeachers.jsx).
 *
 * @param {{isTeacher?: boolean, isAdmin?: boolean}} auth from useAuth
 */
export function readsPapersOnly({ isTeacher = false, isAdmin = false } = {}) {
  return Boolean(isTeacher) && !isAdmin
}
