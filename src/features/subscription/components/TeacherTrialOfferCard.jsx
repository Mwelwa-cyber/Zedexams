import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import {
  STARTER_DOWNLOAD_DAYS,
  STARTER_KIND,
  STARTER_NAME,
  STARTER_ONE_PER_SCHOOL,
  STARTER_PAPERS,
  isStarterOffered,
  resolveTeacherPlan,
  starterPapersText,
} from '../../../engines/payment-engine/teacherPlans'
import { TOOL_TO_FEATURE, useTeacherUsage } from '../../../hooks/useTeacherUsage'
import { activateExistingTeacherTrialOffer } from '../services/existingTeacherTrialOfferService'
import { capture } from '../../../utils/analytics'
import Icon from '../../../shared/components/Icon'
import { Sparkles, ArrowRight, CheckCircleIcon, Clock, RotateCw, X } from '../../../shared/components/icons'
import './teacherTrialOfferCard.css'

// Session-scoped, exactly like UsageReminderBanner/RenewalBanner's own
// dismiss keys — never Firestore, and never read by anything that decides
// eligibility or redemption. "Maybe Later" hides the DASHBOARD card only;
// the offer itself (users/{uid}.teacherTrialOffer.status) is untouched, so
// it is still there next session and still reachable from My Subscription.
const DISMISS_KEY = 'zedexams.existingTeacherTrialOffer.dismissed'

const DAY_MS = 24 * 60 * 60 * 1000

