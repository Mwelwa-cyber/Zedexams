/**
 * Shared ops-alert helper — one place to notify admins when a backend failure
 * needs a human, instead of every module re-implementing nodemailer.
 *
 * TWO independent delivery channels (OBS-004 — email alone was a single point
 * of failure: a bad SMTP cred or an unconfigured mailbox silently dropped every
 * critical alert):
 *   • email   — the existing SMTP transport (mail.privateemail.com) +
 *               EMAIL_SMTP_USER / EMAIL_SMTP_PASSWORD secrets, addressed to
 *               OPS_ALERT_EMAILS (see functions/opsAlertRecipients.js — the
 *               recipient list is deliberately NOT the admin allowlist).
 *   • webhook — a Slack-compatible incoming webhook at OPS_ALERT_WEBHOOK_URL
 *               (Slack/Discord/Mattermost/generic all accept a JSON `{text}`).
 * The two are delivered in PARALLEL and are fully independent — one failing or
 * being unconfigured never blocks the other, so a critical alert gets out as
 * long as EITHER channel works. Both are best-effort (never throw). Configure
 * one or both; if neither is configured the caller should still have logged the
 * underlying failure.
 *
 *
 * A third, in-app copy goes into every admin's notification bell (the
 * `incident` kind in notifications/notifyAudience.js). It is a convenience,
 * not a delivery channel: it never counts toward `delivered`, it only runs
 * inside a live Functions runtime (a firebase-admin app exists), and it is
 * bucketed per title per hour so a flapping alert is one bell item, not fifty.
 *
 * The pure helpers (parseAdminEmails, buildOpsAlertEmail, buildOpsAlertWebhook)
 * carry no dependencies so they unit-test under plain `node` with no firebase /
 * nodemailer install. `sendOpsAlert` lazy-requires nodemailer only when it
 * actually has an email to send, keeping the pure-logic tests clean.
 */

const {
  parseEmailList,
  resolveOpsAlertRecipients,
} = require("./opsAlertRecipients");

/**
 * Split a comma-separated address list into a clean, de-duplicated list.
 * Kept as a named export (the parser moved to opsAlertRecipients.js when the
 * recipient list stopped being ADMIN_EMAILS by definition); the name is
 * historical, the behaviour is unchanged.
 * @param {string} raw
 * @returns {string[]}
 */
const parseAdminEmails = parseEmailList;

/**
 * Build the {subject, text} of an ops-alert email. Pure — no I/O.
 * @param {Object} args
 * @param {string} args.title    short alert title
 * @param {string[]} [args.lines] body lines
 * @param {string} [args.severity] e.g. "critical" | "warning"
 * @returns {{subject: string, text: string}}
 */
function buildOpsAlertEmail({title, lines = [], severity = "warning"}) {
  const sev = String(severity || "warning").toUpperCase();
  const subject = `[ZedExams ops] ${sev}: ${title}`;
  const body = [
    `Severity: ${sev}`,
    `Alert: ${title}`,
    "",
    ...lines.map((l) => String(l)),
    "",
    "— ZedExams automated ops alert. This is sent to OPS_ALERT_EMAILS.",
  ].join("\n");
  return {subject, text: body};
}

// Severity → a leading marker for the webhook message (Slack renders these).
const SEVERITY_EMOJI = Object.freeze({
  critical: "🔴", error: "🔴", warning: "🟠", info: "🔵",
});

/**
 * Build the Slack-compatible webhook payload. Pure — no I/O. A single `text`
 * field is understood by Slack, Discord, Mattermost and generic JSON
 * receivers, so the same payload works everywhere.
 * @param {Object} args
 * @param {string} args.title
 * @param {string[]} [args.lines]
 * @param {string} [args.severity]
 * @returns {{text: string}}
 */
function buildOpsAlertWebhook({title, lines = [], severity = "warning"}) {
  const sev = String(severity || "warning").toLowerCase();
  const emoji = SEVERITY_EMOJI[sev] || "🟠";
  const header = `${emoji} *[ZedExams ops] ${sev.toUpperCase()}:* ${title}`;
  return {text: [header, ...lines.map((l) => String(l))].join("\n")};
}

