/**
 * pastPaperQuizAccess — pure rules for "can a visitor open this paper's quiz?".
 *
 * One home for the classifier shared by:
 *   - scripts/audit-past-paper-quiz-access.mjs (admin-SDK audit + repair CLI)
 *   - src/features/adminPastPapers (the read-only "Check papers and quizzes"
 *     button on /admin/papers)
 *
 * No Firebase, no React. Tested by scripts/test-past-paper-quiz-access.mjs.
 */

export const PAPER_QUIZ_STATES = {
  OK: 'ok',
  NOT_PUBLIC: 'not_public',
  DAILY_EXAM: 'daily_exam',
  EMPTY: 'empty',
  MISSING: 'missing',
}

/**
 * Pure: what a signed-out visitor would get for this paper's linked quiz.
 *
 * `quiz` is null when the document does not exist. `questionCount` is the
 * REAL count from the questions subcollection, not the quiz's cached
 * `questionCount` field — that field is written by several paths and a paper
 * must not be judged runnable on a number nobody re-verified.
 */
export function classifyPaperQuizLink({ paper, quiz, questionCount }) {
  const paperId = paper?.id ?? null
  const quizId = paper?.quizId ?? null
  const base = { paperId, quizId, title: paper?.title ?? null }

  if (!quiz) return { ...base, state: PAPER_QUIZ_STATES.MISSING }
  if (!(questionCount > 0)) return { ...base, state: PAPER_QUIZ_STATES.EMPTY }
  // Checked BEFORE the flags: a daily-exam-typed quiz can carry both public
  // flags and still 403 every question read, so "flags are on" is not the
  // same as "a visitor can take it".
  if (quiz.quizType === 'daily_exam') {
    return { ...base, state: PAPER_QUIZ_STATES.DAILY_EXAM, questionCount }
  }
  if (quiz.isPublished !== true || quiz.publicAccess !== true) {
    return {
      ...base,
      state: PAPER_QUIZ_STATES.NOT_PUBLIC,
      questionCount,
      isPublished: quiz.isPublished === true,
      publicAccess: quiz.publicAccess === true,
    }
  }
  return { ...base, state: PAPER_QUIZ_STATES.OK, questionCount }
}
