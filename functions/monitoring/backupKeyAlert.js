/**
 * Tells the owner when ZedExams has fallen back to the backup Claude account
 * (functions/anthropicBackup.js), through the same sendOpsAlert as every other
 * alarm: email, chat and the admins' bell.
 *
 * The functions that use the backup do not carry the email secrets, so they
 * only note the use in opsMonitorState/anthropicBackup. functionErrorWatch, which
 * does carry them and runs every 5 minutes, calls this to read that note.
 *
 * One alert per spell: again only after ALERT_EVERY_MS if it is still going, or
 * at once if it gets worse (the backup stops answering too).
 */

const {STATE_DOC} = require("../anthropicBackup");
const {sendOpsAlert} = require("../opsAlert");

const ALERT_EVERY_MS = 12 * 60 * 60 * 1000;

const WHY = {
  key_rejected: "Anthropic refused the main key. It may have been disabled, deleted or expired.",
  billing: "The main Claude account cannot pay. Its credit has most likely run out.",
  spend_limit: "The main Claude account reached the monthly spend limit set on it.",
  overloaded: "Anthropic was overloaded and the usual retries did not get through.",
  server_error: "Anthropic's service was failing and the usual retries did not get through.",
};

/** What to send, or null. Pure. */
function decideBackupAlert(state, now) {
  const served = Number(state?.lastServedAt || 0);
  const failed = Number(state?.lastFailedAt || 0);
  const alerted = Number(state?.alertedAt || 0);
  const latest = Math.max(served, failed);
  if (!latest || latest <= alerted) return null;
  const kind = failed > served ? "both_failed" : "using_backup";
  const worse = kind === "both_failed" && state.alertedKind !== "both_failed";
  if (!worse && now - alerted < ALERT_EVERY_MS) return null;
  return {
    kind,
    severity: kind === "both_failed" ? "critical" : "warning",
    title: kind === "both_failed" ?
      "Both Claude accounts failed" :
      "ZedExams is using the backup Claude account",
    lines: [
      WHY[state.reason] || "The main Claude account could not answer.",
      kind === "both_failed" ?
        "The backup account did not answer either, so lesson plans, tests and other AI tools may be failing." :
        "Teachers and learners are still being served, and the backup account is paying for it.",
      "Check the main account at platform.claude.com. ZedExams goes back to it by itself once it answers.",
    ],
  };
}

async function sendBackupKeyAlert(deps = {}) {
  const db = deps.db || require("firebase-admin/firestore").getFirestore();
  const now = deps.now ?? Date.now();
  const ref = db.doc(STATE_DOC);
  const snap = await ref.get();
  const alert = decideBackupAlert(snap.exists ? snap.data() : null, now);
  if (!alert) return null;
  const {kind, ...message} = alert;
  await (deps.sendOpsAlert || sendOpsAlert)({
    ...message,
    smtpUser: process.env.EMAIL_SMTP_USER,
    smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
    opsAlertEmails: process.env.OPS_ALERT_EMAILS,
    adminEmails: process.env.ADMIN_EMAILS,
    webhookUrl: process.env.OPS_ALERT_WEBHOOK_URL,
  });
  await ref.set({alertedAt: now, alertedKind: kind}, {merge: true});
  return kind;
}

module.exports = {ALERT_EVERY_MS, decideBackupAlert, sendBackupKeyAlert};
