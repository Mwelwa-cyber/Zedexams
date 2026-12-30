/**
 * ZStudyGreeting — the Z-Study Home's first card (mockup "Main" / "Phone",
 * 2026-12): the greeting, a line about today's plan, the Grade · Term chip,
 * the exam countdown chip, and three numbers — today's plan, the study
 * streak and the days studied this week.
 *
 * The three numbers are the learner's own. Today's goal is Today's plan's
 * count (rows tick from recorded study, see zStudyHomeCore), the streak is
 * the learnerStats streak as it stands today, and "this week" counts the
 * different days of this Monday-to-Sunday week with any study in them. Until
 * they are known they are a grey bar, and a dash when they could not be read:
 * a learner on a slow phone is never shown 0 days for work they have done.
 *
 * Blop, the green friend, stands beside the greeting and gives a small wave
 * (shared/characters/BlopFriend.jsx: decorative, and it loads after Home) until it
 * has offered to show the learner around, or while it is switched off. Otherwise
 * it waits in the corner (features/blopWelcome).
 *
 * It is a slim strip on a phone, because the next thing to do comes first on
 * Home. Each number answers a tap: Today's goal opens the whole plan further
 * down the page, the streak and this week open My progress.
 *
 * The Grade · Term chip is a BUTTON: it states where the school year has
 * actually got to (the calendar's answer, holiday included) and opens the
 * School Calendar. A term printed with nowhere to check it is exactly how
 * "Term 1" sat on Home through an August holiday without anyone being able
 * to see why.
 */
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import { gradeTermChip } from '../../../utils/learnerCalendar'
import { greetingNameOf } from '../lib/learnerHomeCore'
import { greetingFor } from '../lib/zStudyHomeCore'
import ExamCountdownCard from '../components/ExamCountdownCard'
import BlopFriend from '../../../shared/characters/BlopFriend'
import { useBlopGreets } from '../../blopWelcome'

function planLine(plan) {
  if (!plan) return null
  const { done, total } = plan
  if (total > 0 && done >= total) return 'You finished today’s plan. Well done!'
  if (done === 0) return 'Here is your plan for today.'
  const left = total - done
  return `${left} more to finish today’s plan.`
}

const Icon = ({ children }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
)

/** One of the three numbers: the value, a grey bar while loading, or a dash. */
function Stat({ known, loading, children }) {
  if (known) return children
  return loading
    ? <span className="lhx-skel" role="img" aria-label="Loading" style={{ display: 'inline-block', width: 44, height: 15 }} />
    : <span role="img" aria-label="Not available">–</span>
}

/**
 * @param {{done: number, total: number}|null} props.plan  null until known,
 *   as are `streak` and `weekDays`
 * @param {boolean} props.loading  the numbers are still on their way
 * @param {() => void} props.onOpenPlan  shows the whole of Today's plan
 */
export default function ZStudyGreeting({
  activeTerm, calendar = null, timetables, plan = null, streak = null, weekDays = null, loading = false,
  onOpenPlan,
}) {
  const { userProfile } = useAuth()
  const navigate = useNavigate()
  const blopGreets = useBlopGreets()
  const firstName = greetingNameOf(userProfile)
  const gradeChip = gradeTermChip(userProfile?.grade, calendar, activeTerm)
  const streakDays = Math.max(0, Number(streak) || 0)
  const planDone = plan?.done ?? 0
  const planTotal = plan?.total ?? 0
  const line = loading && !plan ? 'Getting your plan ready.' : planLine(plan)
  const streakText = `${streakDays} ${streakDays === 1 ? 'day' : 'days'}`
  const toProgress = (from) => () => capture('progress_opened', { from })
  const planPct = planTotal > 0 ? Math.round((planDone / planTotal) * 100) : 0

  return (
    <section className="zs-card zs-greet" aria-labelledby="zs-greet-title">
      <div className="zs-greet-main">
        <h1 id="zs-greet-title" className="zs-greet-title">
          {greetingFor(new Date())}{firstName ? `, ${firstName}` : ''}
        </h1>
        {line && <p className="zs-greet-line">{line}</p>}
        <div className="zs-greet-chips">
          {gradeChip && (
            <button
              type="button"
              className="lhx-term-chip"
              onClick={() => { capture('school_calendar_opened', { from: 'home_chip' }); navigate('/school-calendar') }}
              aria-label={`${gradeChip.replace(/🎓\s*/, '')} — open the school calendar`}
            >
              <span className="lhx-term-chip-text">{gradeChip}</span>
              <span className="lhx-term-chip-caret" aria-hidden="true">›</span>
            </button>
          )}
          <ExamCountdownCard timetables={timetables} grade={userProfile?.grade} />
        </div>
        {blopGreets && <BlopFriend className="zs-greet-friend" />}
      </div>

      <dl className="zs-stats">
        <div className="zs-stat">
          <span className="zs-stat-ic is-blue" aria-hidden="true">
            <Icon><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></Icon>
          </span>
          <div className="zs-stat-body">
            <dt>Today’s goal</dt>
            <dd>
              <Stat known={plan != null} loading={loading}>
                <span className="zs-stat-long">{planDone} of {planTotal} done</span>
                <span className="zs-stat-short">{planDone}/{planTotal}</span>
              </Stat>
              <button type="button" className="zs-stat-go" onClick={onOpenPlan} aria-label="Open today’s plan"><Chevron /></button>
            </dd>
            {plan != null && (
              <span
                className="zs-stat-bar"
                role="progressbar"
                aria-valuenow={planPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Today’s plan: ${planDone} of ${planTotal} done`}
              >
                <i style={{ width: `${planPct}%` }} />
              </span>
            )}
          </div>
        </div>
        <div className="zs-stat">
          <span className="zs-stat-ic is-coral" aria-hidden="true">
            <Icon><path d="M12 21c-3.9 0-7-2.8-7-6.6 0-2.9 1.8-4.8 3.4-6.4.4 1.7 1.3 2.8 2.6 3.3C11 7.9 12.5 5 15.3 3c-.4 3.1 1 5 2.3 6.7 1 1.3 1.4 2.6 1.4 4.3C19 18 16 21 12 21z" /></Icon>
          </span>
          <div className="zs-stat-body">
            <dt>Study streak</dt>
            <dd className="is-coral">
              <Stat known={streak != null} loading={loading}>{streakText}</Stat>
              <Link to="/progress" className="zs-stat-go" onClick={toProgress('home_streak')} aria-label="Study streak: open My progress"><Chevron /></Link>
            </dd>
          </div>
        </div>
        <div className="zs-stat">
          <span className="zs-stat-ic is-green" aria-hidden="true">
            <Icon><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M8.5 15l2.2 2.2L15.5 13" /></Icon>
          </span>
          <div className="zs-stat-body">
            <dt>This week</dt>
            <dd>
              <Stat known={weekDays != null} loading={loading}>
                <span className="zs-stat-long">{weekDays} of 7 days</span>
                <span className="zs-stat-short">{weekDays}/7 days</span>
              </Stat>
              <Link to="/progress" className="zs-stat-go" onClick={toProgress('home_week')} aria-label="This week: open My progress"><Chevron /></Link>
            </dd>
          </div>
        </div>
      </dl>
    </section>
  )
}
