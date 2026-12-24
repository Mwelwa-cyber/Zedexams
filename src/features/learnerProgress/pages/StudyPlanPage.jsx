/**
 * StudyPlanPage — the prototype's Study Plan: the exam countdown, the
 * "focus on these first" cards built from the learner's own weak topics,
 * and today's short checklist.
 *
 * This is the screen that closes the loop the playbook cares about —
 * results → weak topics → practice. Every card is a real deep link into
 * the subject's practice surface; none of them is a placeholder.
 *
 * WHERE "PRACTISE" GOES. To Take a quiz, opened on that subject and topic
 * (`practiceDestination` in lib/progressCore), because that quiz saves its
 * score and the topic can leave this list. Questions with no topic go back to
 * the quiz they came from, unless that quiz needs premium and the learner has
 * none. Never the generic "Pick a subject" screen: a learner who pressed
 * "Practise Needlework" has already chosen.
 *
 * The checklist ticks from RECORDED ACTIVITY, not from a stored plan.
 * The prototype's is hard-coded with one item pre-ticked; a checklist
 * that ticks itself regardless of what the learner did would be worse
 * than none. The three rows are Home's Today's plan, so they tick from the
 * same reading (`data.studyToday`): the two screens cannot disagree about what
 * is done today.
 */
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../progress.css'
import {
  useLearnerDashboard, EmptyState, ErrorState, SectionSkeleton,
} from '../../learnerHome'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { capture } from '../../../utils/analytics'
import { termLabelShort } from '../../../utils/learnerCalendar'
import { listSessions } from '../../../utils/examTimetableLogic'
import { buildStudyPlan, focusReason, daysUntil, practiceDestination } from '../lib/progressCore'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'

const TOPIC_ICON = '🎯'

// "General" is the bucket for questions with no topic, not a topic: say what
// it is rather than print the bucket's name (the quiz's own topic, when the
// dashboard found one, has already replaced it in `displayTopic`).
const titleOf = (item) => (item.untagged && item.displayTopic === item.topic
  ? 'Mixed questions'
  : item.displayTopic)

export default function StudyPlanPage() {
  const navigate = useNavigate()
  const goUp = useGoUp('/progress')
  const { loading, error, data, learner, timetables, refresh } = useLearnerDashboard({ extras: true })

  const plan = useMemo(() => buildStudyPlan(data?.weakTopics), [data?.weakTopics])
  const unlocked = useMemo(() => hasPremiumAccess(learner), [learner])

  const finished = data?.studyToday || {}

  // Days to the next paper of the published timetable, if there is one.
  // Read through the same `listSessions` the countdown card uses, so the
  // two never disagree about which paper is next.
  const days = useMemo(() => {
    const active = timetables?.active
    if (!active) return null
    const next = listSessions(active)
      .filter((s) => (s.papers || []).length > 0)
      .map((s) => Date.parse(s.start))
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => a - b)
      .find((t) => t > Date.now())
    return next ? daysUntil(next) : null
  }, [timetables])

  const destinationFor = (item) => practiceDestination(item, { unlocked })
  const practise = (item) => {
    const dest = destinationFor(item)
    capture('study_plan_practise', {
      topic: item.topic, subject: item.subject, destination: dest.kind,
    })
    navigate(dest.path)
  }

  const reading = data?.learningResume || null
  const checklist = [
    {
      key: 'revise',
      label: reading?.title ? `Revise: ${reading.title}` : 'Read one note',
      done: Boolean(finished.note),
      go: () => navigate(reading?.id ? `${reading.kind === 'lesson' ? '/lessons' : '/notes'}/${reading.id}` : '/notes'),
    },
    {
      key: 'practise',
      label: plan[0] ? `Practise: ${titleOf(plan[0])}` : 'Practise a weak topic',
      done: Boolean(finished.quiz),
      go: () => (plan[0] ? practise(plan[0]) : navigate('/take-quiz')),
    },
    {
      key: 'paper',
      label: 'One past-paper section',
      done: Boolean(finished.paper),
      go: () => navigate('/papers'),
    },
  ]

  return (
    <div className="lhx-sp">
      <SeoHelmet title="Study Plan" path="/study-plan" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to My progress" onClick={goUp} />
        <div>
          <h1 className="lhx-back-title">Study Plan</h1>
          {data?.activeTerm?.term && <div className="lhx-back-sub">{termLabelShort(data.calendar, data.activeTerm.term)}</div>}
        </div>
      </div>

      {error ? (
        <div className="lhx-card"><ErrorState onRetry={refresh}>We couldn’t load your study plan.</ErrorState></div>
      ) : loading ? (
        <div className="lhx-card"><SectionSkeleton lines={5} height={56} /></div>
      ) : (
        <>
          {/* The countdown appears only when a timetable is published —
              a hero counting down to nothing is worse than no hero. */}
          {days != null && (
            <section className="lhx-sp-hero" aria-label="Exam countdown">
              <div className="lhx-sp-hero-label">GET EXAM READY</div>
              <div className="lhx-sp-hero-days">{days} {days === 1 ? 'day' : 'days'} to go</div>
              <div className="lhx-sp-hero-sub">Focus on your weak spots first — here’s your plan.</div>
            </section>
          )}

          <section className="lhx-section lhx-sp-focus" aria-labelledby="lhx-focus-title">
            <div className="lhx-section-head">
              <h2 id="lhx-focus-title" className="lhx-section-title">Focus on these first</h2>
            </div>
            {plan.length === 0 && data?.progress?.scoresFailed === true ? (
              <div className="lhx-card"><ErrorState onRetry={refresh}>We couldn’t load your scores.</ErrorState></div>
            ) : plan.length === 0 ? (
              <div className="lhx-card">
                <EmptyState icon="learn">
                  Nothing to focus on yet — finish a few quizzes and the topics worth practising will appear here.
                </EmptyState>
              </div>
            ) : (
              <ul className="lhx-sp-list">
                {plan.map((item) => {
                  const dest = destinationFor(item)
                  const title = titleOf(item)
                  return (
                    <li key={`${item.subject}|${item.topic}`} className="lhx-card lhx-sp-topic">
                      <span className="lhx-sp-ic" aria-hidden="true">{TOPIC_ICON}</span>
                      <span className="lhx-sp-txt">
                        <b>{title}</b>
                        <small>{focusReason(item)}</small>
                        {dest.hint && <small className="lhx-sp-quiz">{dest.hint}</small>}
                      </span>
                      <button
                        type="button"
                        className="lhx-sp-practise"
                        onClick={() => practise(item)}
                      >
                        {dest.action}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="lhx-section lhx-sp-today" aria-labelledby="lhx-today-title">
            <div className="lhx-section-head">
              <h2 id="lhx-today-title" className="lhx-section-title">Today’s plan</h2>
            </div>
            <ul className="lhx-sp-checks">
              {checklist.map((row) => (
                <li key={row.key}>
                  <button
                    type="button"
                    className={`lhx-sp-check${row.done ? ' is-done' : ''}`}
                    onClick={row.go}
                  >
                    <span className="lhx-sp-box" aria-hidden="true">{row.done ? '✓' : ''}</span>
                    <span className="lhx-sp-lbl">{row.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
