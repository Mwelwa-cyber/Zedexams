/**
 * The time limit a past paper's quiz starts with when the Studio creates it.
 *
 * The Studio used to create the quiz with no `duration`, so the Quiz Editor
 * showed its generic default of 30 minutes on every paper — a 60- or
 * 75-minute exam opened as a 30-minute quiz, and the admin had to notice and
 * fix it by hand on each one.
 *
 * The paper's real length is already resolved by the shared exam-spec ladder
 * (`resolveExamSpec`). Only the rungs that describe THIS paper are used here:
 *   - recorded: an admin typed it in the Details step,
 *   - printed:  read off the paper's cover,
 *   - official: the ECZ length for the grade + subject.
 * The estimated and default rungs are not: at creation the quiz holds no
 * questions, so an estimate is meaningless and the 90-minute default is a
 * placeholder, not a fact about the paper. In those cases this returns null
 * and the editor keeps its own default, exactly as before.
 *
 * The result is clamped to 5–180 whole minutes because that is what the
 * `quizzes` rule accepts for `duration` (validQuizFields in firestore.rules);
 * a value outside it would make the create write fail.
 *
 * Lives in src/utils because two features read it: the Past Paper Studio
 * (when it creates the linked quiz) and the Quiz Editor (the "this paper is
 * 75 minutes — use that?" hint for quizzes made before the Studio set it).
 */
import { resolveExamSpec, EXAM_SPEC_SOURCE } from './paperExamSpec.js'

export const QUIZ_DURATION_MIN = 5
export const QUIZ_DURATION_MAX = 180

const PAPER_RUNGS = new Set([
  EXAM_SPEC_SOURCE.RECORDED,
  EXAM_SPEC_SOURCE.PRINTED,
  EXAM_SPEC_SOURCE.OFFICIAL,
])

/**
 * @param {object} paper `{ grade, subject, durationMinutes, printedSpec }`
 * @returns {number|null} whole minutes for `quizzes/{id}.duration`, or null
 */
export function paperQuizDuration(paper = {}) {
  const spec = resolveExamSpec({ paper })
  if (!PAPER_RUNGS.has(spec.durationSource)) return null
  const minutes = Math.round(Number(spec.durationMinutes))
  if (!Number.isFinite(minutes) || minutes <= 0) return null
  return Math.min(QUIZ_DURATION_MAX, Math.max(QUIZ_DURATION_MIN, minutes))
}
