/**
 * The opt-in learner free trial, in two parts.
 *
 * LearnerTrialCard (the learner shell, every page) is one line:
 *   • ACTIVE — the time left, with See plans.
 *   • ENDED  — for a week: the trial ended and nothing was charged. Its ×
 *     hides it for good on this device.
 *
 * LearnerTrialOffer (Home only, under Continue) is the ask: a learner who has
 * never had a trial or a plan, whose grade is open, and not while the
 * first-visit welcome is waiting to be answered. The learner's own work comes
 * first on the page. "Start free trial" opens the confirm step
 * (LearnerTrialConfirm); nothing starts until "Start my free trial" is pressed
 * there. "Not now" hides it for the day; twice, for a week.
 *
 * Whether the trial is live is read off the profile (learnerTrialEndsAt) the
 * same way every entitlement reader does; nothing here grants anything.
 */
import { useEffect, useRef, useState } from 'react'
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
import './learnerTrialCard.css'

export const OFFER_HIDDEN_KEY = 'zedexams.learnerTrialOffer.hidden'
export const ENDED_HIDDEN_KEY = 'zedexams.learnerTrialEnded.hidden'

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

// Colours come from learnerTrialCard.css (learner tokens); these are layout only.
const CARD = 'lhx-trial-card rounded-[20px] border px-4 py-3.5'

function ActiveLine({ endsAtMs, now, className = '' }) {
  const navigate = useNavigate()
  return (
    <div role="status" aria-label="Free trial" className={`lhx-plan-reminder is-grace ${className}`}>
      <span className="lhx-plan-reminder-ic" aria-hidden="true">⏳</span>
      <span className="lhx-plan-reminder-txt">
        <span className="lhx-plan-reminder-title">Free trial: {trialTimeLeftLabel(endsAtMs, now)}</span>
      </span>
      <button type="button" onClick={() => navigate('/my-subscription')} className="lhx-plan-reminder-btn">See plans</button>
    </div>
  )
}

export default function LearnerTrialCard({ className = '' }) {
  const { userProfile } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [endedHidden, setEndedHidden] = useState(() => readKey(ENDED_HIDDEN_KEY))

  if (!userProfile) return null
  if (isReminderSuppressedPath(pathname)) return null

  const now = Date.now()
  const trial = learnerTrialState(userProfile, now)
  if (!trial) return null

  if (trial.state === 'active') return <ActiveLine endsAtMs={trial.endsAtMs} now={now} className={className} />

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

  return null
}

export function LearnerTrialOffer({ className = '' }) {
  const { userProfile, currentUser } = useAuth()
  const [confirming, setConfirming] = useState(false)
  const [started, setStarted] = useState(null)
  const [offerHide, setOfferHide] = useState(readOfferHide)
  const confirmRef = useRef(null)
  // Opened, it is taller than a small phone: bring it clear of the menu.
  useEffect(() => {
    if (confirming) confirmRef.current?.scrollIntoView?.({ block: 'start' })
  }, [confirming])

  if (!userProfile) return null
  const now = Date.now()
  const trial = learnerTrialState(userProfile, now)
  if (!trial) return null
  // Until the profile's own snapshot brings learnerTrialEndsAt and the shell's
  // line takes over.
  if (trial.state !== 'active' && started?.learnerTrialEndsAtMs > now) {
    return <ActiveLine endsAtMs={started.learnerTrialEndsAtMs} now={now} className={className} />
  }
  if (trial.state === 'active' || trial.state === 'ended') return null

  if (confirming) {
    return (
      <section ref={confirmRef} aria-label="Start your free trial" className={`${CARD} zs-trial-confirm ${className}`}>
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
      {/* Short on purpose. What the trial opens is on the confirm step. */}
      <h2 className="text-base font-black leading-snug theme-text">
        <Icon as={Sparkles} size="sm" strokeWidth={2.1} className="lhx-trial-ic mr-1.5 inline-block align-[-3px]" />
        Try everything free for {length}
      </h2>
      <p className="mt-1 text-[13px] font-semibold leading-snug theme-text-muted">
        No payment. Your free {LEARNER_TRIAL_DAYS === 1 ? 'day starts' : 'days start'} only when you say yes.
      </p>
      <div className="lhx-btn-row mt-2.5">
        <button type="button" onClick={() => { setConfirming(true); capture('learner_trial_offer_opened', { surface: 'learner-home' }) }} className="lhx-btn lhx-btn-sm lhx-btn-second">
          Start free trial
        </button>
        <button
          type="button"
          onClick={hideOffer}
          className="lhx-btn lhx-btn-sm lhx-btn-quiet"
        >
          Not now
        </button>
      </div>
    </section>
  )
}
