"use strict";

/**
 * practiceDayCore — when a learner finishes something, stamp the day on
 * users/{uid}.lastAttemptDate, the field the four learner reminder jobs look
 * for (dailyStreakReminders, dailyPracticeReminders, weeklyRevisionReminder,
 * inactiveLearnerReminder).
 *
 * Why this exists: the only code that wrote lastAttemptDate was the client's
 * attemptLimiter.checkAndConsumeAttempt, and no screen calls it any more. So
 * the field stayed at its sign-up value ("") and every reminder query found
 * nobody. Every finished quiz, note, game round and Daily Quiz already goes
 * through recordLearning, which moves learnerStats/{uid}.lastActivityDate to
 * the day. onLearnerStatsWritten watches that document, so it mirrors the day
 * here, server-side: it works for every client, the Android app included,
 * with no app update.
 *
 * The day written is the SERVER's Lusaka day, not the one the phone sent, so
 * a phone with a wrong clock cannot push a learner into or out of a reminder.
 * The phone's value only says "a new learning day was recorded".
 */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Did this learnerStats write record a NEW learning day?
 * @param {object|null} before learnerStats before the write
 * @param {object|null} after  learnerStats after the write
 * @return {boolean}
 */
function recordedNewLearningDay(before, after) {
  const day = after && after.lastActivityDate;
  if (typeof day !== "string" || !DAY_RE.test(day)) return false;
  const prev = before && before.lastActivityDate;
  return prev !== day;
}

/**
 * The patch for users/{uid}, or null when nothing should change.
 *
 * dailyAttempts goes back to 0 with a new day so that, if the attempt limiter
 * is ever used again, it does not read yesterday's count as today's.
 *
 * @param {object|null} userData users/{uid} data (null when there is none)
 * @param {string} todayKey      the server's Lusaka day, YYYY-MM-DD
 * @return {{lastAttemptDate: string, dailyAttempts: number}|null}
 */
function practiceDayPatch(userData, todayKey) {
  if (!userData || typeof todayKey !== "string" || !DAY_RE.test(todayKey)) return null;
  const current = userData.lastAttemptDate;
  if (typeof current === "string" && current >= todayKey) return null;
  return {lastAttemptDate: todayKey, dailyAttempts: 0};
}

module.exports = {recordedNewLearningDay, practiceDayPatch, DAY_RE};
