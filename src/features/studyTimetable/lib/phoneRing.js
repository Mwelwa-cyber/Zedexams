/**
 * The Android app's ringing study reminders — the web side of the native
 * ZedStudyReminders plugin (android/…/StudyRemindersPlugin.java).
 *
 * Every function is a quiet no-op on the website and in an older app build
 * that has no such plugin: `phoneRingAvailable()` is false there and nothing
 * else on the page changes.
 */
import { nativePlugin } from '../../../utils/runtime.js'
import { inAppLink } from '../../../shared/utils/appLink.js'
import { phoneReminderSignature } from './phoneReminders.js'
import { readReminderPrefs, writeReminderPrefs } from './reminderPrefs.js'
import { askPhoneNotifications, openOnTimeSettings, phoneStatus } from '../../../services/notifications/phoneNotifications.js'
import { readString, writeString } from '../../../shared/utils/safeStorage.js'

const PLUGIN = 'ZedStudyReminders'

// What was last handed to the phone in this app session ('' = nothing yet).
// Each app start hands the list over once more, which also mends alarms that
// Android dropped (a force-stop clears them).
let lastSignature = ''
let offeredThisVisit = false

function plugin() {
  return nativePlugin(PLUGIN)
}

export function phoneRingAvailable() {
  return Boolean(plugin())
}

/** Does this phone ring the timetable, as far as the learner's choice goes? */
export function timetableRingsHere() {
  const prefs = readReminderPrefs()
  return phoneRingAvailable() && prefs.on && prefs.ring
}

/** Does the phone let a reminder ring? Null: it has not said. */
export function phoneAllowsRing(status) {
  if (!status) return null
  return status.notifications === 'granted' && status.ringOn !== false
}

/**
 * The learner asked this phone to ring. Asks for the phone's permission where
 * it is still needed, and saves the choice only when the phone will ring.
 */
export async function turnOnRinging() {
  offeredThisVisit = true
  let status = await phoneStatus()
  if (status && status.notifications !== 'granted') status = await askPhoneNotifications()
  const on = phoneAllowsRing(status) === true
  if (on) {
    writeReminderPrefs({ ...readReminderPrefs(), on: true, ring: true })
    // Without "Alarms & reminders" (off by default for new installs on
    // Android 14) Android may hold a reminder back by up to an hour. The
    // learner has just asked for ringing, so take them to that one switch
    // now rather than leave it to a row they may not read.
    if (status.onTimeSetting && status.onTime === false) openOnTimeSettings()
  }
  return { on, status }
}

const OFFERED_KEY = 'zs:tt:ring-offered'

/** Offer ringing once on this phone: after the first timetable is saved. */
export function takeRingOffer() {
  const prefs = readReminderPrefs()
  if (!phoneRingAvailable() || !prefs.on || prefs.ring || readString(OFFERED_KEY)) return false
  writeString(OFFERED_KEY, '1')
  offeredThisVisit = true
  return true
}

/** Was the learner asked about ringing since the app was opened? One such question a visit. */
export const ringWasOffered = () => offeredThisVisit

/**
 * Keep `list` (lib/phoneReminders) on the phone for `owner`, the account it
 * belongs to, unless it is already there.
 */
export async function syncPhoneReminders(list, owner = '') {
  const p = plugin()
  if (!p) return null
  const sig = `set:${owner}:${phoneReminderSignature(list)}`
  if (sig === lastSignature) return null
  lastSignature = sig
  try {
    return await p.setReminders({ reminders: list, owner })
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

// A reminder opens its subject or topic; the Focus room's alarm opens the room.
const REMINDER_PAGES = /^\/(?:subjects\/[a-z0-9_-]+|study-topic\?.+|focus)$/

/**
 * Call `onTap({ path, owner })` when a ringing reminder is tapped. The tap that
 * started the app is kept by the phone until this listens. `owner` is the
 * account the reminder was set for ('' from an older list). Returns a function
 * that stops listening.
 */
export function onPhoneReminderTap(onTap) {
  const p = plugin()
  if (!p || typeof p.addListener !== 'function') return () => {}
  let handle = null
  let stopped = false
  Promise.resolve(p.addListener('reminderTapped', (data) => {
    const path = inAppLink(data?.path)
    if (path && REMINDER_PAGES.test(path) && !stopped) onTap({ path, owner: typeof data.owner === 'string' ? data.owner : '' })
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
  offeredThisVisit = false
}
