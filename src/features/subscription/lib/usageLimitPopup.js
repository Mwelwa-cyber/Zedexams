/**
 * usageLimitPopup — when the "nearly used" pop-up has had its turn.
 *
 * It shows once for each limit: once a month for a tool's allowance, once a day
 * for the day's, once ever for the Free starter (which never starts again). A
 * new plan has a new limit, so it may show again. Pure but for this device's
 * own record, kept as planEndingReminder keeps its own.
 */
import { markShown, wasShown } from './planEndingReminder'

const SHOWN_KEY = 'zedexams.usageLimitPopup.shown'

/** The one limit a reminder is about. The meter counts by UTC day and month. */
export function limitKey(uid, reminder, { total = false, now = new Date() } = {}) {
  const day = now.toISOString().slice(0, 10)
  const period = total ? 'starter' : reminder.kind === 'daily' ? day : day.slice(0, 7)
  return `${uid}:${reminder.scope}:${period}:${reminder.cap}`
}

export const popupHadItsTurn = (key) => wasShown(key, SHOWN_KEY)
export const markPopupShown = (key) => markShown(key, SHOWN_KEY)
