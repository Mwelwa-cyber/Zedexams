/**
 * LearnerTrialCard — the opt-in learner free trial, in the learner shell's page
 * column (beside PlanReminder).
 *
 *   • OFFER  — a learner who has never had a trial or a plan, whose grade is
 *     open. On HOME only, and not while the first-visit welcome is waiting to
 *     be answered. "Start free trial" opens the confirm step
 *     (LearnerTrialConfirm); nothing starts until "Start my free trial" is
 *     pressed there. "Not now" hides it for the day; twice, for a week.
 *   • ACTIVE — one line, on every page: the time left, with See plans.
 *   • ENDED  — one line, on every page, for a week: the trial ended and nothing
 *     was charged. Its × hides it for good on this device.
 *
 * Whether the trial is live is read off the profile (learnerTrialEndsAt) the
 * same way every entitlement reader does; this card never grants anything.
 */
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Icon from '../../../shared/components/Icon'
import { Sparkles } from '../../../shared/components/icons'
import { isReminderSuppressedPath } from '../../../shared/utils/reminderVisibility'
import { WELCOME_STORAGE_KEYS, accountCreatedMs, shouldShowWelcome } from '../../../shared/utils/welcomeFirstWinCore'
import LearnerTrialConfirm from '../../../shared/components/LearnerTrialConfirm'
import { LEARNER_TRIAL_DAYS, activateLearnerTrial, learnerTrialState, trialTimeLeftLabel } from '../../../services/entitlements'
import { isOfferHidden, nextOfferHide } from '../../../services/entitlements/learnerTrial'
import { LEARNER_BENEFITS } from '../../../engines/payment-engine/learnerBenefits'
import { capture } from '../../../utils/analytics'

export const OFFER_HIDDEN_KEY = 'zedexams.learnerTrialOffer.hidden'
export const ENDED_HIDDEN_KEY = 'zedexams.learnerTrialEnded.hidden'

// The offer's own page list. It must not go into reminderVisibility, which also
// decides where the plan strips and the plan-ending pop-up may show.
const OFFER_PATHS = new Set(['/dashboard', '/dashboard-preview'])

function readKey(key) {
  try { return localStorage.getItem(key) } catch { return null }
}
function writeKey(key, value) {
  try { localStorage.setItem(key, value) } catch { /* private mode: hides for this visit only */ }
}

function readOfferHide() {
  try { return JSON.parse(readKey(OFFER_HIDDEN_KEY)) } catch { return null }
}
// The first-visit pop-up (WelcomeFirstWin) is up, or about to be: one ask at a time.
function welcomeWaiting(profile, user, now) {
  let stored = 'unavailable'
  try { stored = localStorage.getItem(WELCOME_STORAGE_KEYS.learner) } catch { /* the pop-up stays quiet too */ }
  return shouldShowWelcome({ stored, createdAtMs: accountCreatedMs({ profile, user }), nowMs: now })
}

const CARD = 'rounded-[20px] border border-[#F0D8C4] bg-[#FFF4ED] px-4 py-3.5 dark:border-[#5A3A26] dark:bg-[#2A1E16]'
const PRIMARY = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#C65A24] px-4 py-2 text-sm font-black text-white transition-colors hover:bg-[#B14F1E]'
const SECONDARY = 'inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-[#E7C3A6] bg-transparent px-4 py-2 text-sm font-black text-[#8A5A2B] shadow-none dark:border-[#5A3A26] dark:text-[#F3B48A]'

