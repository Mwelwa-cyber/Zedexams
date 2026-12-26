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

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useSettingsSave } from '../components/SaveContext'
import { LinkRow, Panel, Section, Toggle, Note } from '../components/ui'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { isNativePlatform } from '../../../utils/runtime'
import { pushProblem, pushShownOn } from '../lib/pushHelp'
import { requestPushPermission } from '../../../services/notifications/fcm'
import { canOpenPhoneSettings, openPhoneNotificationSettings } from '../../../services/notifications/phoneNotifications'
import usePushStatus from '../../../hooks/usePushStatus'
import { timetableRingsHere } from '../../studyTimetable'

// The learner-facing categories, in the words the Settings index uses.
// Payments, account and system notices are critical (always delivered in-app)
// and lesson plans are a teacher category, so none of them is offered here.
const LEARNER_CATEGORIES = Object.freeze([
  { key: 'learning', title: 'Study reminders', hint: 'Daily practice and your streak' },
  { key: 'announcements', title: 'App news', hint: 'New features and updates' },
])

export default function NotificationsPanel({ section, pushToast }) {
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const { commit, profile, readProfile } = useSettingsSave()

  const prefs = normalizeNotificationPrefs(profile?.notificationPrefs)

  // Until the device has answered (null) the switch waits.
  const { supported, permission, setStatus, recheck } = usePushStatus(currentUser?.uid)
  const native = isNativePlatform()
  const blocked = permission === 'denied'
  const pushUnsupported = supported === false

  // Commit a whole normalized copy so no other key is ever dropped.
  const save = (mutate) => {
    const next = normalizeNotificationPrefs(readProfile().notificationPrefs)
    mutate(next)
    commit({ notificationPrefs: next })
  }

  const setChannel = (key, value) => save((next) => { next.channels[key] = value })
  const setCategory = (key, value) => save((next) => { next.categories[key] = value })

  // The switch moves at the tap; the device's answer settles it. Nothing is
  // saved until the device says yes: a refusal here must not turn off the
  // alerts on the learner's other phone, nor read as "All changes saved".
  const [asking, setAsking] = useState(false)
  const onPushToggle = async (value) => {
    if (!value) { setChannel('push', false); return }
    setAsking(true)
    const result = await requestPushPermission(currentUser?.uid).catch(() => 'error')
    const now = await recheck()
    // Allowed but not connected ('error') is off on this device too.
    if (result === 'error') setStatus({ ...now, permission: 'error' })
    setAsking(false)
    if (result === 'granted') {
      if (!readProfile().notificationPrefs?.channels?.push) setChannel('push', true)
      pushToast?.('success', 'Push notifications enabled on this device.')
    } else {
      pushToast?.('error', pushProblem(result || 'error', { native }))
    }
  }

  return (
    <Panel section={section}>
      <Note tone="accent">Your notification choices sync across every device you sign in on.</Note>

      <Section title="Channels" hint="Where should we reach you?">
        <Toggle
          title="Push notifications"
          hint={
            pushUnsupported ? 'Not available on this device.'
              : blocked ? (native ? 'Turned off in your phone settings.' : 'Blocked. Allow notifications in your browser settings.')
                : 'Alerts on this device, even when the app is closed.'
          }
          checked={asking || pushShownOn(prefs.channels.push, permission)}
          onChange={onPushToggle}
          disabled={supported !== true}
        />
        {blocked && canOpenPhoneSettings() && (
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={openPhoneNotificationSettings}>Open phone settings</button>
        )}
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

      {/* The phone rings these by itself: the switches here do not touch them. */}
      {timetableRingsHere() && !blocked && (
        <Section title="My timetable">
          <LinkRow
            title="My timetable rings on this phone"
            hint="Turn ringing on or off in My timetable."
            onClick={() => navigate('/study-timetable')}
          />
        </Section>
      )}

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