function toDate(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') return value.toDate()
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

function daysLeft(expiryMs, now = Date.now()) {
  if (!Number.isFinite(expiryMs)) return null
  return Math.max(0, Math.ceil((expiryMs - now) / DAY_MS))
}

// What the Free starter gives, read from the plan catalogue (never typed in),
// so the confirm step can't drift from what the server counts.
const STARTER_ROWS = [
  ['lesson_plan', 'Lesson plans'],
  ['scheme_of_work', 'Scheme of work (full term)'],
  ['assessment', 'Test paper with its marking key'],
]

function starterRows() {
  return [
    ...STARTER_ROWS.map(([tool, label]) => [label, `${STARTER_PAPERS[tool]}`]),
    ['Word, PDF and print for these', 'Open'],
  ]
}

const STARTER_TOTAL = Object.values(STARTER_PAPERS).reduce((sum, n) => sum + n, 0)

function formatExpiry(expiryMs) {
  if (!Number.isFinite(expiryMs)) return ''
  return new Date(expiryMs).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
}

/**
 * The Free starter: the offer and, once started, what is left of it, as one
 * card. (An old 3-day trial that is still running draws the same card with its
 * days.) Two bodies, never both:
 *
 *   • OFFER   — isStarterOffered(userProfile): a teacher on Free the server has
 *     offered it to, or whose old 3-day trial is over. "Start free" calls the
 *     backend (functions/teacherTrial/existingTeacherOffer.js), which decides
 *     again, the one-per-school rule included.
 *   • ACTIVE  — resolveTeacherPlan(userProfile) === 'trial'. Papers left while
 *     there are any; then the days its downloads stay open.
 *
 * `compact` (the phone dashboard) draws the ACTIVE body as one short row —
 * what is left and Upgrade — instead of the full card, so a running starter does
 * not push the teacher's tools a screen down. The offer body is unchanged:
 * it is a decision the teacher has not made yet.
 *
 * Renders nothing for every other teacher, and nothing at all for a
 * non-teacher. Mounted on the teacher dashboard (dismissible) and on My
 * Subscription (dismissible=false — a page the teacher navigated to on
 * purpose is not a place to hide things from them).
 */
export default function TeacherTrialOfferCard({ dismissible = true, hideActive = false, compact = false, className = '' }) {
  const { currentUser, userProfile } = useAuth()
  const navigate = useNavigate()

  const [dismissed, setDismissed] = useState(false)
  const [activating, setActivating] = useState(false)
  const [error, setError] = useState('')
  // Set once the callable resolves, so the confirmation + the switch to the
  // active body is immediate rather than waiting on the profile's own
  // onSnapshot round-trip. The live profile value (once it arrives) always
  // wins — see effectiveExpiryMs below — so this is only ever a bridge.
  const [justActivated, setJustActivated] = useState(null)
  // It never starts by itself (2026-12-20): "Start free" opens this confirm
  // step, and only "Start now" there calls the backend.
  const [confirming, setConfirming] = useState(false)
  // Only a running starter has papers to count.
  const counting = userProfile?.role === 'teacher'
    && userProfile?.teacherTrialKind === STARTER_KIND
    && resolveTeacherPlan(userProfile) === 'trial'
  const { data: usage } = useTeacherUsage(counting ? currentUser?.uid : null)

  useEffect(() => {
    if (!dismissible) return
    try {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1')
    } catch {
      setDismissed(false)
    }
  }, [dismissible])

  if (!userProfile || userProfile.role !== 'teacher') return null

  const livePlan = resolveTeacherPlan(userProfile)
  const isLiveTrial = livePlan === 'trial'
  const isActive = isLiveTrial || !!justActivated

  const offerAvailable = !isActive && isStarterOffered(userProfile)

  if (!isActive && !offerAvailable) return null
  if (!isActive && dismissible && dismissed) return null
  // My Subscription already has its own "Current plan" presentation
  // (badge, what is left, Upgrade button) — this card's job there is
  // only to surface the OFFER, not to duplicate that section once claimed.
  if (isActive && hideActive) return null

  function dismiss() {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* private mode — dismissal just won't persist */
    }
    capture('existing_teacher_trial_offer_dismissed')
    setDismissed(true)
  }

  async function start() {
    setError('')
    setActivating(true)
    capture('existing_teacher_trial_offer_start_clicked')
    try {
      const res = await activateExistingTeacherTrialOffer()
      setJustActivated(res)
      capture('existing_teacher_trial_activated', { alreadyActive: res?.alreadyActive === true })
    } catch (err) {
      setError(err?.message || "Something went wrong — we couldn't start it. Please try again.")
      capture('existing_teacher_trial_activation_failed', { code: err?.code })
    } finally {
      setActivating(false)
    }
  }

  const wrapperClass =
    `teacher-trial-card rounded-[20px] border p-5 sm:p-6 shadow-sm ${className}`

  if (isActive) {
    const liveExpiryMs = toDate(userProfile.teacherTrialEndsAt)?.getTime()
    const effectiveExpiryMs = Number.isFinite(liveExpiryMs) ? liveExpiryMs : justActivated?.teacherTrialEndsAtMs
    const remaining = daysLeft(effectiveExpiryMs)
    const daysText = remaining != null ? `${remaining} day${remaining === 1 ? '' : 's'}` : ''
    const starter = !isLiveTrial || userProfile.teacherTrialKind === STARTER_KIND
    const papersLeft = usage?.total
      ? Object.entries(STARTER_PAPERS).reduce((sum, [tool, count]) =>
        sum + Math.max(0, count - Number(usage.used?.[TOOL_TO_FEATURE[tool]] || 0)), 0)
      : null
    const cardName = starter ? STARTER_NAME : 'Teacher Pro Trial'
    // An end date on a starter means its last paper is made.
    const remainingLabel = starter
      ? daysText
        ? `Downloads open for ${daysText}`
        : papersLeft == null ? 'Ready to use' : `${papersLeft} of ${STARTER_TOTAL} papers left`
      : daysText ? `${daysText} left` : 'Trial active'

    if (compact) {
      return (
        <section
          role="status"
          aria-label={cardName}
          className={`teacher-trial-card flex items-center gap-3 rounded-2xl border border-[#F0D8C4] bg-[#FFF4ED] px-3.5 py-2.5 ${className}`}
        >
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[#C65A24] text-white">
            <Icon as={Sparkles} size="sm" strokeWidth={2.1} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-black uppercase tracking-widest text-[#C65A24]">{cardName}</span>
            <span className="block truncate text-sm font-black text-slate-900">{remainingLabel}</span>
          </span>
          <button
            type="button"
            onClick={() => navigate('/teacher/subscription')}
            className="inline-flex min-h-[40px] flex-shrink-0 items-center rounded-xl bg-[#C65A24] px-3.5 text-sm font-black text-white transition-colors hover:bg-[#B14F1E]"
          >
            Upgrade
          </button>
        </section>
      )
    }

    return (
      <section
        role="status"
        className={`${wrapperClass} border-[#F0D8C4] bg-[#FFF4ED]`}
      >
        {justActivated && !justActivated.alreadyActive && (
          <p className="mb-3 flex items-center gap-1.5 text-sm font-black text-[#8A5A2B]">
            <Icon as={CheckCircleIcon} size="sm" strokeWidth={2.2} className="text-[#C65A24]" />
            Your {STARTER_NAME} is ready!
          </p>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-widest text-[#C65A24]">{cardName}</p>
            <h2 className="mt-1 text-xl font-black text-slate-900">{remainingLabel}</h2>
            <p className="mt-1 text-sm font-bold text-slate-600">
              {starter
                ? daysText
                  ? 'You have made all your free papers. To make more, pick a plan.'
                  : `You can make ${starterPapersText()} in total.`
                : effectiveExpiryMs != null ? `Ends ${formatExpiry(effectiveExpiryMs)}` : null}
            </p>
          </div>
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-[#C65A24] text-white">
            <Icon as={Sparkles} size="md" strokeWidth={2.1} />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/teacher')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[#E7C3A6] bg-white px-4 py-2.5 text-sm font-black text-[#8A5A2B] transition-colors hover:bg-[#FBE9DC]"
          >
            {starter ? 'Open my tools' : 'Explore Pro tools'}
            <Icon as={ArrowRight} size="xs" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/teacher/subscription')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-[#C65A24] px-4 py-2.5 text-sm font-black text-white transition-colors hover:bg-[#B14F1E]"
          >
            Upgrade to Teacher Pro
          </button>
        </div>
      </section>
    )
  }

  // ── Confirm step ────────────────────────────────────────────────────
  if (confirming) {
    return (
      <section
        role="region"
        aria-label={`Start your ${STARTER_NAME}`}
        className={`${wrapperClass} border-[#F0D8C4] bg-[#FFF4ED]`}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-[#C65A24] text-white">
            <Icon as={Sparkles} size="md" strokeWidth={2.1} />
          </div>
          <h2 className="text-lg font-black text-slate-900">Start your {STARTER_NAME}?</h2>
        </div>
        <p className="mt-3 text-xs font-black uppercase tracking-widest text-[#C65A24]">You can make</p>
        <dl className="mt-1">
          {starterRows().map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 border-t border-[#F0D8C4] py-1.5 text-sm">
              <dt className="font-semibold text-slate-700">{label}</dt>
              <dd className="font-black text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 flex items-center gap-1.5 text-sm font-black text-slate-900">
          <Icon as={Clock} size="sm" className="text-[#C65A24]" />
          Use them whenever you like. No days are counted.
        </p>
        <p className="mt-1.5 text-xs font-bold text-slate-600">
          No payment and no card. Your downloads stay open for {STARTER_DOWNLOAD_DAYS} days after the last one, and your work is always yours.
          {STARTER_ONE_PER_SCHOOL ? ` One ${STARTER_NAME} per school.` : ''}
        </p>
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={start}
            disabled={activating}
            aria-busy={activating || undefined}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#C65A24] px-5 py-3 text-sm font-black text-white shadow-sm transition-colors hover:bg-[#B14F1E] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {activating ? (<><Icon as={RotateCw} size="sm" className="animate-spin" />Starting…</>) : 'Start now'}
          </button>
          <button
            type="button"
            onClick={() => { setConfirming(false); setError('') }}
            disabled={activating}
            className="inline-flex min-h-[48px] items-center justify-center rounded-2xl px-4 py-3 text-sm font-black text-[#8A5A2B] transition-colors hover:bg-[#F3D9C4] disabled:cursor-not-allowed disabled:opacity-70"
          >
            Not now
          </button>
        </div>
      </section>
    )
  }

  // ── Offer body ──────────────────────────────────────────────────────
  return (
    <section
      role="region"
      aria-label={`${STARTER_NAME} offer`}
      className={`${wrapperClass} border-[#F0D8C4] bg-[#FFF4ED] relative`}
    >
      {dismissible && (
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss — Maybe Later"
          disabled={activating}
          className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full text-[#8A5A2B]/60 transition-colors hover:bg-[#F3D9C4] hover:text-[#8A5A2B]"
        >
          <Icon as={X} size="sm" />
        </button>
      )}

      <div className="flex items-start gap-3 pr-8">
        <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-[#C65A24] text-white">
          <Icon as={Sparkles} size="md" strokeWidth={2.1} />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-widest text-[#C65A24]">{STARTER_NAME}</p>
          <h2 className="mt-0.5 text-xl font-black text-slate-900">Try ZedExams free</h2>
        </div>
      </div>

      <p className="mt-3 text-sm font-bold text-slate-700">
        Make {starterPapersText()} with AI, and download them.
      </p>
      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-500">
        <Icon as={Clock} size="xs" />
        No payment &bull; No card &bull; Nothing is charged
      </p>

      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => { setConfirming(true); capture('existing_teacher_trial_offer_confirm_opened') }}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#C65A24] px-5 py-3 text-sm font-black text-white shadow-sm transition-colors hover:bg-[#B14F1E]"
        >
          Start free
          <Icon as={ArrowRight} size="xs" />
        </button>
        {dismissible ? (
          <button
            type="button"
            onClick={dismiss}
            disabled={activating}
            className="inline-flex min-h-[48px] items-center justify-center rounded-2xl px-4 py-3 text-sm font-black text-[#8A5A2B] transition-colors hover:bg-[#F3D9C4] disabled:cursor-not-allowed disabled:opacity-70"
          >
            Maybe Later
          </button>
        ) : null}
      </div>

      <p className="mt-3 text-xs font-bold text-slate-500">
        No days are counted. Use them whenever you like.
      </p>
    </section>
  )
}