export default function LearnerTrialCard({ className = '' }) {
  const { userProfile, currentUser } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [started, setStarted] = useState(null)
  const [offerHide, setOfferHide] = useState(readOfferHide)
  const [endedHidden, setEndedHidden] = useState(() => readKey(ENDED_HIDDEN_KEY))

  if (!userProfile) return null
  if (isReminderSuppressedPath(pathname)) return null

  const now = Date.now()
  let trial = learnerTrialState(userProfile, now)
  // Bridge until the profile's own snapshot brings learnerTrialEndsAt.
  if (started?.learnerTrialEndsAtMs && trial?.state !== 'active' && started.learnerTrialEndsAtMs > now) {
    trial = { state: 'active', endsAtMs: started.learnerTrialEndsAtMs }
  }
  if (!trial) return null

  if (trial.state === 'active') {
    return (
      <div role="status" aria-label="Free trial" className={`lhx-plan-reminder is-grace ${className}`}>
        <span className="lhx-plan-reminder-ic" aria-hidden="true">⏳</span>
        <span className="lhx-plan-reminder-txt">
          <span className="lhx-plan-reminder-title">Free trial: {trialTimeLeftLabel(trial.endsAtMs, now)}</span>
        </span>
        <button type="button" onClick={() => navigate('/my-subscription')} className="lhx-plan-reminder-btn">See plans</button>
      </div>
    )
  }

  if (trial.state === 'ended') {
    if (endedHidden === String(trial.endsAtMs)) return null
    return (
      <div role="status" aria-label="Free trial ended" className={`lhx-plan-reminder is-free ${className}`}>
        <span className="lhx-plan-reminder-ic" aria-hidden="true">✨</span>
        <span className="lhx-plan-reminder-txt">
          <span className="lhx-plan-reminder-title">Your free trial has ended</span>
          <span className="lhx-plan-reminder-sub">Nothing was charged.</span>
        </span>
        <button type="button" onClick={() => navigate('/my-subscription')} className="lhx-plan-reminder-btn">See plans</button>
        <button
          type="button"
          aria-label="Keep using free"
          className="lhx-plan-reminder-x"
          onClick={() => { writeKey(ENDED_HIDDEN_KEY, String(trial.endsAtMs)); setEndedHidden(String(trial.endsAtMs)) }}
        >
          ×
        </button>
      </div>
    )
  }

  // OFFER
  if (!OFFER_PATHS.has(pathname)) return null
  if (confirming) {
    return (
      <section aria-label="Start your free trial" className={`${CARD} ${className}`}>
        <LearnerTrialConfirm
          days={LEARNER_TRIAL_DAYS}
          gives={LEARNER_BENEFITS}
          onStart={() => { capture('learner_trial_start_clicked', { surface: 'learner-home' }); return activateLearnerTrial() }}
          onStarted={(res) => { capture('learner_trial_activated', { surface: 'learner-home', alreadyActive: res?.alreadyActive === true }); setStarted(res); setConfirming(false) }}
          onError={(err) => capture('learner_trial_activation_failed', { surface: 'learner-home', code: err?.code })}
          onCancel={() => setConfirming(false)}
        />
      </section>
    )
  }
  if (isOfferHidden(offerHide, now) || welcomeWaiting(userProfile, currentUser, now)) return null
  function hideOffer() {
    const next = nextOfferHide(offerHide)
    writeKey(OFFER_HIDDEN_KEY, JSON.stringify(next))
    setOfferHide(next)
    capture('learner_trial_offer_hidden', { count: next.count })
  }
  const length = LEARNER_TRIAL_DAYS === 1 ? '1 day' : `${LEARNER_TRIAL_DAYS} days`
  return (
    <section aria-label="Free trial offer" className={`${CARD} ${className}`}>
      {/* Short on purpose: it sits above the learner's own work. What the trial
          opens is on the confirm step. */}
      <h2 className="text-base font-black leading-snug theme-text">
        <Icon as={Sparkles} size="sm" strokeWidth={2.1} className="mr-1.5 inline-block align-[-3px] text-[#B14F1E] dark:text-[#F0915A]" />
        Try everything free for {length}
      </h2>
      <p className="mt-1 text-[13px] font-semibold leading-snug theme-text-muted">
        No payment. Your free {LEARNER_TRIAL_DAYS === 1 ? 'day starts' : 'days start'} only when you say yes.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <button type="button" onClick={() => { setConfirming(true); capture('learner_trial_offer_opened', { surface: 'learner-home' }) }} className={PRIMARY}>
          Start free trial
        </button>
        <button
          type="button"
          onClick={hideOffer}
          className={SECONDARY}
        >
          Not now
        </button>
      </div>
    </section>
  )
}
