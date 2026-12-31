import { Suspense, lazy, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useTeacherUsage, TOOL_TO_FEATURE, FEATURE_LABELS } from '../../../hooks/useTeacherUsage'
import { openFeatureKeys } from '../../../services/entitlements/openTeacherTools'
import { resolveUsageReminder } from '../lib/usageReminderLogic'
import { limitKey, markPopupShown } from '../lib/usageLimitPopup'
import { capture } from '../../../utils/analytics'
import { isStarterOffered, starterPapersText } from '../../../engines/payment-engine/teacherPlans'

const UsageLimitPopup = lazy(() => import('./UsageLimitPopup'))

// UsageReminderBanner — the SOFT reminder shown before a teacher hits a
// limit (~80% of an allowance used), so the contextual paywall never arrives
// as a surprise. It never blocks the studio: a slim dismissible strip, with
// "View plans" where a higher plan raises that limit. The first time a limit
// gets near, UsageLimitPopup says the same in a pop-up, once. Dismissal sticks
// for the rest of the day on this device (per scope, in localStorage), because
// in sessionStorage it came back in every new tab. A different limit (another
// scope) may still appear.
//
// Mounted on the teacher dashboard (no tool prop → scans every metered
// feature) and above each gated studio via StudioGate (tool prop → that
// studio's allowance first, then the daily cap).

const DISMISS_PREFIX = 'zedexams.usageReminder.dismissed.'

// The device's own calendar day, e.g. "2026-12-24".
function dayKey(d = new Date()) {
  const two = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

function isDismissed(scope) {
  try {
    return localStorage.getItem(DISMISS_PREFIX + scope) === dayKey()
  } catch {
    return false
  }
}

export default function UsageReminderBanner({ tool = null, className = '' }) {
  const { currentUser, userProfile } = useAuth()
  const { data } = useTeacherUsage(currentUser?.uid)
  const navigate = useNavigate()
  // Local bump so dismissing re-renders without a storage listener.
  const [, setDismissTick] = useState(0)
  const shownScopeRef = useRef('')

  // A studio that makes nothing with AI (timetable, forecast, mark schedule)
  // spends no allowance, so it has nothing to warn about.
  const feature = tool ? TOOL_TO_FEATURE[tool] || null : null
  const reminder = tool && !feature
    ? null
    : resolveUsageReminder(data, {
      feature,
      labels: FEATURE_LABELS,
      tools: TOOL_TO_FEATURE,
      features: openFeatureKeys(TOOL_TO_FEATURE),
    })

  if (!reminder || isDismissed(reminder.scope)) return null
  const popupKey = limitKey(currentUser?.uid, reminder, { total: data.total })

  // One "shown" event per scope per mount.
  if (shownScopeRef.current !== reminder.scope) {
    shownScopeRef.current = reminder.scope
    capture('usage_reminder_shown', { scope: reminder.scope, tool, remaining: reminder.remaining })
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_PREFIX + reminder.scope, dayKey())
    } catch {
      /* private mode — dismissal just won't persist */
    }
    markPopupShown(popupKey) // they have read it here
    capture('usage_reminder_dismissed', { scope: reminder.scope, tool })
    setDismissTick((n) => n + 1)
  }

  // A teacher who has not had the Free starter can start it from here; it opens
  // My Subscription, where its card's confirm step starts it on a tap.
  const starterOffered = isStarterOffered(userProfile)

  function openStarter() {
    capture('usage_reminder_start_trial', { scope: reminder.scope, tool })
    navigate('/teacher/subscription')
  }

  function viewPlans() {
    capture('usage_reminder_view_plans', { scope: reminder.scope, tool })
    navigate('/pricing')
  }

  return (
    <div
      role="status"
      className={`mx-auto flex w-full max-w-4xl flex-wrap items-center gap-3 rounded-2xl border border-line bg-accent-tint px-4 py-3 ${className}`}
    >
      <span className="text-xl" aria-hidden="true">⚡</span>
      <div className="min-w-0 flex-1 basis-[70%] sm:basis-0">
        <p className="text-sm font-black text-slate-900">{reminder.title}</p>
        <p className="text-xs text-gray-600">{reminder.body}</p>
        {starterOffered && (
          <p className="mt-0.5 text-xs font-bold text-gray-700">
            Or make {starterPapersText()} free first.
          </p>
        )}
      </div>
      <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 sm:w-auto">
        {starterOffered && (
          <button
            type="button"
            onClick={openStarter}
            className="rounded-xl bg-accent px-3.5 py-2 text-sm font-bold text-on-accent transition-colors hover:bg-accent-deep"
          >
            Start free
          </button>
        )}
        {reminder.upgrade && (
          <button
            type="button"
            onClick={viewPlans}
            className="rounded-xl border border-accent bg-white px-3.5 py-2 text-sm font-bold text-accent-text transition-colors hover:bg-accent-tint"
          >
            View plans
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss reminder"
          className="grid h-9 w-9 place-items-center rounded-full text-gray-400 transition-colors hover:bg-accent-tint hover:text-gray-700"
        >
          ✕
        </button>
      </div>
      <Suspense fallback={null}>
        <UsageLimitPopup
          reminder={reminder}
          limitKey={popupKey}
          paying={data.plan === 'pro' || data.plan === 'max'}
        />
      </Suspense>
    </div>
  )
}
