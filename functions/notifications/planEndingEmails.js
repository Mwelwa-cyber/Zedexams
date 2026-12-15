"use strict";

/**
 * runPlanEndingReminderEmails — the daily "your plan is ending" emails, 3 days
 * before, 1 day before and on the day a paid learner or teacher plan ends.
 *
 * Only the BODY lives here; the trigger (onSchedule with the
 * emailSmtpUser/emailSmtpPassword secrets) is built in functions/index.js, the
 * same split as teacherTrial/expiryReminder.js and for the same reason
 * (test:functions-manifest reads the options there).
 *
 * Every decision — which step, who is skipped, who the email goes to, the
 * wording — is in planEndingReminderCore.js. This file only reads, sends and
 * records:
 *   • two single-field range queries (subscriptionExpiry, teacherPlanExpiresAt)
 *     over today .. three days ahead, so no composite index is needed;
 *   • the recipient's notification preferences are honoured
 *     (`emailEnabled(prefs, "payments")`);
 *   • `planEndingRemindersSent.<key>` is stamped on the EXPIRING account only
 *     after a successful send, so a step is never emailed twice and a failed
 *     send is retried by the next run while that step's window is open.
 *   • every sent, failed or skipped reminder is also written to
 *     `planEndingReminderLog.<key>` ({status, to, at, reason|code}) with
 *     `planEndingReminderLastAt`, so the admin Plan reminders page
 *     (/admin/plan-reminders) can list them newest first. Outcome only: no
 *     address, no email text, no error message.
 *
 * `db` and `transporter` are injectable so the runner is tested with fakes —
 * no real email is sent by the tests.
 */

const {
  resolvePlanEndingReminders, buildPlanEndingEmail, reminderQueryWindow,
  planEndingLogEntry, SKIP_REASON,
} = require("./planEndingReminderCore");
const {emailEnabled} = require("./notificationPrefsCore");
const {normalizeTeacherPlan} = require("../teacherTools/teacherPlans");
const {supportMailHeaders} = require("../mailIdentity");

const PAGE = 500;
const MAX_PAGES = 20;

let cachedTransporter = null;
function getTransporter(senderEmail, senderPassword) {
  if (cachedTransporter) return cachedTransporter;
  if (!senderEmail || !senderPassword) return null;
  const nodemailer = require("nodemailer");
  cachedTransporter = nodemailer.createTransport({
    host: "mail.privateemail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: {user: senderEmail, pass: senderPassword},
    tls: {minVersion: "TLSv1.2", servername: "mail.privateemail.com"},
  });
  return cachedTransporter;
}

async function readWindow(db, field, fromMs, toMs, Timestamp) {
  const docs = [];
  let last = null;
  for (let round = 0; round < MAX_PAGES; round++) {
    let q = db.collection("users")
        .where(field, ">=", Timestamp.fromMillis(fromMs))
        .where(field, "<", Timestamp.fromMillis(toMs))
        .orderBy(field)
        .limit(PAGE);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;
    docs.push(...snap.docs);
    last = snap.docs[snap.docs.length - 1];
    if (snap.size < PAGE) break;
  }
  return docs;
}

function cleanEmail(value) {
  const s = typeof value === "string" ? value.trim() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
}

/**
 * @param {object} deps
 * @param {string} [deps.senderEmail]
 * @param {string} [deps.senderPassword]
 * @param {Date} [deps.now]
 * @param {object} [deps.db]           Firestore (defaults to getFirestore())
 * @param {object} [deps.transporter]  nodemailer-like {sendMail}
 * @param {object} [deps.Timestamp]
 * @param {object} [deps.FieldValue]
 * @return {Promise<{checked: number, due: number, sent: number, skipped: number, failed: number}>}
 */