/**
 * Deliver the email channel. Best-effort; returns a structured result.
 * @returns {Promise<{sent: boolean, skipped?: string, recipients?: number}>}
 */
async function sendEmailAlert({
  title, lines, severity, smtpUser, smtpPassword,
  adminEmails, opsAlertEmails, fallbackSender,
}) {
  const user = String(smtpUser || process.env.EMAIL_SMTP_USER || "").trim();
  const pass = String(smtpPassword || process.env.EMAIL_SMTP_PASSWORD || "").trim();
  // Recipients come from OPS_ALERT_EMAILS, falling back to ADMIN_EMAILS — see
  // functions/opsAlertRecipients.js for why the recipient list and the admin
  // allowlist are no longer the same switch.
  //
  // `fallbackSender` is NOT defaulted to the resolved SMTP user here. Doing
  // that would turn "nobody is configured to receive this" into a silent send
  // to the sending mailbox for every caller, including those that deliberately
  // want the skip — a behaviour change disguised as a refactor. Callers that
  // want the sender as a last resort pass it (see agents/cron.js).
  const {recipients} = resolveOpsAlertRecipients({
    opsAlertEmails,
    adminEmails,
    fallbackSender,
  });

  if (!user || !pass) return {sent: false, skipped: "smtp-unconfigured"};
  if (!recipients.length) return {sent: false, skipped: "no-admin-emails"};

  const {subject, text} = buildOpsAlertEmail({title, lines, severity});
  try {
    // Lazy require: nodemailer is a functions/ dependency, not a repo-root
    // one, so requiring it at module load would break the plain-node tests
    // that import the pure helpers above.
    const nodemailer = require("nodemailer");
    const transporter = nodemailer.createTransport({
      host: "mail.privateemail.com",
      port: 587,
      secure: false,
      auth: {user, pass},
    });
    await transporter.sendMail({
      from: `ZedExams ops <${user}>`,
      sender: user,
      to: recipients.join(", "),
      subject,
      text,
    });
    return {sent: true, recipients: recipients.length};
  } catch (err) {
    console.error("[opsAlert] sendMail failed", err && err.message);
    return {sent: false, skipped: "send-failed"};
  }
}

/**
 * Deliver the webhook channel. Best-effort; returns a structured result.
 * @param {string} url  the incoming-webhook URL (OPS_ALERT_WEBHOOK_URL)
 * @param {{text: string}} payload
 * @param {{fetchImpl?: Function}} [opts]
 * @returns {Promise<{sent: boolean, skipped?: string}>}
 */
async function postOpsWebhook(url, payload, {fetchImpl} = {}) {
  if (!url) return {sent: false, skipped: "webhook-unconfigured"};
  const doFetch = fetchImpl || (typeof fetch === "function" ? fetch : null);
  if (!doFetch) return {sent: false, skipped: "no-fetch"};
  try {
    const res = await doFetch(url, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify(payload),
    });
    const status = res && res.status;
    const okFlag = res && (res.ok === true || (status >= 200 && status < 300));
    return okFlag ? {sent: true} : {sent: false, skipped: `webhook-http-${status}`};
  } catch (err) {
    console.error("[opsAlert] webhook post failed", err && err.message);
    return {sent: false, skipped: "webhook-failed"};
  }
}

/**
 * Dedupe key for the in-app copy: same title within the same UTC hour → one
 * bell item. Pure.
 * @param {string} title
 * @param {Date} [now]
 * @returns {string}
 */
function opsAlertInAppKey(title, now = new Date()) {
  const slug = String(title || "alert")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "alert";
  return `ops-${slug}-${now.toISOString().slice(0, 13)}`;
}

// The bell is read by the owner, not a programmer: what it means comes first,
// and tracing ids stay in the email and the chat copy.
const IN_APP_LEAD = {
  critical: "Urgent: part of ZedExams may not be working.",
  warning: "A system check found something to look at.",
};
const TRACE_LINE = /^\s*(correlationId|traceId|runId|stack|at )\b/i;

