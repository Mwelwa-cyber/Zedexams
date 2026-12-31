/**
 * Tells the admins that the month's AI limit is nearly used, and again when it
 * is reached. Run by the functionErrorWatch schedule, so within five minutes.
 *
 * It used to be one part of the daily cost summary at 02:00. On 31 December
 * 2026 that mailed 94% in the night, and the limit was reached hours later with
 * nothing more said.
 *
 * aiLimitAlerts/{YYYY-MM} (admins may read it: "Needs you today" shows `level`)
 *   level                         null | "close" | "reached", as it is now
 *   closeToldUsd, reachedToldUsd  the limit each message was sent about
 *   refusedAt, refusedLimitUsd    written by aiCostTracking when it refuses a call
 *
 * Once a month for each level, and again only for a limit that was raised.
 */

const {sendOpsAlert} = require("../opsAlert");
const {TOLD_FIELD, decideAiLimitAlert, buildAiLimitAlert} = require("../aiBudgetAlertCore");

const COLLECTION = "aiLimitAlerts";

/**
 * @param {object} [deps]
 * @param {boolean} [deps.tell=true] false: only bring `level` up to date, for a
 *   caller without the mail secrets (setAiMonthlyLimit)
 * @return {Promise<string|null>} the level told about now, or null
 */
async function checkAiLimit(deps = {}) {
  const {getBudgetStatus, monthKeyUtc} = require("../aiCostTracking");
  const db = deps.db || require("firebase-admin/firestore").getFirestore();
  const now = deps.now ?? Date.now();
  const status = await (deps.getBudgetStatus || getBudgetStatus)();
  const month = status?.monthKey || monthKeyUtc();
  const ref = db.collection(COLLECTION).doc(month);
  const snap = await ref.get();
  const state = snap.exists ? snap.data() || {} : {};
  const {level, tell} = decideAiLimitAlert(state, status);

  if ((state.level || null) !== level) {
    await ref.set({level, limitUsd: status?.budgetUsd || 0, changedAt: now}, {merge: true});
  }
  if (!tell || deps.tell === false) return null;

  const message = buildAiLimitAlert(level, status, now);
  // Its own item in the bell and on the phone, because the shared copy of an ops
  // alert opens the agents page. A repeat after a failed email stays one item.
  await (deps.notifyAdmins || require("../notifications/notifyAudience").notifyAdmins)("ai_limit", {
    title: message.title,
    body: message.lines.slice(0, 2).join(" "),
    dedupeKey: `ai-limit-${month}-${level}-${Math.round(status.budgetUsd)}`,
  }).catch((err) => console.warn("[aiLimitAlert] bell copy failed", err?.message || err));
  const result = await (deps.sendOpsAlert || sendOpsAlert)({
    ...message,
    inApp: false,
    smtpUser: process.env.EMAIL_SMTP_USER,
    smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
    fallbackSender: process.env.EMAIL_SMTP_USER,
  });
  // Not delivered: nothing is remembered, so the next run tries again.
  if (!result?.delivered) return null;
  await ref.set({[TOLD_FIELD[level]]: status.budgetUsd, toldAt: now}, {merge: true});
  return level;
}

module.exports = {COLLECTION, checkAiLimit};
