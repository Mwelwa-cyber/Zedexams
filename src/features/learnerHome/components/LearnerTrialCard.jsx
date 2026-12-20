/**
 * LearnerTrialCard — the opt-in learner free trial, as one card in the
 * learner shell's page column (beside PlanReminder).
 *
 *   • OFFER  — a learner who has never had a trial or a plan. "Start free
 *     trial" opens the confirm step (LearnerTrialConfirm); nothing starts
 *     until they press "Start my free trial" there. "Not now" hides the offer
 *     for the rest of the day on this device, like PlanReminder.
 *   • ACTIVE — the time left and when it ends, with See plans.
 *   • ENDED  — for a week after it ends: the trial ended, nothing was
 *     charged, Upgrade or keep using free. "Keep using free" hides it for good
 *     on this device.
 *
 * Whether the trial is live is read off the profile (learnerTrialEndsAt) the
 * same way every entitlement reader does; this card never grants anything.
 */
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Icon from '../../../shared/components/Icon'
import { Clock, CreditCard, Sparkles, X } from '../../../shared/components/icons'
import { isReminderSuppressedPath } from '../../../shared/utils/reminderVisibility'
import LearnerTrialConfirm from '../../../shared/components/LearnerTrialConfirm'
import { LEARNER_TRIAL_DAYS, activateLearnerTrial, formatTrialTime, learnerTrialState, trialTimeLeftLabel } from '../../../services/entitlements'
import { capture } from '../../../utils/analytics'

export const OFFER_HIDDEN_KEY = 'zedexams.learnerTrialOffer.hiddenOn'
export const ENDED_HIDDEN_KEY = 'zedexams.learnerTrialEnded.hidden'

function todayKey(now = new Date()) {
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
}
function readKey(key) {
  try { return localStorage.getItem(key) } catch { return null }
}
function writeKey(key, value) {
  try { localStorage.setItem(key, value) } catch { /* private mode: hides for this visit only */ }
}

const CARD = 'rounded-[20px] border border-[#F0D8C4] bg-[#FFF4ED] p-4 sm:p-5 dark:border-[#5A3A26] dark:bg-[#2A1E16]'
const EYEBROW = 'text-[11px] font-black uppercase tracking-widest text-[#B14F1E] dark:text-[#F0915A]'
const PRIMARY = 'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#C65A24] px-5 py-2.5 text-sm font-black text-white transition-colors hover:bg-[#B14F1E]'
const SECONDARY = 'inline-flex min-h-[46px] items-center justify-center rounded-2xl border border-[#E7C3A6] bg-transparent px-4 py-2.5 text-sm font-black text-[#8A5A2B] shadow-none dark:border-[#5A3A26] dark:text-[#F3B48A]'

export default function LearnerTrialCard({ className = '' }) {
  const { userProfile } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [started, setStarted] = useState(null)
  const [offerHidden, setOfferHidden] = useState(() => readKey(OFFER_HIDDEN_KEY) === todayKey())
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
      <section role="status" aria-label="Free trial" className={`${CARD} flex flex-wrap items-center gap-3 ${className}`}>
        <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[#C65A24] text-white">
          <Icon as={Clock} size="sm" strokeWidth={2.1} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block ${EYEBROW}`}>Free trial</span>
          <span className="block text-base font-black theme-text">{trialTimeLeftLabel(trial.endsAtMs, now)}</span>
          <span className="block text-xs font-bold theme-text-muted">Ends {formatTrialTime(trial.endsAtMs)}. Everything is open.</span>
        </span>
        <button type="button" onClick={() => navigate('/my-subscription')} className={SECONDARY}>See plans</button>
      </section>
    )
  }

  if (trial.state === 'ended') {
    if (endedHidden === String(trial.endsAtMs)) return null
    return (
      <section role="status" aria-label="Free trial ended" className={`${CARD} ${className}`}>
        <p className={EYEBROW}>Trial ended</p>
        <h2 className="mt-1 text-lg font-black theme-text">Your free trial has ended</h2>
        <p className="mt-1 text-sm font-semibold theme-text-muted">
          It ended on {formatTrialTime(trial.endsAtMs)}. You are back on the free plan, and nothing was charged.
        </p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <button type="button" onClick={() => navigate('/my-subscription')} className={PRIMARY}>Upgrade</button>
          <button
            type="button"
            onClick={() => { writeKey(ENDED_HIDDEN_KEY, String(trial.endsAtMs)); setEndedHidden(String(trial.endsAtMs)) }}
            className={SECONDARY}
          >
            Keep using free
          </button>
        </div>
      </section>
    )
  }

  // OFFER
  if (confirming) {
    return (
      <section aria-label="Start your free trial" className={`${CARD} ${className}`}>
        <LearnerTrialConfirm
          days={LEARNER_TRIAL_DAYS}
          onStart={() => { capture('learner_trial_start_clicked', { surface: 'learner-home' }); return activateLearnerTrial() }}
          onStarted={(res) => { capture('learner_trial_activated', { surface: 'learner-home', alreadyActive: res?.alreadyActive === true }); setStarted(res); setConfirming(false) }}
          onError={(err) => capture('learner_trial_activation_failed', { surface: 'learner-home', code: err?.code })}
          onCancel={() => setConfirming(false)}
        />
      </section>
    )
  }
  if (offerHidden) return null
  const length = LEARNER_TRIAL_DAYS === 1 ? '1 day' : `${LEARNER_TRIAL_DAYS} days`
  return (
    <section aria-label="Free trial offer" className={`${CARD} relative ${className}`}>
      <button
        type="button"
        aria-label="Hide until tomorrow"
        onClick={() => { writeKey(OFFER_HIDDEN_KEY, todayKey()); setOfferHidden(true); capture('learner_trial_offer_hidden') }}
        className="absolute right-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-transparent text-[#8A5A2B]/70 shadow-none dark:text-[#F3B48A]/70"
      >
        <Icon as={X} size="sm" />
      </button>
      <div className="flex items-center gap-3 pr-8">
        <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-2xl bg-[#C65A24] text-white">
          <Icon as={Sparkles} size="md" strokeWidth={2.1} />
        </span>
        <div>
          <p className={EYEBROW}>Free trial</p>
          <h2 className="text-lg font-black leading-tight theme-text">Try everything free for {length}</h2>
        </div>
      </div>
      <p className="mt-2 text-sm font-semibold theme-text-muted">
        Every past paper, full marking and all terms&apos; notes. Your free {LEARNER_TRIAL_DAYS === 1 ? 'day starts' : 'days start'} only when you tap the button.
      </p>
      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold theme-text-muted">
        <Icon as={CreditCard} size="xs" /> No payment · No card · Nothing is charged
      </p>
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button type="button" onClick={() => { setConfirming(true); capture('learner_trial_offer_opened', { surface: 'learner-home' }) }} className={PRIMARY}>
          Start free trial
        </button>
        <button
          type="button"
          onClick={() => { writeKey(OFFER_HIDDEN_KEY, todayKey()); setOfferHidden(true); capture('learner_trial_offer_hidden') }}
          className={SECONDARY}
        >
          Not now
        </button>
      </div>
    </section>
  )
}
