/**
 * PlanReminder — the learner shell's own plan reminder (the free plan).
 *
 * An ENDED plan is not told here any more (2026-12-21): the owner chose a
 * pop-up for it (PlanEndingPopup's 'ended' step, once a day), in place of the
 * strips at the top of the screen. The 3-day grace card is gone with the grace
 * window itself (planState GRACE_DAYS = 0): it said "everything still works"
 * while the notes and quizzes were already locked.
 *
 * It lives INSIDE the page column, between the shell's banners and the page,
 * and that placement is the whole fix. The app-root strip it replaces sat
 * above the routed page in the document flow, so from 1000px the shell's
 * fixed sidebar was painted over its left side (a learner read only
 * "…estore your ZedExams access.") and on a phone the glass top bar pulled up
 * over its foot. A card in the column cannot be covered by chrome that is
 * itself laid out around the column.
 *
 * The shell claims the reminder slot (`reminderHost`) so the root strips stand
 * down while this is mounted; nothing is drawn twice.
 *
 * ── Cadence ─────────────────────────────────────────────────────────────
 *
 * Closing it hides it for the rest of the DAY on this device, then it comes
 * back. "For the session" (what the strip did) meant a learner who never
 * closed the app never saw it again, and "forever" would let access vanish
 * unmentioned. It is furniture, not an interruption: it takes one card's
 * height at the top of the page, blocks nothing and is never a modal — the
 * interruption budget in src/services/entitlements exists to stop the latter
 * and this is not that.
 *
 * ── Words ───────────────────────────────────────────────────────────────
 *
 * No price. The Android build may not print one (Google Play's sheet owns it),
 * the web checkout prints it a tap later, and a card that names K15 on one
 * platform and nothing on the other is two copies to keep honest.
 */
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PLAN_STATUS, isLearnerTrialOffered, useEntitlements } from '../../../services/entitlements'
import { useSubscriptionReminder } from '../../../hooks/useSubscriptionReminder'
import { SUB_STATUS } from '../../../engines/payment-engine/subscriptionStatus'
import { isPendingLearnerGrade } from '../../../config/curriculum'
import { useAuth } from '../../../contexts/AuthContext'
import { isReminderSuppressedPath } from '../../../shared/utils/reminderVisibility'
import { claimReminderHost } from '../../../shared/utils/reminderHost'

export const DISMISS_KEY = 'zedexams.planReminder.hiddenOn'

/** Local calendar day, YYYY-MM-DD — "today" is the learner's, not UTC's. */
export function localDayKey(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function hiddenToday() {
  try { return localStorage.getItem(DISMISS_KEY) === localDayKey() } catch { return false }
}

/**
 * The one decision: which reminder (if any) this account sees.
 * Pure so the three states and their precedence are testable without a DOM.
 *
 * @returns {null | {tone:'free', icon:string, title:string, sub:string, cta:string}}
 */
export function resolvePlanReminder({ planStatus, subStatus, shouldRemind }) {
  if (!shouldRemind) return null
  // An ended plan (or the old grace state): the pop-up says it, once a day.
  if (planStatus === PLAN_STATUS.GRACE || planStatus === PLAN_STATUS.EXPIRED) return null
  if (subStatus === SUB_STATUS.EXPIRED) return null
  return {
    tone: 'free',
    icon: '✨',
    title: "You're on the free plan",
    sub: 'Premium opens every note and paper.',
    cta: 'See plans',
  }
}

export default function PlanReminder() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const { planState } = useEntitlements()
  const { status, shouldRemind } = useSubscriptionReminder()
  const [hidden, setHidden] = useState(hiddenToday)

  // Claim the slot for as long as the shell is mounted, so the root strips
  // stand down — whether or not a card is showing right now.
  useEffect(() => claimReminderHost(), [])

  if (!userProfile) return null
  if (hidden) return null
  if (isReminderSuppressedPath(pathname)) return null

  const reminder = resolvePlanReminder({
    planStatus: planState?.status,
    subStatus: status,
    shouldRemind,
  })
  if (!reminder) return null
  // A learner who can still start the free trial sees that offer
  // (LearnerTrialCard, Home only) instead of this card: one ask, not two. It
  // stays quiet on the other pages too, so one advert is not swapped for another.
  if (reminder.tone === 'free' && isLearnerTrialOffered(userProfile)) return null
  // Nor is a plan sold to a learner whose grade has not opened yet.
  if (reminder.tone === 'free' && isPendingLearnerGrade(userProfile.grade)) return null

  function hideForToday() {
    try { localStorage.setItem(DISMISS_KEY, localDayKey()) } catch { /* private mode: hides for this visit only */ }
    setHidden(true)
  }

  return (
    <div className={`lhx-plan-reminder is-${reminder.tone}`} role="status">
      <span className="lhx-plan-reminder-ic" aria-hidden="true">{reminder.icon}</span>
      <span className="lhx-plan-reminder-txt">
        <span className="lhx-plan-reminder-title">{reminder.title}</span>
        <span className="lhx-plan-reminder-sub">{reminder.sub}</span>
      </span>
      <button type="button" className="lhx-plan-reminder-btn" onClick={() => navigate('/my-subscription')}>
        {reminder.cta}
      </button>
      <button
        type="button"
        className="lhx-plan-reminder-x"
        aria-label="Hide until tomorrow"
        onClick={hideForToday}
      >
        ×
      </button>
    </div>
  )
}
