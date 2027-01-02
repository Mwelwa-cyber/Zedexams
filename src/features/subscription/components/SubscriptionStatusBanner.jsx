import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useSubscriptionReminder } from '../../../hooks/useSubscriptionReminder'
import { AUDIENCE, SUB_STATUS, audienceForProfile } from '../../../engines/payment-engine/subscriptionStatus'
import { isReminderSuppressedPath } from '../../../shared/utils/reminderVisibility'
import { useReminderHostClaimed } from '../../../shared/utils/reminderHost'
import Icon from '../../../shared/components/Icon'
import { X } from '../../../shared/components/icons'
import { isStarterOffered, starterPapersText } from '../../../engines/payment-engine/teacherPlans'

// Theme tokens, not fixed colours: the pills must read in Night as well.
const PILL = {
  background: 'var(--zt-card)',
  color: 'var(--zt-text)',
  border: '1px solid var(--zt-banner-border)',
}

const SESSION_DISMISS_KEY = 'zedexams.subStatusBanner.dismissed'

/**
 * A thin strip for a TEACHER on the Free plan, or whose paid plan has ended.
 * One tap opens /teacher/subscription. It goes away once they are on a paid
 * plan or trial, and can be closed for the browser session.
 *
 * App.jsx draws it above the page; on phones the page starts below the teacher
 * header (dashboardV2.css pads #root), so the strip clears it.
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
  // A shell that draws its own reminder has claimed the slot (reminderHost.js).
  if (shellOwnsReminder) return null
  if (!shouldRemind) return null
  if (dismissed) return null
  if (isReminderSuppressedPath(pathname)) return null

  const expired = status === SUB_STATUS.EXPIRED || isExpired
  const starterOffered = !expired && isStarterOffered(userProfile)
  const label = expired ? 'Plan ended' : 'Free plan'
  const message = expired
    ? 'Renew to make and download more.'
    : starterOffered
      ? `Make ${starterPapersText()} free.`
      : 'Your saved work is open. Pro makes more.'
  const action = expired ? 'Renew' : starterOffered ? 'Start free' : 'See plans'

  function handleAction() {
    navigate('/teacher/subscription')
  }

  function handleDismiss() {
    try { sessionStorage.setItem(SESSION_DISMISS_KEY, '1') } catch { /* ignore */ }
    setDismissed(true)
  }

  return (
    <div
      className="border-b"
      style={{
        background: 'var(--zt-banner-bg)',
        borderColor: 'var(--zt-banner-border)',
        color: 'var(--zt-banner-text)',
      }}
    >
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 py-1.5 sm:px-4">
        <button
          type="button"
          onClick={handleAction}
          className="flex min-w-0 flex-1 items-center gap-2 bg-transparent px-0 py-0 text-left shadow-none min-h-0"
        >
          <span className="inline-flex items-center gap-1.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-black" style={PILL}>
            <span aria-hidden="true">{expired ? '⏳' : '🎁'}</span>
            {label}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-bold sm:text-[13px]">{message}</span>
          <span className="hidden shrink-0 rounded-full px-2.5 py-0.5 text-xs font-black sm:inline" style={PILL}>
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
