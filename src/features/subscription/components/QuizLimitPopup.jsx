import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { paywall } from '../../../engines/payment-engine/paywall'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { isNativePlatform } from '../../../utils/runtime'
import { LEARNER_BENEFITS } from '../../../engines/payment-engine/learnerBenefits'
import { capture } from '../../../utils/analytics'
import Icon from '../../../shared/components/Icon'
import { ArrowRight, X } from '../../../shared/components/icons'
import { BenefitChecklist, PlanPricingCards, TrustRow } from './PremiumUpgradeUI'
import { useAuth } from '../../../contexts/AuthContext'
import { resolveAgeBand } from '../../../services/entitlements/planState'

const UpgradeModal = lazy(() => import('./UpgradeModal'))

// The reason this popup owns on the shared paywall bus. PublicQuizRunner fires
// paywall.show('quiz-preview-limit', …) when a free learner finishes their free
// past-paper questions; this popup renders instead of the teacher-styled
// PaywallHost (which no longer handles this reason).
const REASON = 'quiz-preview-limit'

// Full progress ring — the learner has completed 100% of the free quota, so we
// celebrate a full circle rather than a "you're blocked" bar.
function ProgressRing({ count, total }) {
  const r = 42
  const c = 2 * Math.PI * r
  return (
    <div className="relative mx-auto h-[76px] w-[76px]">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="#fff"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={0}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-base font-black text-white">{count}/{total}</span>
        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-white/80">Free</span>
      </div>
    </div>
  )
}

/**
 * Popup #2 — "Quiz Limit Reached". Congratulates the learner for finishing the
 * free past-paper quota first, then invites them to keep going on Premium.
 * Driven by the shared paywall bus (reason: 'quiz-preview-limit').
 */
export default function QuizLimitPopup() {
  const { userProfile } = useAuth()
  const navigate = useNavigate()
  const [state, setState] = useState(null)
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [upgradePlanId, setUpgradePlanId] = useState('monthly')

  useEffect(() => paywall.subscribe(setState), [])

  // Everyone with a profile can buy: on the web a parent pays with their own
  // number, and in the Android build Google Play's sheet owns the price. A
  // missing profile is not a learner, so it gets no plan cards.
  const canBuy = !!userProfile
  const open = !!state && state.reason === REASON
  const ctx = state?.ctx || {}
  const limit = ctx.limit || 30

  // Body scroll-lock + one analytics event per show. Escape / focus-in /
  // Tab-trap / focus-restore live in useFocusTrap so keyboard users can't tab
  // into the page behind the backdrop.
  useEffect(() => {
    if (!open) return undefined
    // age_band and role were absent here, which is why 24 learner accounts
    // could be seen hitting a paywall over 90 days with no way to tell whether
    // any of them were children. An unmeasurable compliance rule is one nobody
    // can show is holding.
    capture('paywall_shown', {
      reason: REASON,
      feature: 'past-paper-quiz',
      plan_target: 'learner',
      age_band: userProfile ? resolveAgeBand(userProfile) : null,
      role: userProfile?.role || null,
      priced: canBuy,
    })
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open, canBuy, userProfile])

  const panelRef = useRef(null)
  useFocusTrap(panelRef, {
    active: open && !showUpgrade,
    onEscape: () => paywall.hide(),
  })
  useBackClosesPopup(open)

  if (!open) return null
  const native = isNativePlatform()

  function openUpgrade(planId) {
    capture('paywall_upgrade_clicked', {
      reason: REASON,
      feature: 'past-paper-quiz',
      plan_target: 'learner',
      via: planId ? 'plan-card' : 'primary',
      age_band: userProfile ? resolveAgeBand(userProfile) : null,
    })
    if (!canBuy) {
      paywall.hide()
      navigate('/my-subscription')
      return
    }
    setUpgradePlanId(planId || 'monthly')
    setShowUpgrade(true)
  }

  // A child who taps through never reaches the checkout: the offer is the
  // guardian hand-off instead, which is where the request actually goes.
  if (showUpgrade && canBuy) {
    return (
      <Suspense fallback={null}>
        <UpgradeModal
          portal="learner"
          planIds={['weekly', 'monthly']}
          defaultPlanId={upgradePlanId}
          onClose={() => { setShowUpgrade(false); paywall.hide() }}
        />
      </Suspense>
    )
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quiz-limit-title"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => paywall.hide()}
        aria-hidden="true"
      />
      <div ref={panelRef} className="sheet-safe relative w-full max-w-xs animate-scale-in overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <button
          type="button"
          onClick={() => paywall.hide()}
          aria-label="Close"
          // The focus rule in index.css sets position: relative.
          style={{ position: 'absolute' }}
          className="absolute right-1.5 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/20 p-0 text-white shadow-none hover:bg-white/30"
        >
          <Icon as={X} size="sm" />
        </button>

        {/* Hero — celebrate first */}
        <div className="relative overflow-hidden bg-gradient-to-br from-emerald-500 via-teal-500 to-green-600 px-5 pt-5 pb-4 text-center text-white">
          <span className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full bg-white/10 blur-xl" aria-hidden="true" />
          <span className="pointer-events-none absolute left-5 top-4 text-sm text-white/40" aria-hidden="true">✦</span>
          <span className="pointer-events-none absolute right-6 top-8 text-xs text-white/30" aria-hidden="true">✦</span>
          <h2 id="quiz-limit-title" className="relative text-lg font-black leading-tight tracking-tight">🎉 Great Job!</h2>
          <p className="relative mx-auto mt-1 mb-3 max-w-[16rem] text-xs font-medium text-white/85">
            You&apos;ve finished your {limit} FREE questions
            {ctx.paperTitle ? ` on ${ctx.paperTitle}` : ''}. Unlock Premium to keep practising.
          </p>
          <div className="relative"><ProgressRing count={limit} total={limit} /></div>
        </div>

        {/* Body */}
        <div className="px-5 py-4">
          <BenefitChecklist items={LEARNER_BENEFITS} className="mb-3.5" />

          {canBuy && (
            <PlanPricingCards
              planIds={['weekly', 'monthly']}
              popularPlanId="monthly"
              selectedPlanId="monthly"
              onSelect={openUpgrade}
              hidePrices={native}
            />
          )}

          <div className="mt-4 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => openUpgrade(null)}
              className="animate-premium-glow flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 min-h-[48px] px-4 py-2.5 text-base font-black text-white transition-transform hover:scale-[1.02] active:scale-95"
            >
              Continue Learning
              <Icon as={ArrowRight} size="xs" />
            </button>
            <button
              type="button"
              onClick={() => paywall.hide()}
              className="w-full rounded-xl bg-transparent min-h-[44px] px-4 py-1.5 text-sm font-bold text-gray-500 shadow-none hover:text-gray-700"
            >
              Not Now
            </button>
          </div>
          <TrustRow native={native} />
        </div>
      </div>
    </div>
  )
}
