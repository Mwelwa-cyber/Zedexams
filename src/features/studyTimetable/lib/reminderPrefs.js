/**
 * My timetable reminders — what the learner chose, and which reminders have
 * already gone off today. Both live on this device only; nothing is sent to
 * the server and no reminder is ever sent from one.
 *
 *   zs:tt:reminders  { on, notify }  on: the in-app sound and card (default
 *                    on); notify: also a browser notification when the page
 *                    is in the background (default off, and turned on only
 *                    after the browser grants permission); ring: in the
 *                    Android app, the phone itself rings at each slot, even
 *                    with ZedExams closed (default off, and turned on only
 *                    after notifications are allowed; lib/phoneRing)
 *   zs:tt:fired      { day, keys }   today's announced reminders, so each
 *                    slot is announced once per day
 */
import { readJson, writeJson } from '../../../shared/utils/safeStorage.js'

export const REMINDER_PREFS_KEY = 'zs:tt:reminders'
export const FIRED_KEY = 'zs:tt:fired'
/**
 * Fired on this window when the learner changes their timetable or reminders.
 * Its detail is `{ uid, timetable }` as a save starts, `{ prefs: true }` for the
 * reminder choices, or null: read the timetable again.
 */
export const TIMETABLE_CHANGE_EVENT = 'zs:timetable-change'

export function normalizePrefs(raw) {
  return { on: raw?.on !== false, notify: raw?.notify === true, ring: raw?.ring === true }
}

export function readReminderPrefs() {
  return normalizePrefs(readJson(REMINDER_PREFS_KEY, null))
}

export function writeReminderPrefs(prefs) {
  const next = normalizePrefs(prefs)
  writeJson(REMINDER_PREFS_KEY, next)
  announceTimetableChange({ prefs: true })
  return next
}

/** Today's announced keys; a list from another day reads empty. */
export function firedToday(stored, dayKey) {
  if (!stored || stored.day !== dayKey || !Array.isArray(stored.keys)) return []
  return stored.keys.filter((k) => typeof k === 'string').slice(-50)
}

export function readFired(dayKey) {
  return firedToday(readJson(FIRED_KEY, null), dayKey)
}

export function markFired(dayKey, key) {
  const keys = [...readFired(dayKey).filter((k) => k !== key), key].slice(-50)
  writeJson(FIRED_KEY, { day: dayKey, keys })
  return keys
}

export function announceTimetableChange(detail = null) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  try { window.dispatchEvent(new CustomEvent(TIMETABLE_CHANGE_EVENT, { detail })) } catch { /* old browser */ }
}
