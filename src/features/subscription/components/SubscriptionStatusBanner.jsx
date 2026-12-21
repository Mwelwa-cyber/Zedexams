import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscriptionReminder } from '../../../hooks/useSubscriptionReminder'
import { AUDIENCE, SUB_STATUS, audienceForProfile } from '../../../engines/payment-engine/subscriptionStatus'
import { isReminderSuppressedPath } from '../../../shared/utils/reminderVisibility'
import { useReminderHostClaimed } from '../../../shared/utils/reminderHost'
import Icon from '../../../shared/components/Icon'
import { X } from '../../../shared/components/icons'

const SESSION_DISMISS_KEY = 'zedexams.subStatusBanner.dismissed'

/**
 * Thin, full-width status strip pinned under the app banners. Shows "Free Plan"
 * or "Expired Subscription" for users who still need to upgrade/renew, with a
 * one-tap route to the My Subscription page. Disappears the moment a user
 * becomes Pro (shouldRemind → false). Dismissible per browser session.
 *
 * ── Where the tap goes ──────────────────────────────────────────────
 *
 * Everyone, under-18 learners included, goes to /my-subscription. On the web a
 * parent pays with their own mobile-money number; in the Android build Google
 * Play's purchase sheet owns the price. The old guardian-ask page is gone.
 */
export default function SubscriptionStatusBanner() {
  const { userProfile } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { status, shouldRemind, isExpired } = useSubscriptionReminder()
  const shellOwnsReminder = useReminderHostClaimed()
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(SESSION_DISMISS_KEY) === '1' } catch { return false }
  })

  if (!userProfile) return null
  // Learners are not shown this strip (2026-12-21). It sat at the very top of
  // the screen, and next to the grace ribbon it read "Expired Subscription"
  // and "3 days of access left" at once. The owner chose a pop-up instead: an
  // ended plan is told by PlanEndingPopup's 'ended' step, once a day, and the
  // free plan by the learner shell's in-page card (PlanReminder).
  if (audienceForProfile(userProfile) === AUDIENCE.LEARNER) return null
  // A shell that lays out its own chrome (the learner shell) draws this inside
  // its page column, where its sidebar cannot cover it. See reminderHost.js.
  if (shellOwnsReminder) return null
  if (!shouldRemind) return null
  if (dismissed) return null
  if (isReminderSuppressedPath(pathname)) return null

  const expired = status === SUB_STATUS.EXPIRED || isExpired
  const palette = expired
    ? 'bg-red-50 border-red-200 text-red-800'
    : 'bg-amber-50 border-amber-200 text-amber-900'

  const label = expired ? 'Expired Subscription' : 'Free Plan'
  const message = expired
    ? 'Renew to restore your ZedExams access.'
    : "You're on the free plan — unlock everything for your grade."
  const action = expired ? 'Renew →' : 'Upgrade →'

  function handleAction() {
    navigate('/my-subscription')
  }

  function handleDismiss() {
    try { sessionStorage.setItem(SESSION_DISMISS_KEY, '1') } catch { /* ignore */ }
    setDismissed(true)
  }

  return (
    <div className={`border-b ${palette}`}>
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 py-1.5 sm:px-4">
        <button
          type="button"
          onClick={handleAction}
          className="flex min-w-0 flex-1 items-center gap-2 bg-transparent px-0 py-0 text-left shadow-none min-h-0"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-black uppercase tracking-wide">
            <span aria-hidden="true">{expired ? '⏳' : '✨'}</span>
            {label}
          </span>
          <span className="flex-1 truncate text-xs font-bold sm:text-[13px]">{message}</span>
          <span className="hidden shrink-0 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-black underline-offset-2 sm:inline">
            {action}
          </span>
        </button>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={handleDismiss}
          className="shrink-0 rounded-full bg-transparent p-1 opacity-70 shadow-none min-h-0 hover:opacity-100"
        >
          <Icon as={X} size="sm" />
        </button>
      </div>
    </div>
  )
}
