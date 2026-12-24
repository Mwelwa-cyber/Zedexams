// src/features/notes/components/NoteContinueLock.jsx
//
// The NOTES_CONTINUE gate, rendered INLINE where a note's free preview ends.
//
// Not a sheet and never mid-read: the learner gets here by finishing the last
// free section, so it is a boundary (entitlements rule 1). What they have
// already read stays on screen above it. Tapping a plan opens the same
// checkout every other gate opens (useUnlockFlow), so there is one paywall,
// not a notes-shaped second one.
//
// Price follows the route: the web shows the Weekly/Monthly figures; inside
// the Android build Google Play's sheet owns the price, so the cards name the
// plan and print no Kwacha amount.

import { useEffect } from 'react'
import { useUnlockFlow } from '../../../services/entitlements'
import { availablePlans, formatKwacha } from '../../../config/plans'
import { isNativePlatform } from '../../../utils/runtime'
import { capture } from '../../../utils/analytics'

export default function NoteContinueLock({ noteId, lockedSections = 0, onBack = null, backLabel = 'Back to Notes' }) {
  const { requestUnlock, showsPrice } = useUnlockFlow()
  const native = isNativePlatform()
  const plans = showsPrice ? availablePlans(new Date(), { native }) : []

  useEffect(() => {
    capture('note_continue_lock_shown', { note_id: noteId, locked_sections: lockedSections })
  }, [noteId, lockedSections])

  function handleUnlock(plan) {
    capture('note_continue_lock_tapped', { note_id: noteId, plan: plan?.id || null })
    requestUnlock('NOTES_CONTINUE', {
      screen: 'note-reader',
      noteId,
      ...(plan ? { planId: plan.checkoutPlanId } : {}),
    })
  }

  const priceLine = plans.length > 0 && !native
    ? `To read the rest of this note you need to pay ${plans
      .map((p) => `${formatKwacha(p.price)} for ${p.period === '/week' ? 'a week' : p.period === '/month' ? 'a month' : p.period}`)
      .join(' or ')}.`
    : 'To read the rest of this note, choose a plan.'

  return (
    <section className="lhx-note-lock" aria-label="Unlock the rest of this note">
      <div className="lhx-note-lock-head">
        <span className="lhx-note-lock-ico" aria-hidden="true">🔒</span>
        <span>
          <span className="lhx-note-lock-title">
            {lockedSections} more {lockedSections === 1 ? 'section' : 'sections'} in this note
          </span>
          <span className="lhx-note-lock-sub">You have read the free part.</span>
        </span>
      </div>
      <p className="lhx-note-lock-price">{priceLine}</p>
      {plans.length > 0 ? (
        <div className="lhx-note-lock-plans">
          {plans.map((plan) => (
            <button key={plan.id} type="button" className="lhx-note-lock-plan" onClick={() => handleUnlock(plan)}>
              <span className="lhx-note-lock-plan-label">{plan.label}</span>
              {!native && <span className="lhx-note-lock-plan-price">{formatKwacha(plan.price)}</span>}
              <span className="lhx-note-lock-plan-period">{native ? plan.blurb || plan.period : plan.period}</span>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => handleUnlock(null)}>
          See plans
        </button>
      )}
      {/* A way on for a learner who isn't paying today. */}
      {onBack && (
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block lhx-note-lock-back" onClick={onBack}>{backLabel}</button>
      )}
    </section>
  )
}
