/**
 * Admin-facing notification triggers.
 *
 * Firestore triggers (africa-south1, colocated with the database) that drop an
 * operational notification into every admin's in-app centre — the in-app
 * complement to the existing email ops alerts. Best-effort: a notification
 * failure never affects the underlying write.
 */

const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const { notifyAdmins } = require("./notifyAudience");
const { opsAlertSecrets } = require("../opsAlertSecrets");
const { isChildSafetyReport } = require("../learnerSafety/learnerSafetyCore");
const { fileChildSafetyReport } = require("../learnerSafety/childSafetyReport");
const {
  isHighPriorityReport,
  buildHighPriorityReportAlert,
} = require("./highPriorityReportCore");

// SMTP for the high priority report email (same mailbox every other admin
// alert uses — see functions/opsAlert.js). opsAlertSecrets adds the ops
// webhook too, so the alert also reaches the team chat like other alerts.
const emailSmtpUser = defineSecret("EMAIL_SMTP_USER");
const emailSmtpPassword = defineSecret("EMAIL_SMTP_PASSWORD");

const COMMON_OPTS = {
  region: "africa-south1",
  timeoutSeconds: 60,
  memory: "256MiB",
};

// New user registered → tell the admins (new_teacher / new_learner).
const onUserCreatedNotifyAdmins = onDocumentCreated(
    { document: "users/{uid}", ...COMMON_OPTS },
    async (event) => {
      const data = event.data && event.data.exists ? event.data.data() : null;
      if (!data) return;
      const role = typeof data.role === "string" ? data.role : "learner";
      if (role !== "teacher" && role !== "learner") return; // ignore admin seeds
      try {
        await notifyAdmins(role === "teacher" ? "new_teacher" : "new_learner", {
          uid: event.params.uid,
          name: data.displayName || "",
          email: data.email || "",
          grade: data.grade || null,
        });
      } catch (err) {
        console.warn("[adminNotify] new-user notify failed", (err && err.message) || err);
      }
    },
);

// New feedback / bug report submitted → tell the admins. One whose words say a
// child may be in danger is also filed as a child safety report, which emails
// the team; Echo leaves the original alone (agents/runners/echo.js).
const onFeedbackCreatedNotifyAdmins = onDocumentCreated(
    { document: "feedback/{feedbackId}", ...COMMON_OPTS },
    async (event) => {
      const data = event.data && event.data.exists ? event.data.data() : null;
      if (!data) return;
      try {
        await notifyAdmins("new_feedback", {
          feedbackId: event.params.feedbackId,
          feedbackType: data.type || "feedback",
          role: data.role || "user",
          message: data.message || "",
        });
      } catch (err) {
        console.warn("[adminNotify] feedback notify failed", (err && err.message) || err);
      }
      if (!isChildSafetyReport(data)) return;
      try {
        await fileChildSafetyReport({
          db: event.data.ref.firestore,
          key: `feedback:${event.params.feedbackId}`,
          now: new Date(),
          report: {
            source: "suggestion-box",
            name: data.name || null,
            email: data.email || null,
            role: data.role || null,
            learnerId: data.uid || null,
            message: String(data.message || ""),
          },
        });
      } catch (err) {
        console.error("[adminNotify] child safety report not filed", (err && err.message) || err);
      }
    },
);

/**
 * Email the admins about a high priority report, once. Firestore triggers are
 * delivered at least once, so the doc is claimed in a transaction
 * (`highPriorityAlertAt`) before anything is sent: a redelivered event finds
 * the claim and sends nothing. Best-effort — never throws.
 *
 * Recipients are OPS_ALERT_EMAILS (functions/opsAlertRecipients.js), falling
 * back to the sending mailbox so the alert is never silently dropped. The bell
 * copy is NOT sent from here: the trigger's own new_contact_message
 * notification already carries the "High priority report" title.
 *
 * @returns {Promise<{sent: boolean, skipped?: string}>}
 */
async function emailHighPriorityReport({ ref, messageId, data, sendAlert, smtpUser }) {
  try {
    const safety = isChildSafetyReport(data);
    const claimed = await ref.firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || (snap.data() || {}).highPriorityAlertAt) return false;
      tx.update(ref, { highPriorityAlertAt: new Date() });
      return true;
    }).catch((err) => {
      // A child safety email that may go out twice beats one that never does.
      if (safety) return true;
      throw err;
    });
    if (!claimed) return { sent: false, skipped: "already-alerted" };
    const send = sendAlert || require("../opsAlert").sendOpsAlert;
    const alert = buildHighPriorityReportAlert({ messageId, data });
    const user = String(smtpUser || process.env.EMAIL_SMTP_USER || "").trim();
    const res = await send({ ...alert, inApp: false, fallbackSender: user || undefined });
    return { sent: !!(res && res.delivered) };
  } catch (err) {
    console.warn("[adminNotify] high priority email failed", (err && err.message) || err);
    return { sent: false, skipped: "error" };
  }
}

// New contact message (Report a problem / Suggest a feature / Message support /
// the public contact form) → tell the admins. These go to contactMessages, not
// feedback, so the feedback trigger above never saw them. A high priority one
// (Echo's rule, or a child safety report) is also emailed to the admins.
const onContactMessageCreatedNotifyAdmins = onDocumentCreated(
    {
      document: "contactMessages/{messageId}",
      ...COMMON_OPTS,
      secrets: opsAlertSecrets([emailSmtpUser, emailSmtpPassword]),
    },
    async (event) => {
      const data = event.data && event.data.exists ? event.data.data() : null;
      if (!data) return;
      // The public create rule cannot set a status, so every message arrives
      // without one. Stamp "new" so /admin/reports and the sidebar count can
      // tell what no admin has picked up yet. Server-written messages (the
      // learner's wrong-guardian report) already carry it and are left alone.
      // A message whose words or source make it a child safety report is marked
      // as one too, so the inbox, its count and the reply tool treat it so.
      const stamp = {};
      if (!data.status) stamp.status = "new";
      const safety = isChildSafetyReport(data);
      if (safety && data.category !== "child_safety") {
        Object.assign(stamp, { category: "child_safety", priority: "urgent" });
      }
      if (Object.keys(stamp).length) {
        try {
          await event.data.ref.set(stamp, { merge: true });
        } catch (err) {
          console.warn("[adminNotify] contact stamp failed", (err && err.message) || err);
        }
      }
      const highPriority = isHighPriorityReport(data);
      try {
        await notifyAdmins("new_contact_message", {
          messageId: event.params.messageId,
          source: data.source || "",
          name: data.name || "",
          role: data.role || "",
          message: data.message || "",
          category: safety ? "child_safety" : data.category || "",
          highPriority,
        });
      } catch (err) {
        console.warn("[adminNotify] contact notify failed", (err && err.message) || err);
      }
      if (highPriority) {
        await emailHighPriorityReport({
          ref: event.data.ref,
          messageId: event.params.messageId,
          data,
        });
      }
    },
);

module.exports = {
  emailHighPriorityReport,
  onUserCreatedNotifyAdmins,
  onFeedbackCreatedNotifyAdmins,
  onContactMessageCreatedNotifyAdmins,
};
