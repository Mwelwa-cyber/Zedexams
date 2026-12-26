/**
 * The phone's own answer to "may ZedExams show notifications?", and the way to
 * the screen where that is changed. Android app only.
 *
 * It comes from the study reminders plugin, which asks Android itself. The push
 * plugin does not on Android 12 and older: it always says "granted" there, also
 * when notifications were turned off in the phone's settings.
 *
 * No Firebase here: My timetable and the Focus room read it too.
 */
import { nativePlugin } from '../../utils/runtime.js'

const plugin = () => nativePlugin('ZedStudyReminders')

/**
 * { notifications: 'granted'|'denied'|'prompt', ringOn, focusOn, onTime, onTimeSetting }
 * or null when the phone cannot say. `ringOn` / `focusOn` false: the learner
 * turned off only that kind of notification. `onTime` false: Android may ring late until
 * "Alarms & reminders" is allowed.
 */
export async function phoneStatus() {
  const p = plugin()
  if (!p || typeof p.getStatus !== 'function') return null
  try { return (await p.getStatus()) || null } catch { return null }
}

/** 'granted' | 'denied' | 'prompt', or null when the phone cannot say. */
export async function phoneNotificationState() {
  return (await phoneStatus())?.notifications || null
}

/** Ask for the phone's permission where Android asks (13+); returns the status. */
export async function askPhoneNotifications() {
  const p = plugin()
  if (!p) return null
  try { return await p.requestNotifications() } catch { return null }
}

/** The phone's "Alarms & reminders" page for ZedExams. */
export async function openOnTimeSettings() {
  const p = plugin()
  if (!p) return
  try { await p.openOnTimeSettings() } catch { /* the settings page could not open */ }
}

export function canOpenPhoneSettings() {
  return typeof plugin()?.openNotificationSettings === 'function'
}

/** Open ZedExams' notification settings on the phone. */
export async function openPhoneNotificationSettings() {
  const p = plugin()
  if (!p) return
  try { await p.openNotificationSettings() } catch { /* the settings page could not open */ }
}

// ── One alarm for the Focus room ────────────────────────────────────────────

/** Can this app build ring at the end of a Focus room phase? */
export function phoneCanRingOnce() {
  return typeof plugin()?.setFocusAlarm === 'function'
}

/** Ring once at `at` (ms), for `owner`. True when the phone will really ring. */
export async function setPhoneFocusAlarm({ at, text, owner }) {
  if (!phoneCanRingOnce()) return false
  try {
    const status = await plugin().setFocusAlarm({ at: Math.round(at), text, owner })
    return Boolean(status?.set) && status.notifications === 'granted' && status.focusOn !== false
  } catch { return false }
}

export async function clearPhoneFocusAlarm() {
  if (!phoneCanRingOnce()) return
  try { await plugin().clearFocusAlarm() } catch { /* nothing to take away */ }
}
