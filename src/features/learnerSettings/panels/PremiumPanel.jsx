// Premium — the Go Premium screen, to the prototype's view-plans upper half:
// the Weekly/Monthly cycle toggle, the gradient price card with what Premium
// gives (LEARNER_BENEFITS, the one list every learner screen reads), and the K7 day / K120 term pass tiles. Every price is read from the
// checkout catalogue (subscriptionConfig PLANS) so this screen can never
// disagree with what Lenco charges; tapping any plan opens the existing
// UpgradeModal checkout pre-selected — the payment flow itself is not
// duplicated here.
//
// The prototype's "No ads" row is deliberately absent: ZedExams shows no ads on
// ANY plan, so listing it implies the free plan has them (owner ruling).

import { useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscription } from '../../../hooks/useSubscription'
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { LEARNER_BENEFITS } from '../../../engines/payment-engine/learnerBenefits'
import { UpgradeModal } from '../../subscription'
import { Panel, Section, Note } from '../components/ui'

// The two billing cycles the big card switches between. Prices come off the
// checkout catalogue at render time — never hard-coded here.
const CYCLES = [
  { id: 'weekly', label: 'Weekly', per: 'per week' },
  { id: 'monthly', label: 'Monthly', per: 'per month' },
]

// Everything on the ladder this screen can sell, so the checkout the taps
// open offers the same rungs the tiles do.
const LADDER_PLAN_IDS = ['day_pass', 'weekly', 'monthly', 'term_pass']

export default function PremiumPanel({ section }) {
  const { userProfile } = useAuth()
  const { tierLabel, isPremium } = useSubscription()

  const [cycle, setCycle] = useState('monthly')
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [upgradePlanId, setUpgradePlanId] = useState(null)

  const activeCycle = CYCLES.find((c) => c.id === cycle) || CYCLES[1]
  const cyclePlan = PLANS[activeCycle.id]

  const openUpgrade = (planId) => {
    setUpgradePlanId(planId || null)
    setShowUpgrade(true)
  }

  // No profile yet means there is nothing to sell against; show a quiet
  // placeholder rather than a blank panel. Everyone else sees the plans — on
  // the web a parent pays with their own number, and in the Android build
  // Google Play's sheet owns the price.
  if (!userProfile) {
    return (
      <Panel section={section}>
        <Section title="Plans" hint="Your plans will appear once your account has loaded." />
      </Panel>
    )
  }

  return (
    <Panel section={section}>
      <Section
        title="Go Premium"
        hint={isPremium
          ? `You're on ${tierLabel}.`
          : "You're on the Free plan — pick how you'd like to unlock everything."}
      >
        {/* Weekly / Monthly cycle toggle */}
        <div className="lset-go-cycle" role="group" aria-label="Billing cycle">
          {CYCLES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={cycle === c.id ? 'is-on' : ''}
              aria-pressed={cycle === c.id}
              onClick={() => setCycle(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* The price card. The "Best value" badge appears only on Monthly —
            it would be a false claim pinned to the Weekly price. */}
        <div className="lset-go-card">
          {cycle === 'monthly' && <span className="lset-go-badge">Best value</span>}
          <div className="lset-go-name">ZedExams Premium</div>
          <div className="lset-go-price">K{cyclePlan.priceZMW}</div>
          <div className="lset-go-per">{activeCycle.per}</div>
          <ul className="lset-go-feats">
            {LEARNER_BENEFITS.map((f) => (
              <li key={f} className="lset-go-feat"><span aria-hidden="true">✓</span> {f}</li>
            ))}
          </ul>
          <button
            type="button"
            className="lset-go-cta"
            onClick={() => openUpgrade(activeCycle.id)}
          >
            Get Premium — K{cyclePlan.priceZMW} {activeCycle.per}
          </button>
        </div>

        {/* The two passes beside the subscription: one day, whole term. */}
        <div className="lset-go-passes">
          <button type="button" className="lset-go-pass" onClick={() => openUpgrade('day_pass')}>
            <b>K{PLANS.day_pass.priceZMW}</b>
            <small>Day pass</small>
          </button>
          <button type="button" className="lset-go-pass" onClick={() => openUpgrade('term_pass')}>
            <b>K{PLANS.term_pass.priceZMW}</b>
            <small>Whole term</small>
          </button>
        </div>

        {isPremium && (
          <Note tone="accent">You're on <strong>{tierLabel}</strong>. Manage renewal and receipts under My Account.</Note>
        )}
      </Section>

      {showUpgrade && (
        <UpgradeModal
          portal="learner"
          planIds={LADDER_PLAN_IDS}
          defaultPlanId={upgradePlanId || userProfile?.subscriptionPlan}
          onClose={() => { setShowUpgrade(false); setUpgradePlanId(null) }}
        />
      )}
    </Panel>
  )
}
