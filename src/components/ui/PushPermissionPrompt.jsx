import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../shared/components/Toast'
import { requestPushPermission } from '../../services/notifications/fcm'
import usePushStatus from '../../hooks/usePushStatus'
import { isNativePlatform } from '../../utils/runtime'
import './PushPermissionPrompt.css'

// Per-variant "already asked here" flag so dismissing on one surface doesn't
// suppress the other (a shared account is one role in practice, but keeping the
// keys separate is harmless and future-proof).
const SEEN_KEY = {
  learner: 'zedexams:push-asked',
  teacher: 'zedexams:push-asked-teacher',
  admin: 'zedexams:push-asked-admin',
}

// Copy per audience. Learners get the streak-reminder framing; teachers get the
// "your generated work is ready / learners submitted" framing.
const COPY = {
  learner: {
    label: 'Daily reminders opt-in',
    icon: '🔔',
    title: 'Want a friendly daily nudge?',
    body: (streak) =>
      `Blop can remind you each day to keep your ${streak}-day streak alive. You can turn this off any time.`,
    accept: 'Yes, remind me',
  },
  teacher: {
    label: 'Notifications opt-in',
    icon: '🔔',
    title: 'Get notified on this device',
    body: () =>
      "We'll ping you when your generated materials are ready and with important updates about your account. Turn it off any time.",
    accept: 'Enable notifications',
  },
  admin: {
    label: 'Admin notifications opt-in',
    icon: '🔔',
    title: 'Get admin alerts on this device',
    body: () =>
      "We'll ping you when someone reports a problem or suggests a feature, when a payment comes in or fails, and when new learners and teachers join. Turn it off any time.",
    accept: 'Enable notifications',
  },
}

/**
 * Opt-in card for push notifications (audit A5.1).
 *
 * Browsers permanently remember a denied permission, so this prompt fires at
 * most ONCE per user per surface — only when:
 *   - the platform supports push (rules out Safari < 16.4; on Capacitor it uses
 *     the native plugin),
 *   - permission is still 'default' (never asked),
 *   - the per-variant localStorage "asked" flag is unset, and
 *   - (learner variant only) the learner has a streak ≥ 1 — a light intent
 *     signal so we ask engaged learners, including newer ones, without popping
 *     on a brand-new account's very first paint.
 *
 * `variant` selects learner, teacher or admin copy; `streak` is only read for the
 * learner variant. The card is dismissible without asking ("Not now" sets the
 * seen flag). On accept it reports honest feedback: success only when a token
 * actually mints (requestPushPermission returns 'granted'), otherwise a
 * "couldn't enable" toast — mirroring the settings panels.
 */
export default function PushPermissionPrompt({ streak = 0, variant = 'learner' }) {
  const { currentUser } = useAuth()
  const toast = useToast()
  const copy = COPY[variant] || COPY.learner
  const seenKey = SEEN_KEY[variant] || SEEN_KEY.learner

  const { supported, permission } = usePushStatus(currentUser?.uid)
  const [busy, setBusy] = useState(false)
  // Answered on this surface now, without waiting for storage.
  const [answered, setAnswered] = useState(false)
  let seen = false
  try { seen = localStorage.getItem(seenKey) === 'shown' } catch { /* private mode */ }
  // Hidden until the device has answered, so the card never flashes. While it
  // is asking, the card stays put although the permission has already changed.
  const shouldShow = Boolean(currentUser) && !answered && !seen
    && (busy || (supported === true && permission === 'default'))
    && (variant !== 'learner' || streak >= 1)

  if (!shouldShow) return null

  function markSeen() {
    try { localStorage.setItem(seenKey, 'shown') } catch { /* private mode */ }
    setAnswered(true)
  }

  async function handleAccept() {
    setBusy(true)
    try {
      const result = await requestPushPermission(currentUser?.uid)
      if (result === 'granted') {
        toast.success('Notifications enabled on this device.')
      } else if (result === 'denied') {
        toast.error(`Notifications were blocked. You can allow them in your ${isNativePlatform() ? 'phone' : 'browser'} settings.`)
      } else {
        // 'error' (granted but no token) / 'unsupported' — permission wasn't the
        // blocker, so don't tell them to change settings.
        toast.error("Couldn't enable notifications on this device right now.")
      }
    } finally {
      setBusy(false)
      markSeen()
    }
  }

  return (
    <section
      role="region"
      aria-label={copy.label}
      className="push-optin theme-card theme-border rounded-radius-md border p-4 shadow-elev-sm flex flex-col sm:flex-row items-start sm:items-center gap-3"
    >
      <div className="flex-1 min-w-0">
        <p className="theme-text font-black text-sm flex items-center gap-2">
          <span aria-hidden="true">{copy.icon}</span>
          {copy.title}
        </p>
        <p className="theme-text-muted text-xs mt-1 leading-snug">
          {copy.body(streak)}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={markSeen}
          disabled={busy}
          className="push-optin-btn push-optin-btn--secondary rounded-full border-2 theme-border theme-text-muted bg-transparent px-3 py-1.5 text-xs font-bold hover:theme-bg-subtle hover:theme-text disabled:opacity-50"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={handleAccept}
          disabled={busy}
          className="push-optin-btn push-optin-btn--primary theme-accent-fill theme-on-accent rounded-full px-3 py-1.5 text-xs font-bold shadow-sm hover:opacity-90 disabled:opacity-50"
        >
          {busy ? 'Asking…' : copy.accept}
        </button>
      </div>
    </section>
  )
}
