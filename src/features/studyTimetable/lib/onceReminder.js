/**
 * A reminder for one day, that a learner asked for at the end of a guided lesson
 * ("Remind me tomorrow at 16:00"). My timetable's reminders come back every
 * week; this one shows once and is gone.
 *
 * Kept on this device only, with its owner. Nothing is sent from the server and
 * the phone does not ring for it: components/OnceReminder.jsx shows it while
 * ZedExams is open, from its time until the end of that day.
 */
import { readJson, removeKey, writeJson } from '../../../shared/utils/safeStorage.js'
import { lusakaDayString, lusakaParts } from '../../../shared/utils/lusakaWeek.js'

export const ONCE_REMINDER_KEY = 'zs:tt:once'
const A_DAY = 24 * 60 * 60 * 1000

const minutesNow = (now) => { const p = lusakaParts(now); return p.hour * 60 + p.minute }

/** When `{ day: 'today'|'tomorrow', time: '16:00' }` is, or null for a time that has passed. */
export function onceAt({ day, time }, now = new Date()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || '')
  if (!m) return null
  const minute = Number(m[1]) * 60 + Number(m[2])
  if (minute >= 24 * 60) return null
  if (day === 'today') return minute > minutesNow(now) ? { day: lusakaDayString(now), minute } : null
  return { day: lusakaDayString(new Date(now.getTime() + A_DAY)), minute }
}

/** Is this learner's reminder due? One from an earlier day is over. */
export function onceIsDue(once, uid, now = new Date()) {
  return Boolean(once && uid && once.uid === uid && once.day === lusakaDayString(now) && minutesNow(now) >= once.minute)
}

export const readOnce = () => readJson(ONCE_REMINDER_KEY, null)
export const clearOnce = () => removeKey(ONCE_REMINDER_KEY)

/** Sets the one reminder there is, or takes it away. False when the time has passed. */
export function setOnceReminder(uid, wanted, { text, path }, now = new Date()) {
  const at = wanted && uid ? onceAt(wanted, now) : null
  if (!at) { clearOnce(); return false }
  writeJson(ONCE_REMINDER_KEY, { uid, ...at, text, path })
  return true
}
