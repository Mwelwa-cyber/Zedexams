/**
 * AdultUnlockSheet — the adult variant of the contextual unlock sheet.
 *
 * The gate's own words at the top (so the offer names what the user was
 * actually reaching for), the four-rung plan ladder, and one button into the
 * existing Lenco checkout. A generic "Upgrade to Premium" sheet can only argue
 * generically; this one can say "Save 2025 ECZ · English Paper 1 to your
 * phone", which is the entire reason a contextual sheet beats an interstitial.
 *
 * The ladder comes from `config/plans` — data, not JSX — and the saving line
 * is computed by `savingLabel` rather than typed, so the printed figure cannot
 * contradict the printed prices beside it.
 *
 * Reached only from `useUnlockFlow`. Which sheet a learner gets is decided
 * there, once; this component never decides it. What it does read from the
 * profile is the WORDING for an under-18 learner on the web, who sees the same
 * ladder but pays with a parent's mobile-money number — the checkout it hands
 * off to asks for that number, and this sheet says so before they get there.
 * Whether that purchase is allowed is the server's call, not this file's.
 */

import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../../../shared/components/Icon'
import { X } from '../../../shared/components/icons'
import {
  DEFAULT_HIGHLIGHT_PLAN_ID,
  availablePlans,
  formatKwacha,
  getPlan,
  savingLabel,
} from '../../../config/plans'
import { LEARNER_TRIAL_DAYS, activateLearnerTrial, formatTrialTime, isGuardianPayer, isLearnerTrialOffered, resolveGateCopy } from '../../../services/entitlements'
import { LEARNER_BENEFITS } from '../../../engines/payment-engine/learnerBenefits'
import { useAuth } from '../../../contexts/AuthContext'
import { isNativePlatform } from '../../../utils/runtime'
import { capture } from '../../../utils/analytics'
import LearnerTrialConfirm from '../../../shared/components/LearnerTrialConfirm'
import '../learnerPopupTheme.css'

const UpgradeModal = lazy(() => import('./UpgradeModal'))

