import { useState } from 'react'
import Icon from '../../../shared/components/Icon'
import { Check, Clock, RotateCw, Sparkles } from '../../../shared/components/icons'
import { activateLearnerTrial } from '../services/learnerTrialService'
import { LEARNER_TRIAL_DAYS, formatTrialTime, trialEndIfStartedNow } from '../lib/learnerTrial'
import { capture } from '../../../utils/analytics'

// What the trial opens, in the gates' own words (services/entitlements/gates.js).
const TRIAL_GIVES = [
  'Every past paper for your grade',
  'Exam mode on the clock',
  'Full marking: see what you got wrong',
  'Notes for all three terms',
  'Save papers to read without data',
  'Challenge a friend',
]

/**
 * The tap-to-start step of the learner free trial: what the trial opens,
 * when it starts and ends, and the one button that starts it. Shared by the
 * trial card (LearnerTrialCard) and the unlock sheet (AdultUnlockSheet), so
 * the words a learner agrees to are the same wherever they start it.
 *
 * Nothing starts until "Start my free trial" is pressed. The server decides
 * eligibility and the end time; the end shown here is only the preview.
 */
export default function LearnerTrialConfirm({ surface, onStarted, onCancel }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now] = useState(() => Date.now())
  const endsPreview = trialEndIfStartedNow(LEARNER_TRIAL_DAYS, now)
  const length = LEARNER_TRIAL_DAYS === 1 ? '1-day' : `${LEARNER_TRIAL_DAYS}-day`

  async function start() {
    setError('')
    setBusy(true)
    capture('learner_trial_start_clicked', { surface })
    try {
      const res = await activateLearnerTrial()
      capture('learner_trial_activated', { surface, alreadyActive: res?.alreadyActive === true })
      onStarted?.(res)
    } catch (err) {
      setError(err?.message || "We couldn't start your trial just now. Please try again.")
      capture('learner_trial_activation_failed', { surface, code: err?.code })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-2xl bg-[#C65A24] text-white">
          <Icon as={Sparkles} size="md" strokeWidth={2.1} />
        </span>
        <h2 className="text-lg font-black leading-tight theme-text">Start your {length} free trial?</h2>
      </div>

      <div className="rounded-2xl border theme-border theme-card p-3.5">
        <p className="text-[11px] font-black uppercase tracking-widest text-[#B14F1E] dark:text-[#F0915A]">
          For {LEARNER_TRIAL_DAYS === 1 ? '1 day' : `${LEARNER_TRIAL_DAYS} days`} you get
        </p>
        <ul className="mt-2 flex flex-col gap-1.5">
          {TRIAL_GIVES.map((line) => (
            <li key={line} className="flex items-start gap-2 text-sm font-semibold theme-text">
              <Icon as={Check} size="sm" strokeWidth={2.4} className="mt-0.5 flex-shrink-0 text-emerald-600 dark:text-emerald-300" />
              {line}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-[#F0D8C4] bg-[#FFF4ED] p-3.5 dark:border-[#5A3A26] dark:bg-[#2A1E16]">
        <Icon as={Clock} size="sm" className="mt-0.5 flex-shrink-0 text-[#B14F1E] dark:text-[#F0915A]" />
        <div className="text-sm">
          <p className="font-black theme-text">Starts when you tap, ends {formatTrialTime(endsPreview)}</p>
          <p className="mt-1 font-semibold theme-text-muted">
            No payment and no card. Afterwards you go back to the free plan by yourself, unless you choose a plan.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700 dark:bg-red-500/15 dark:text-red-200">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={start}
        disabled={busy}
        aria-busy={busy || undefined}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C65A24] px-5 py-3 text-sm font-black text-white transition-colors hover:bg-[#B14F1E] disabled:cursor-not-allowed disabled:opacity-70"
      >
        {busy ? (<><Icon as={RotateCw} size="sm" className="animate-spin" />Starting trial…</>) : 'Start my free trial'}
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="min-h-[44px] w-full rounded-2xl bg-transparent px-4 py-2 text-sm font-black theme-text-muted shadow-none"
      >
        Not now
      </button>
      <p className="text-center text-[11px] font-semibold theme-text-muted">One free trial per account.</p>
    </div>
  )
}
