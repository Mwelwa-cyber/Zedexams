/**
 * ExamCountdownCard — since the Z-Study Home (2026-12) a small coral chip
 * in the greeting card: "2026 PSLE in 55 days · Next paper: Tue 27 Oct ·
 * English Language". Tapping it opens /timetable. It was a full coral card
 * above Continue; the mockup made it a chip because on a phone the card
 * pushed everything else below the fold.
 *
 * It keeps what the card was for: it says WHICH paper is next and WHEN,
 * which is the part a learner plans around, not only a count of days.
 *
 * Two things it is careful about:
 *   - The named paper is the next paper session that has NOT started,
 *     not `sessions[0]` — mid-season, the first session of the week is
 *     in the past, and naming it would tell a learner to revise for an
 *     exam they already sat.
 *   - A choose-ONE session (Friday) carries several papers; it says how
 *     many rather than picking one, because the learner sits one of
 *     them and we do not know which.
 *
 * The next paper comes from getExamCountdownState over the same session list
 * /timetable reads, so the two can never disagree about it. The number here is
 * CALENDAR days (daysUntilPaper): the day before a paper says "tomorrow".
 * Renders nothing when no timetable is published or the season is over
 * — an absent timetable is never drawn as "0 days".
 *
 * Once the season is over and the next timetable is not out, a grade with a
 * known exam date shows an ESTIMATE instead (Z-Study mockup, 2026-12):
 * "Grade 7 exams in about 310 days · estimate, 26 Oct 2027" — the same day
 * next year, always worded as an estimate (estimateNextExam).
 */
import { useNavigate } from 'react-router-dom'
import useCountdown from '../hooks/useCountdown'
import { listSessions } from '../../../utils/examTimetableLogic'
import { getExamCountdownState, daysUntilPaper, estimateNextExam } from '../lib/learnerHomeCore'
import { examStartForGrade } from '../../../config/examDates'
import { capture } from '../../../utils/analytics'

const DAY_FMT = { weekday: 'short', day: 'numeric', month: 'short' }

/** Papers → the mockup's paper name ("English Language", "3 papers"). */
export function paperName(papers) {
  const list = papers || []
  if (list.length === 0) return null
  if (list.length > 1) return `${list.length} papers`
  return list[0]?.name || null
}

/** "First paper: Mon 27 Oct · English Language" for a session. */
export function nextPaperLine(session) {
  if (!session) return null
  const when = Number.isFinite(session.startsAt)
    ? new Date(session.startsAt).toLocaleDateString('en-GB', DAY_FMT)
    : null
  return [when ? `Next paper: ${when}` : null, paperName(session.papers)]
    .filter(Boolean).join(' · ') || null
}

export default function ExamCountdownCard({ timetables, grade = null }) {
  const navigate = useNavigate()
  const active = timetables?.active || null

  const sessions = active
    ? listSessions(active)
        .filter((s) => (s.papers || []).length > 0)
        .map((s) => ({ startsAt: Date.parse(s.start), endsAt: Date.parse(s.end), papers: s.papers }))
    : []
  const now = useCountdown(sessions.length > 0)
  const state = getExamCountdownState(sessions, now)

  if (state.phase !== 'upcoming' && state.phase !== 'in_progress') {
    const gradeNo = String(grade ?? '').match(/\d+/)?.[0] || null
    const estimate = gradeNo ? estimateNextExam(examStartForGrade(gradeNo), now) : null
    if (!estimate) return null
    const when = estimate.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    const dayWord = estimate.days === 1 ? 'day' : 'days'
    return (
      <button
        type="button"
        className="zs-exam-chip lhx-press"
        onClick={() => { capture('timetable_opened', { from: 'home_countdown_estimate' }); navigate('/timetable') }}
        aria-label={`Grade ${gradeNo} exams in about ${estimate.days} ${dayWord}, an estimate: ${when}. The new timetable is not out yet. Open the exam timetable.`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
        <span className="zs-exam-lead">Grade {gradeNo} exams in about {estimate.days} {dayWord}</span>
        <span className="zs-exam-sub">· estimate, {when}</span>
      </button>
    )
  }

  const days = state.phase === 'upcoming' ? daysUntilPaper(state.session.startsAt, now) : 0
  const title = active?.shortName || active?.examName || 'Exams'
  const sub = nextPaperLine(sessions.find((s) => s.startsAt > now) || null)
  const label = days > 1 ? `${days} days to go` : days === 1 ? 'next paper tomorrow' : 'exams are on today'
  const lead = days > 1 ? `${title} in ${days} days` : `${title}: ${label}`

  return (
    <button
      type="button"
      className="zs-exam-chip lhx-press"
      onClick={() => { capture('timetable_opened', { from: 'home_countdown' }); navigate('/timetable') }}
      aria-label={`${title} — ${label}. Open the exam timetable.`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />
      </svg>
      <span className="zs-exam-lead">{lead}</span>
      {/* The next paper, by date and name: the part a learner plans around.
          Hidden on a phone, where the chip has room for the count only; the
          timetable it opens names every paper. */}
      {sub && <span className="zs-exam-sub">· {sub}</span>}
    </button>
  )
}
