/**
 * HolidayRevisionCard — shown on Home only between terms.
 *
 * The plan is built by `buildHolidayRevision` (learnerHomeCore) from data the
 * dashboard has already loaded: up to three things — a weak quiz topic, then
 * from the term that just closed a note left unfinished or never opened — with
 * how long until school opens. In term time, and for a learner who has not
 * studied anything yet, the plan is null and this renders nothing.
 *
 * Each row is its subject's small picture, the topic, and how far the learner
 * is: a bar with kind, true words for a quiz topic, plain words for a note. The
 * card stays about as tall as the plain list it replaced (the owner's wish), so
 * the countdown and the closed term's count share the one line at the top.
 */
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { whenPhrase } from '../../../utils/learnerCalendar'
import { capture } from '../../../utils/analytics'
import { quizScoreSaid } from '../lib/learnerHomeCore'
import { subjectPictureUrl } from '../lib/subjectPictures'

const LEAD = { weak: 'Practise', finish: 'Finish', read: 'Read' }

function HowFar({ item }) {
  if (item.kind !== 'weak') {
    return <span className="lhx-holiday-far">{item.kind === 'finish' ? 'Started, not finished' : 'Not opened yet'}</span>
  }
  return (
    <span className="lhx-holiday-far">
      <span className="lhx-track" aria-hidden="true">
        <span className="lhx-fill" style={{ display: 'block', width: `${item.percent}%` }} />
      </span>
      <span>{quizScoreSaid(item.percent)}</span>
    </span>
  )
}

export default function HolidayRevisionCard({ plan }) {
  const navigate = useNavigate()
  if (!plan) return null

  const opens = plan.nextTerm != null && plan.daysUntilOpen != null
    ? `Term ${plan.nextTerm} opens ${whenPhrase(plan.daysUntilOpen)}`
    : null
  const progress = plan.total > 0
    ? `${plan.done} of ${plan.total} Term ${plan.term} topics done`
    : null
  const open = (item) => {
    capture('holiday_revision_opened', { kind: item.kind })
    navigate(item.to)
  }

  return (
    <section className="lhx-section" aria-labelledby="lhx-holiday-title" data-testid="holiday-revision">
      <div className="lhx-section-head">
        <h2 id="lhx-holiday-title" className="lhx-section-title">Holiday revision</h2>
      </div>
      <div className="lhx-card lhx-holiday">
        <p className="lhx-holiday-lead">
          {[opens, progress].filter(Boolean).join(' · ') || `Go back over Term ${plan.term}.`}
        </p>
        {plan.allDone ? (
          <>
            <p className="lhx-holiday-done">
              You have finished every Term {plan.term} topic. Try a past paper to keep it fresh.
            </p>
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block"
              onClick={() => open({ kind: 'papers', to: '/papers' })}
            >
              Open past papers
            </button>
          </>
        ) : (
          <ul className="lhx-holiday-list">
            {plan.items.map((item) => {
              const picture = subjectPictureUrl(item.subjectId)
              return (
                <li key={`${item.kind}:${item.to}:${item.title}`}>
                  <button type="button" className="lhx-holiday-row lhx-press" onClick={() => open(item)}>
                    {picture && <img className="lhx-holiday-pic" src={picture} alt="" width="40" height="40" loading="lazy" decoding="async" />}
                    <span className="lhx-holiday-main">
                      <span className="lhx-holiday-name">{item.title}</span>{' '}
                      <span className="lhx-holiday-sub">{[LEAD[item.kind], item.subjectLabel].filter(Boolean).join(' · ')}</span>{' '}
                      <HowFar item={item} />
                    </span>
                    <ChevronRight size={18} className="lhx-chevron" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
