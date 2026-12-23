/**
 * The ± range a question allows. It is stored under two names: the Quiz Editor
 * and the learner's quiz use `tolerance`, the Assessment Studio and the printed
 * paper use `numericTolerance`. Papers and quizzes saved before the two were
 * written together hold the real value under one of them and 0 under the other.
 *
 * Not in numericGrading.js: a grader reads `tolerance` alone, and the learner's
 * quiz is given the resolved value there (buildQuizDisplaySections).
 */
export function resolveNumericTolerance(question) {
  const range = value => {
    const n = value == null || value === '' ? NaN : Number(value)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  return range(question?.tolerance) || range(question?.numericTolerance)
}
