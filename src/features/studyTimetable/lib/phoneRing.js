/**
 * The Android app's ringing study reminders — the web side of the native
 * ZedStudyReminders plugin (android/…/StudyRemindersPlugin.java).
 *
 * Every function is a quiet no-op on the website and in an older app build
 * that has no such plugin: `phoneRingAvailable()` is false there and nothing
 * else on the page changes.
 */
import { nativePlugin } from '../../../utils/runtime.js'
import { phoneReminderSignature } from './phoneReminders.js'

const PLUGIN = 'ZedStudyReminders'

// What was last handed to the phone in this app session ('' = nothing yet).
// Each app start hands the list over once more, which also mends alarms that
// Android dropped (a force-stop clears them).
let lastSignature = ''

function plugin() {
  return nativePlugin(PLUGIN)
}

export function phoneRingAvailable() {
  return Boolean(plugin())
}

/** { notifications: 'granted'|'denied'|'prompt', onTime, onTimeSetting, count } or null. */
export async function phoneRingStatus() {
  const p = plugin()
  if (!p) return null
  try { return await p.getStatus() } catch { return null }
}

/** Ask for notification permission where Android asks (13+); returns the status. */
export async function askPhoneNotifications() {
  const p = plugin()
  if (!p) return null
  try { return await p.requestNotifications() } catch { return null }
}

/** Keep `list` (lib/phoneReminders) on the phone, unless it is already there. */
export async function syncPhoneReminders(list) {
  const p = plugin()
  if (!p) return null
  const sig = `set:${phoneReminderSignature(list)}`
  if (sig === lastSignature) return null
  lastSignature = sig
  try {
    return await p.setReminders({ reminders: list })
  } catch {
    lastSignature = ''
    return null
  }
}

/** Forget every phone reminder (switched off, signed out). */
export async function clearPhoneReminders() {
  const p = plugin()
  if (!p || lastSignature === 'clear') return null
  lastSignature = 'clear'
  try {
    return await p.clearReminders()
  } catch {
    lastSignature = ''
    return null
  }
}

export async function openOnTimeSettings() {
  const p = plugin()
  if (!p) return
  try { await p.openOnTimeSettings() } catch { /* the settings page could not open */ }
}

export async function openPhoneNotificationSettings() {
  const p = plugin()
  if (!p) return
  try { await p.openNotificationSettings() } catch { /* the settings page could not open */ }
}

/**
 * Call `onPath(path)` when the learner taps a ringing reminder. The tap that
 * started the app is kept by the phone until this listens. Returns a function
 * that stops listening.
 */
export function onPhoneReminderTap(onPath) {
  const p = plugin()
  if (!p || typeof p.addListener !== 'function') return () => {}
  let handle = null
  let stopped = false
  Promise.resolve(p.addListener('reminderTapped', (data) => {
    const path = data && typeof data.path === 'string' ? data.path : ''
    if (/^\/subjects\/[a-z0-9_-]+$/.test(path)) onPath(path)
  })).then((h) => {
    handle = h
    if (stopped && h && typeof h.remove === 'function') h.remove()
  }).catch(() => {})
  return () => {
    stopped = true
    if (handle && typeof handle.remove === 'function') handle.remove()
  }
}

/** For tests: forget what was handed over. */
export function resetPhoneRingForTests() {
  lastSignature = ''
}
