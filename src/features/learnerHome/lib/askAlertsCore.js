/**
 * askAlertsCore — may Home ask this learner, once, to allow notifications on
 * this phone, and what may it promise? (AskAlertsSheet, Android app only.)
 *
 * The owner's rule (2026-12-24): after two days of studying, on Home, with
 * nothing in the way, once for each account on each phone. Never in set-up.
 * No React, no Firebase, no clock: test:ask-alerts.
 */
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs.js'
import { resolveLearnerAccess } from '../../../utils/guardianConsent.js'

export const ASKED_KEY_PREFIX = 'zx.alertsAsked.v1:'

/** Spelling Bee is open to this grade only (functions/spellingBee/beeWords.js). */
const SPELLING_BEE_GRADE = 7

/**
 * Has the learner studied on two different Lusaka days? Read off learnerStats:
 * a streak that ever reached 2, or two days among the last day studied and the
 * days that earned XP (two days a week apart never make a streak).
 */
export function studiedOnTwoDays(stats) {
  if (!stats) return false
  if (Number(stats.longestStreak) >= 2 || Number(stats.currentStreak) >= 2) return true
  const days = new Set()
  if (stats.lastActivityDate) days.add(stats.lastActivityDate)
  for (const p of Array.isArray(stats.processedAttempts) ? stats.processedAttempts : []) {
    const at = Number(p?.recordedAt)
    if (at > 0 && Number.isFinite(at)) days.add(lusakaDayString(new Date(at)))
  }
  return days.size >= 2
}

/**
 * The account's side of the question. A learner whose guardian has not said yes,
 * or said no, is not asked: the senders do not check approval, and Home is
 * already showing that learner another question. One who turned notifications or
 * study reminders off in Settings has answered.
 */
export function accountMayBeAsked(profile, { studiedTwoDays = false, asked = false } = {}) {
  if (asked || !studiedTwoDays || profile?.role !== 'learner') return false
  if (resolveLearnerAccess(profile).limited) return false
  const prefs = normalizeNotificationPrefs(profile.notificationPrefs)
  return prefs.master && prefs.channels.push && prefs.categories.learning
}

/** The phone's side: it can show notifications and has not been answered. */
export function phoneMayBeAsked({ native = false, supported = null, permission = null } = {}) {
  return native && supported === true && permission === 'default'
}

/**
 * Is Home free of anything else? One thing in the way is enough to wait.
 *
 * @param {{fresh?: boolean, streakNote?: boolean, popupOpen?: boolean,
 *   popupWaiting?: boolean, ringOffered?: boolean, budgetAllows?: boolean,
 *   consentAnswered?: boolean, visible?: boolean}} now
 *   `ringOffered`: My timetable asked its own "Turn on ringing" on this visit.
 */
export function homeIsQuiet(now = {}) {
  return now.fresh === true && now.consentAnswered === true && now.visible !== false &&
    now.budgetAllows === true && !now.streakNote && !now.popupOpen &&
    !now.popupWaiting && !now.ringOffered
}

/**
 * What the phone would show, each line true for this learner today:
 *   • dailyStreakReminders (functions/dailyReminders.js), 16:00
 *   • weeklyRevisionReminder (functions/notifications/reminderCrons.js), Sunday 17:00
 *   • spelling_bee_invite / _result (functions/spellingBee), Grade 7, unless a
 *     guardian switched challenges off
 *
 * @returns {{kind: 'daily'|'weekly'|'bee', title: string, text: string}[]}
 */
export function alertLines(profile) {
  const lines = [
    { kind: 'daily', title: 'About 4 in the afternoon', text: 'If you studied yesterday and not yet today' },
    { kind: 'weekly', title: 'Sundays', text: 'Time to revise, in a week when you have studied' },
  ]
  if (Number(profile?.grade) === SPELLING_BEE_GRADE && profile?.guardianControls?.challenges !== false) {
    lines.push({ kind: 'bee', title: 'Spelling Bee', text: 'When a learner challenges you, and when the result is in' })
  }
  return lines
}