/**
 * Best-effort in-app copy of an ops alert into every admin's bell. Never
 * throws. Skips (reason "no-admin-app") outside a Functions runtime so the
 * plain-node tests never reach Firestore.
 */
async function postOpsAlertInApp({title, lines = [], severity, notifyInApp}) {
  try {
    let notify = notifyInApp;
    if (!notify) {
      let hasApp = false;
      try {
        hasApp = require("firebase-admin/app").getApps().length > 0;
      } catch {
        hasApp = false;
      }
      if (!hasApp) return {sent: false, skipped: "no-admin-app"};
      notify = require("./notifications/notifyAudience").notifyAdmins;
    }
    const sev = String(severity || "warning").toLowerCase();
    const details = lines.map((l) => String(l || "").trim())
        .filter((l) => l && !TRACE_LINE.test(l)).join(" ");
    const body = [IN_APP_LEAD[sev], details && `Details: ${details}`].filter(Boolean).join(" ");
    const res = await notify("incident", {
      title: String(title || "System alert"),
      body,
      dedupeKey: opsAlertInAppKey(title),
    });
    return {sent: !!(res && res.delivered > 0)};
  } catch (err) {
    console.warn("[opsAlert] in-app copy failed", err && err.message);
    return {sent: false, skipped: "in-app-failed"};
  }
}

/**
 * Send an ops alert across BOTH channels (email + webhook), in parallel and
 * independently. Best-effort: never throws. `delivered` is true if EITHER
 * channel got the alert out — so a single-channel failure no longer loses a
 * critical alert (OBS-004).
 *
 * @param {Object} args
 * @param {string} args.title
 * @param {string[]} [args.lines]
 * @param {string} [args.severity]
 * @param {string} [args.smtpUser]      EMAIL_SMTP_USER
 * @param {string} [args.smtpPassword]  EMAIL_SMTP_PASSWORD
 * @param {string} [args.opsAlertEmails] OPS_ALERT_EMAILS (defaults to env)
 * @param {string} [args.adminEmails]   ADMIN_EMAILS (defaults to env)
 * @param {string} [args.fallbackSender] last-resort recipient (opt-in)
 * @param {string} [args.webhookUrl]    OPS_ALERT_WEBHOOK_URL (defaults to env)
 * @param {Function} [args.fetchImpl]   injected fetch (tests)
 * @param {boolean} [args.inApp]        false = skip the admin-bell copy
 * @param {Function} [args.notifyInApp] injected notifyAdmins (tests)
 * @returns {Promise<{sent: boolean, delivered: boolean,
 *   channels: {email: object, webhook: object, inApp: object}}>}
 */
async function sendOpsAlert({
  title,
  lines = [],
  severity = "warning",
  smtpUser,
  smtpPassword,
  adminEmails,
  opsAlertEmails,
  fallbackSender,
  webhookUrl,
  fetchImpl,
  inApp = true,
  notifyInApp,
} = {}) {
  const url = String(
    webhookUrl != null ? webhookUrl : process.env.OPS_ALERT_WEBHOOK_URL || "",
  ).trim();

  const [email, webhook, inAppResult] = await Promise.all([
    sendEmailAlert({
      title, lines, severity, smtpUser, smtpPassword,
      adminEmails, opsAlertEmails, fallbackSender,
    }),
    postOpsWebhook(url, buildOpsAlertWebhook({title, lines, severity}), {fetchImpl}),
    inApp === false ?
      Promise.resolve({sent: false, skipped: "in-app-off"}) :
      postOpsAlertInApp({title, lines, severity, notifyInApp}),
  ]);

  // The bell copy is a convenience, not a delivery channel: an alert that
  // only reached the bell has NOT reached a human who is away from the app.
  const delivered = email.sent === true || webhook.sent === true;
  // `sent` kept as a top-level convenience (= delivered on any channel).
  return {sent: delivered, delivered, channels: {email, webhook, inApp: inAppResult}};
}

module.exports = {
  parseAdminEmails,
  resolveOpsAlertRecipients,
  buildOpsAlertEmail,
  buildOpsAlertWebhook,
  postOpsWebhook,
  opsAlertInAppKey,
  sendOpsAlert,
};
