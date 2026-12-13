/**
 * StreakSaveNote — one line on Home, shown only on the day a missed day can
 * still be forgiven: the learner did nothing yesterday, has done nothing yet
 * today, and this week's forgiveness is unused. Finishing anything today
 * carries the streak on (computeLearningDay); the note says so BEFORE the
 * streak is lost rather than after.
 *
 * It is information, not a countdown: no timer, no warning colour, and it is
 * gone the moment today counts.
 */
export default function StreakSaveNote({ streak = 0, atRisk = false }) {
  if (!atRisk || !(Number(streak) > 0)) return null
  return (
    <p className="lhx-streak-save" role="note" data-testid="streak-save-note">
      <span aria-hidden="true">🔥</span>
      <span>
        You missed yesterday. Finish one thing today and your {streak}-day streak carries on.
      </span>
    </p>
  )
}