export default function AdultUnlockSheet({ gate, context = {}, onClose, onCheckoutChange }) {
  const copy = resolveGateCopy(gate, context)
  const { userProfile } = useAuth()
  const guardianPays = isGuardianPayer(userProfile)
  // On Android the purchase must go through Google Play Billing, which owns
  // the price display. Showing our own Kwacha figures there would put two
  // prices on one screen and breach Play's payments policy.
  const native = isNativePlatform()
  const plans = availablePlans(new Date(), { native })
  // A caller that already knows the plan (the inline cards on a paper's results
  // screen) passes its checkout id and lands straight in the checkout.
  const requested = context?.planId
    ? plans.find((p) => p.checkoutPlanId === context.planId || p.id === context.planId)
    : null
  const [selectedId, setSelectedId] = useState(
    requested?.id
      || (plans.some((p) => p.id === DEFAULT_HIGHLIGHT_PLAN_ID) ? DEFAULT_HIGHLIGHT_PLAN_ID : plans[0]?.id),
  )
  const [checkingOut, setCheckingOut] = useState(Boolean(requested))
  // The checkout is its own dialog, outside this sheet's panel, so the sheet
  // has to let go of Escape and Tab while it is up.
  useEffect(() => { onCheckoutChange?.(checkingOut) }, [checkingOut, onCheckoutChange])
  // The opt-in learner free trial, offered beside the plans to a learner who
  // has never had a trial or a plan. Its own confirm step; nothing starts
  // until "Start my free trial" is pressed there.
  const trialOffered = isLearnerTrialOffered(userProfile)
  const [trialStep, setTrialStep] = useState(null) // null | 'confirm' | {endsAtMs}

  const selected = getPlan(selectedId)

  function handlePay() {
    capture('plan_selected', { plan: selectedId, surface: 'contextual-sheet' })
    capture('payment_started', { plan: selectedId, provider: 'lenco' })
    setCheckingOut(true)
  }

  if (checkingOut && selected) {
    // Rendered through a portal, above the sheet's own overlay. This sheet's
    // panel carries `animate-scale-in`, whose `both` fill keeps a transform on
    // it, and a transformed ancestor becomes the containing block for
    // `position: fixed` — so the checkout, mounted inside it, was confined to
    // the sheet's (empty) box and showed as a thin clipped strip.
    return createPortal(
      <div className="relative z-[9999]">
        <Suspense fallback={null}>
          <UpgradeModal
            portal="learner"
            planIds={plans.map((p) => p.checkoutPlanId)}
            defaultPlanId={selected.checkoutPlanId}
            onClose={() => { setCheckingOut(false); onClose?.() }}
          />
        </Suspense>
      </div>,
      document.body,
    )
  }

  if (trialStep) {
    return (
      <div className="lhx-popup-proto relative rounded-t-2xl theme-card px-5 pb-5 pt-4 sm:rounded-2xl">
        <span className="mx-auto mb-3 block h-1 w-9 rounded-full theme-bg-subtle" aria-hidden="true" />
        {trialStep === 'confirm' ? (
          <LearnerTrialConfirm
            days={LEARNER_TRIAL_DAYS}
            gives={LEARNER_BENEFITS}
            onStart={() => { capture('learner_trial_start_clicked', { surface: 'unlock-sheet', gate }); return activateLearnerTrial() }}
            onStarted={(res) => { capture('learner_trial_activated', { surface: 'unlock-sheet', gate }); setTrialStep({ endsAtMs: res?.learnerTrialEndsAtMs }) }}
            onError={(err) => capture('learner_trial_activation_failed', { surface: 'unlock-sheet', code: err?.code })}
            onCancel={() => setTrialStep(null)}
          />
        ) : (
          <div role="status" className="flex flex-col gap-3">
            <h2 className="text-lg font-black theme-text">Your free trial is on</h2>
            <p className="text-sm font-semibold theme-text-muted">
              Everything is open{trialStep.endsAtMs ? ` until ${formatTrialTime(trialStep.endsAtMs)}` : ''}. Nothing will be charged.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="lhx-btn lhx-btn-primary lhx-btn-block"
            >
              Continue
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="lhx-popup-proto relative rounded-t-2xl theme-card px-5 pb-5 pt-4 sm:rounded-2xl">
      <span className="mx-auto mb-3 block h-1 w-9 rounded-full theme-bg-subtle" aria-hidden="true" />
      {/* A real ✕, same visual weight as the CTA, present from the first frame. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        style={{ position: 'absolute' }}
        className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full theme-bg-subtle theme-text-muted shadow-none"
      >
        <Icon as={X} size="sm" />
      </button>

      <span className="mb-3 grid h-10 w-10 place-items-center rounded-2xl border border-indigo-200 bg-indigo-50 text-xl dark:border-indigo-400/30 dark:bg-indigo-500/15" aria-hidden="true">
        {copy?.icon || '🔒'}
      </span>

      <h2 className="pr-8 text-lg font-black leading-tight theme-text">{copy?.title}</h2>
      {copy?.body && (
        <p className="mt-1 text-sm leading-relaxed theme-text-muted">{copy.body}</p>
      )}

      {guardianPays && !native && (
        <p className="mt-2 rounded-xl bg-indigo-50 px-3 py-2 text-[13px] font-semibold leading-snug text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100">
          A parent pays for this with their MTN, Airtel or Zamtel number. You will
          enter it on the next screen, so ask them first.
        </p>
      )}

      {!native && (
        <div className={`mt-4 grid gap-2 ${plans.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {plans.map((plan) => {
            const active = plan.id === selectedId
            const saving = savingLabel(plan)
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedId(plan.id)}
                aria-pressed={active}
                className={`relative rounded-xl border-2 border-solid px-2 py-3 text-center shadow-none ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15'
                    : 'theme-border theme-card'
                }`}
              >
                {plan.badge && (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-black text-white">
                    {plan.badge}
                  </span>
                )}
                <span className="block text-[13px] font-black theme-text">
                  {plan.label}
                </span>
                <span className="block font-display text-lg font-black theme-text">
                  {formatKwacha(plan.price)}
                </span>
                <span className="block text-[12px] theme-text-muted">{plan.period}</span>
                {saving && (
                  <span className="mt-0.5 block text-[12px] font-black text-emerald-700 dark:text-emerald-300">
                    {saving}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {trialOffered && (
        <button
          type="button"
          onClick={() => { setTrialStep('confirm'); capture('learner_trial_offer_opened', { surface: 'unlock-sheet', gate }) }}
          className="lhx-btn lhx-btn-primary lhx-btn-block mt-4"
        >
          Start free trial
        </button>
      )}

      <button
        type="button"
        onClick={handlePay}
        className={`lhx-btn lhx-btn-block ${trialOffered ? 'lhx-btn-second mt-3' : 'lhx-btn-primary mt-4'}`}
      >
        {native ? 'See plans' : guardianPays ? 'Pay with a parent’s number' : 'Pay with mobile money'}
      </button>

      <button
        type="button"
        onClick={onClose}
        className="lhx-btn lhx-btn-quiet lhx-btn-sm lhx-btn-block mt-1"
      >
        Not now
      </button>

      {!native && (
        <p className="mt-1 text-center text-[12px] theme-text-muted">
          Secure payment via Lenco · Cancel anytime
        </p>
      )}
    </div>
  )
}
