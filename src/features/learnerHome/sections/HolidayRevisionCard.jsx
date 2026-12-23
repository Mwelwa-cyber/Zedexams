/**
 * HolidayRevisionCard — shown on Home only between terms.
 *
 * The plan is built by `buildHolidayRevision` (learnerHomeCore) from data the
 * dashboard has already loaded: up to three things — a weak quiz topic, then
 * from the term that just closed a note left unfinished or never opened — with
 * how long until school opens. A weak topic can be from any term, so each row
 * says its own and the heading names none. In term time, and for a learner who
 * has not studied anything yet, the plan is null and this renders nothing.
 */
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { whenPhrase } from '../../../utils/learnerCalendar'
import { capture } from '../../../utils/analytics'

const LEAD = { weak: 'Practise', finish: 'Finish', read: 'Read' }

function itemSub(item) {
  const parts = [item.subjectLabel, item.term ? `Term ${item.term}` : null]
  if (item.kind === 'weak') parts.push(`${item.percent}% in quizzes`)
  if (item.kind === 'finish') parts.push('started, not finished')
  if (item.kind === 'read') parts.push('not opened yet')
  return parts.filter(Boolean).join(' · ')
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
            {plan.items.map((item) => (
              <li key={`${item.kind}:${item.to}:${item.title}`}>
                <button type="button" className="lhx-holiday-row lhx-press" onClick={() => open(item)}>
                  <span className="lhx-holiday-main">
                    <span className="lhx-holiday-name">{LEAD[item.kind]}: {item.title}</span>
                    <span className="lhx-holiday-sub">{itemSub(item)}</span>
                  </span>
                  <ChevronRight size={18} className="lhx-chevron" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
