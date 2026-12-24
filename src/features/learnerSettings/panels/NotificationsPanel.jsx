// Notifications panel — /settings/notifications.
//
// Reads and writes `users.notificationPrefs`, the one field the server's
// notification gate reads (functions/notifications/notificationPrefsCore.js),
// through the same normalizer the Settings index uses. This screen used to
// keep a parallel `learnerSettings.notifications` object — twenty per-item
// switches and an SMS channel — that nothing on the server read, so every
// switch here changed nothing. Only switches with a sender behind them remain.
//
// Turning Push on asks the OS for permission and registers an FCM token on
// this device; a channel that is "on" with no token has nowhere to deliver.

import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useSettingsSave } from '../components/SaveContext'
import { Panel, Section, Toggle, Note } from '../components/ui'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { isNativePlatform } from '../../../utils/runtime'
import { pushProblem, pushShownOn } from '../lib/pushHelp'
import { isPushSupported, pushPermission, requestPushPermission } from '../../../services/notifications/fcm'

// The learner-facing categories, in the words the Settings index uses.
// Payments, account and system notices are critical (always delivered in-app)
// and lesson plans are a teacher category, so none of them is offered here.
const LEARNER_CATEGORIES = Object.freeze([
  { key: 'learning', title: 'Study reminders', hint: 'Daily practice and your streak' },
  { key: 'assessments', title: 'Exam reminders', hint: 'Alerts as your exams get near' },
  { key: 'announcements', title: 'App news', hint: 'New features and updates' },
])

export default function NotificationsPanel({ section, pushToast }) {
  const { currentUser } = useAuth()
  const { commit, profile, readProfile } = useSettingsSave()

  const prefs = normalizeNotificationPrefs(profile?.notificationPrefs)

  // Both checks answer later (they return promises), so until they do the
  // device's answer is unknown (null) and the switch waits.
  const [device, setDevice] = useState({ supported: null, permission: null })
  const checkDevice = useCallback(async () => {
    const supported = await Promise.resolve(isPushSupported()).catch(() => false)
    const permission = await Promise.resolve(pushPermission()).catch(() => null)
    return { supported: Boolean(supported), permission }
  }, [])
  useEffect(() => {
    let stale = false
    const check = async () => {
      const answer = await checkDevice()
      if (!stale) setDevice(answer)
    }
    check()
    return () => { stale = true }
  }, [checkDevice])
  const pushUnsupported = device.supported === false

  // Commit a whole normalized copy so no other key is ever dropped.
  const save = (mutate) => {
    const next = normalizeNotificationPrefs(readProfile().notificationPrefs)
    mutate(next)
    commit({ notificationPrefs: next })
  }

  const setChannel = (key, value) => save((next) => { next.channels[key] = value })
  const setCategory = (key, value) => save((next) => { next.categories[key] = value })

  // The switch moves at the tap; the device's answer settles it.
  const [asking, setAsking] = useState(false)
  const onPushToggle = async (value) => {
    const before = prefs.channels.push
    setChannel('push', value)
    if (!value) return
    setAsking(true)
    let failed
    try {
      const result = await requestPushPermission(currentUser?.uid)
      if (result === 'granted') {
        pushToast?.('success', 'Push notifications enabled on this device.')
        return
      }
      failed = result || 'error'
    } catch {
      failed = 'error'
    } finally {
      const now = await checkDevice()
      // Allowed but not connected ('error') is off on this device too.
      setDevice(failed === 'error' ? { ...now, permission: 'error' } : now)
      setAsking(false)
    }
    // This device said no; the choice stays as it was, or the alerts on the
    // learner's other phone would stop too.
    setChannel('push', before)
    pushToast?.('error', pushProblem(failed, { native: isNativePlatform() }))
  }

  return (
    <Panel section={section}>
      <Note tone="accent">Your notification choices sync across every device you sign in on.</Note>

      <Section title="Channels" hint="Where should we reach you?">
        <Toggle
          title="Push notifications"
          hint={
            pushUnsupported ? 'Not available on this device.'
              : device.permission === 'denied' ? `Blocked. Allow notifications in your ${isNativePlatform() ? 'phone' : 'browser'} settings.`
                : 'Alerts on this device, even when the app is closed.'
          }
          checked={asking || pushShownOn(prefs.channels.push, device.permission)}
          onChange={onPushToggle}
          disabled={device.supported !== true}
        />
        {pushUnsupported && (
          <Note>This device or browser doesn't support push notifications. Email still works.</Note>
        )}
        <Toggle
          title="Email"
          hint="Reminders and receipts to your inbox."
          checked={prefs.channels.email}
          onChange={(v) => setChannel('email', v)}
        />
      </Section>

      <Section title="What to hear about">
        {LEARNER_CATEGORIES.map((c) => (
          <Toggle
            key={c.key}
            title={c.title}
            hint={c.hint}
            checked={prefs.categories[c.key]}
            onChange={(v) => setCategory(c.key, v)}
          />
        ))}
      </Section>

      <Section title="Quiet hours" hint={`No alerts ${prefs.quietHours.start} – ${prefs.quietHours.end}`}>
        <Toggle
          title="Quiet hours"
          checked={prefs.quietHours.enabled}
          onChange={(v) => save((next) => { next.quietHours.enabled = v })}
        />
      </Section>
    </Panel>
  )
}
