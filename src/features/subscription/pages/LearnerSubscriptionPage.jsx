/**
 * My subscription (/my-subscription) as a LEARNER sees it: inside the learner
 * shell, on the Z-Study look (2026-12-20, the owner's pick from the "old look"
 * mockup). It used to be the standalone cream page with no learner menus.
 *
 * Same facts and the same buttons as MySubscriptionPage — the plan from
 * useSubscriptionReminder, Upgrade / Renew opening the same UpgradeModal, and
 * the Google Play management link on the Android build — only the look and
 * the frame change. Teachers, parents and admins are routed exactly as before
 * (MySubscriptionRoute); App.jsx sends only a learner here.
 *
 * No price is drawn on this page.
 */
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../learnerSubscription.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscriptionReminder } from '../../../hooks/useSubscriptionReminder'
import { upgradePortal, SUB_STATUS } from '../../../engines/payment-engine/subscriptionStatus'
import { isNativePlatform } from '../../../utils/runtime'
import UpgradeModal from '../components/UpgradeModal'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import Icon from '../../../shared/components/Icon'
import { Check, Lock } from '../../../shared/components/icons'
import { useGoBack } from '../../../shared/hooks/useGoBack'

function formatDate(value) {
  if (!value) return null
  const d = typeof value?.toDate === 'function' ? value.toDate() : new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** The line under the plan name: when it ends, or what the learner can do. */
export function planWhenLine({ hasAccess, status, expiryLabel, daysLeft }) {
  if (hasAccess && expiryLabel) {
    const left = daysLeft != null ? ` · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : ''
    return `Ends ${expiryLabel}${left}`
  }
  if (hasAccess) return 'No end date'
  if (status === SUB_STATUS.EXPIRED) return 'Your plan has ended. Renew to open everything again.'
  return 'Free lessons and papers only'
}

export default function LearnerSubscriptionPage() {
  const { userProfile } = useAuth()
  const goBack = useGoBack('/dashboard')
  const { status, audience, isPro, isTrial, planLabel, benefits, expiry, daysLeft } = useSubscriptionReminder()
  const routeState = useLocation().state
  const [showUpgrade, setShowUpgrade] = useState(Boolean(routeState?.planId))

  const hasAccess = isPro || isTrial
  const expiryLabel = formatDate(expiry)
  const portal = upgradePortal(audience)
  const chosenPlanId = portal.planIds?.includes(routeState?.planId) ? routeState.planId : null
  const paymentStatus = hasAccess ? 'Active' : status === SUB_STATUS.EXPIRED ? 'Ended' : 'No payment yet'
  const showUpgradeButton = !hasAccess || status === SUB_STATUS.TRIAL
  const ctaLabel = status === SUB_STATUS.EXPIRED ? 'Renew ZedExams Pro' : 'Get ZedExams Pro'

  return (
    <>
      <SeoHelmet title="My subscription" path="/my-subscription" noIndex />

      <div className="lhx-back-row">
        <LearnerBackButton label="Back" onClick={goBack} />
      </div>

      <div className="zs-sub">
        <h1 className="zs-sub-h1">My subscription</h1>
        <p className="zs-sub-lead">Your ZedExams Pro plan for learning.</p>

        <section className="zs-sub-plan" aria-label="Current plan">
          <p className="zs-sub-kicker">Current plan</p>
          <p className="zs-sub-name">{planLabel || 'Free'}</p>
          <p className="zs-sub-when">{planWhenLine({ hasAccess, status, expiryLabel, daysLeft })}</p>
        </section>

        <dl className="zs-sub-facts">
          <div className="zs-sub-fact"><dt>Payment status</dt><dd>{paymentStatus}</dd></div>
          <div className="zs-sub-fact"><dt>Access</dt><dd>{hasAccess ? 'Everything for your grade' : 'Free content only'}</dd></div>
        </dl>

        <section className="lhx-card" aria-labelledby="zs-sub-list-h">
          <h2 id="zs-sub-list-h" className="zs-sub-list-h">
            {hasAccess ? 'What your plan includes' : 'What ZedExams Pro unlocks'}
          </h2>
          <ul className="zs-sub-list">
            {benefits.map((b) => (
              <li key={b} className={`zs-sub-li${hasAccess ? '' : ' is-locked'}`}>
                <span className="zs-sub-tick" aria-hidden="true">
                  <Icon as={hasAccess ? Check : Lock} size="xs" strokeWidth={2.6} />
                </span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="zs-sub-actions">
          {showUpgradeButton && (
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => setShowUpgrade(true)}>
              {ctaLabel}
            </button>
          )}
          {isNativePlatform() && userProfile?.subscriptionProvider === 'google_play' && (
            <button
              type="button"
              className="lhx-btn lhx-btn-white lhx-btn-block"
              onClick={() =>
                import('../../../utils/playBilling').then((m) =>
                  m.openPlaySubscriptionManagement(userProfile?.googlePlayProductId))}
            >
              Manage Google Play subscription
            </button>
          )}
        </div>
      </div>

      {showUpgrade && (
        <UpgradeModal
          portal={portal.portal}
          planIds={portal.planIds}
          defaultPlanId={chosenPlanId
            || (userProfile?.subscriptionPlan && userProfile.subscriptionPlan !== 'free'
              ? userProfile.subscriptionPlan
              : portal.defaultPlanId)}
          onClose={() => setShowUpgrade(false)}
        />
      )}
    </>
  )
}