async function runPlanEndingReminderEmails(deps = {}) {
  const now = deps.now || new Date();
  const nowMs = now.getTime();
  const firestore = (deps.db && deps.Timestamp && deps.FieldValue) ? null :
    require("firebase-admin/firestore");
  const db = deps.db || firestore.getFirestore();
  const Timestamp = deps.Timestamp || firestore.Timestamp;
  const FieldValue = deps.FieldValue || firestore.FieldValue;
  const transporter = deps.transporter ||
    getTransporter(deps.senderEmail, deps.senderPassword);
  // Shown as from "ZedExams Support" <support@zedexams.com>; see ../mailIdentity.js.
  const senderEmail = deps.senderEmail || "";

  const summary = {checked: 0, due: 0, sent: 0, skipped: 0, failed: 0};
  const {fromMs, toMs} = reminderQueryWindow(nowMs);

  // A teacher with both plans ending can appear in both reads; one pass each.
  const byId = new Map();
  for (const field of ["subscriptionExpiry", "teacherPlanExpiresAt"]) {
    const docs = await readWindow(db, field, fromMs, toMs, Timestamp).catch((err) => {
      console.error(`[planEndingReminderEmails] ${field} query failed`, err?.message || err);
      return [];
    });
    for (const d of docs) byId.set(d.id, d);
  }

  // One write per outcome: the admin log entry, the "last touched" time the
  // admin page sorts by, and (for a send) the dedupe stamp.
  async function record(doc, r, entry, extra = {}) {
    const at = FieldValue.serverTimestamp();
    await doc.ref.update({
      ...extra,
      [`planEndingReminderLog.${r.key}`]: {...entry, at},
      planEndingReminderLastAt: at,
    }).catch((err) => {
      console.warn("[planEndingReminderEmails] record failed", doc.id, r.key, err?.message);
    });
  }

  for (const doc of byId.values()) {
    summary.checked += 1;
    const data = doc.data() || {};
    const reminders = resolvePlanEndingReminders({uid: doc.id, data, nowMs});
    for (const r of reminders) {
      summary.due += 1;

      let recipient = data;
      if (r.guardianRouted) {
        const g = await db.collection("users").doc(r.recipientUid).get().catch(() => null);
        recipient = g && g.exists ? (g.data() || {}) : null;
      }
      const to = recipient ? cleanEmail(recipient.email) : "";
      if (!transporter) {
        // A missing SMTP secret is a set-up problem, not this person's:
        // count it, but write nothing on their account.
        summary.skipped += 1;
        continue;
      }
      if (!to || !emailEnabled(recipient.notificationPrefs, "payments")) {
        summary.skipped += 1;
        await record(doc, r, planEndingLogEntry({
          status: "skipped", guardianRouted: r.guardianRouted,
          reason: to ? SKIP_REASON.EMAILS_OFF : SKIP_REASON.NO_EMAIL,
        }));
        continue;
      }

      const {subject, text, html} = buildPlanEndingEmail({
        kind: r.kind,
        guardianRouted: r.guardianRouted,
        step: r.step,
        daysLeft: r.daysLeft,
        expiryMs: r.expiryMs,
        nowMs,
        recipientName: recipient.displayName || recipient.firstName,
        childName: data.firstName || data.displayName,
        teacherTier: normalizeTeacherPlan(data.teacherPlan),
      });

      try {
        await transporter.sendMail({...supportMailHeaders(senderEmail, {to}), to, subject, text, html});
      } catch (err) {
        console.warn("[planEndingReminderEmails] send failed", doc.id, r.key, err?.message);
        summary.failed += 1;
        await record(doc, r, planEndingLogEntry({
          status: "failed", guardianRouted: r.guardianRouted, err,
        }));
        continue;
      }
      summary.sent += 1;
      // Stamp only after the send — see the header.
      await record(doc, r, planEndingLogEntry({status: "sent", guardianRouted: r.guardianRouted}), {
        [`planEndingRemindersSent.${r.key}`]: FieldValue.serverTimestamp(),
      });
    }
  }

  return summary;
}

/**
 * Builds the onSchedule handler from the SAME secret param instances
 * index.js binds via `secrets:` (see teacherTrial/expiryReminder.js).
 */
function buildPlanEndingReminderEmailsHandler({emailSmtpUser, emailSmtpPassword}) {
  return async () => {
    const summary = await runPlanEndingReminderEmails({
      senderEmail: emailSmtpUser.value() || process.env.EMAIL_SMTP_USER || "",
      senderPassword: emailSmtpPassword.value() || process.env.EMAIL_SMTP_PASSWORD || "",
    });
    console.log("[planEndingReminderEmails] done", summary);
  };
}

module.exports = {runPlanEndingReminderEmails, buildPlanEndingReminderEmailsHandler};
