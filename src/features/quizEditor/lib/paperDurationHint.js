/**
 * "This paper is 75 minutes — use that?" — when the Quiz Editor offers to put
 * a past-paper quiz on its paper's own time. Pure.
 *
 * Quizzes the Past Paper Studio created before it started setting the time
 * carry no duration, so the editor shows its generic default of 30 minutes on
 * a 60- or 75-minute exam. A stored 30 cannot be told apart from a 30 someone
 * chose, so this is only ever a HINT: the editor shows it, and nothing changes
 * until the admin taps it. It is offered when ALL of these hold:
 *   - the quiz is linked to a past paper,
 *   - its duration is still the old default (30),
 *   - the paper states its own time (typed, printed on the cover, or the
 *     official ECZ length — paperQuizDuration returns null otherwise),
 *   - that time is not 30 as well,
 *   - the admin has not dismissed the hint in this editing session.
 */
import { paperQuizDuration } from '../../../utils/paperQuizDuration.js'

/** The Quiz Editor's generic default, which unset quizzes fall back to. */
export const OLD_DEFAULT_DURATION = 30

/**
 * @param {object} args
 * @param {string|null} args.paperId the linked paper's id, if any
 * @param {unknown} args.duration the quiz's current duration (minutes)
 * @param {object|null} args.paper the linked paper doc (grade, subject, durationMinutes, printedSpec)
 * @param {boolean} [args.dismissed]
 * @returns {{minutes: number, message: string, actionLabel: string}|null}
 */
export function paperDurationHint({ paperId, duration, paper, dismissed = false } = {}) {
  if (!paperId || dismissed || !paper || typeof paper !== 'object') return null
  if (Number(duration) !== OLD_DEFAULT_DURATION) return null
  const typed = Number(paper.durationMinutes)
  const minutes = paperQuizDuration({
    grade: paper.grade,
    subject: paper.subject,
    durationMinutes: Number.isFinite(typed) && typed > 0 ? typed : null,
    printedSpec: paper.printedSpec,
  })
  if (minutes == null || minutes === OLD_DEFAULT_DURATION) return null
  return {
    minutes,
    message: `This paper is ${minutes} minutes — use that?`,
    actionLabel: `Use ${minutes} minutes`,
  }
}
