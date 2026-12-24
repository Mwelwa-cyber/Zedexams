"use strict";

/**
 * Reply to a report from the admin Reports inbox (/admin/reports).
 *
 * Each `contactMessages` card shows Echo's suggested reply. The admin edits it
 * and presses "Send reply"; the page calls `manageEmailDrafts` with
 * op "replyToReport", which lands here. Nothing is sent automatically: the
 * only way a reply leaves is an admin pressing Send on one report.
 *
 * Safety, in the order it is checked:
 *   • admin + MFA (requireAdminMfa in the callable, same as every Posta op);
 *   • the address is read from the REPORT on the server, never taken from the
 *     page — and the page must send the address the admin saw, so a report
 *     whose email changed since the page loaded is refused, not sent;
 *   • child safety reports are never answered by email from here (the
 *     reporter may be a learner, and the person reported may read that inbox);
 *   • the report is claimed in a transaction (`reply.state: "sending"`), so a
 *     double press, or two admins pressing together, sends one email.
 *   • a suggestion from /admin/feedback (kind "feedback", the `feedback`
 *     collection) is answered the same way, but the address typed into it was
 *     written by the person's own browser, so it must also be the address of
 *     the account that sent it.
 * What was sent is recorded on the report: `reply` holds the latest one and
 * `replyHistory` every one, with who sent it and when.
 *
 * `validateReportReply` is pure; `sendReportReply` is the Firestore + SMTP I/O
 * with both injected, so it runs against the in-memory fake in the tests.
 */

const {FieldValue, Timestamp} = require("firebase-admin/firestore");
const core = require("./emailAgentCore");

const COLLECTIONS = {report: "contactMessages", feedback: "feedback"};
const SUBJECT = "Re: your message to ZedExams";
const FEEDBACK_SUBJECT = "Re: your suggestion to ZedExams";
// A claim older than this is a crashed send, not one in progress.
const STALE_SENDING_MS = 5 * 60 * 1000;

function clamp(err) {
  return String((err && err.message) || err || "").slice(0, 300);
}

function toMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return Number(v) || 0;
}

function isChildSafety(report) {
  return report.category === "child_safety" || report.source === "learner-wrong-guardian";
}

/**
 * Decide whether `text` may be sent to the reporter of `report`. Pure.
 * @param {object|null} report the contactMessages doc
 * @param {{text: unknown, to: unknown}} input what the page sent
 * @param {number} [nowMs]
 * @returns {{ok: true, to: string, subject: string, text: string}|{ok: false, reason: string}}
 */
function validateReportReply(report, {text, to} = {}, nowMs = Date.now()) {
  if (!report) return {ok: false, reason: "report-not-found"};
  if (isChildSafety(report)) return {ok: false, reason: "child-safety-no-email"};
  const email = core.cleanEmail(report.email);
  if (!email) return {ok: false, reason: "report-has-no-email"};
  const seen = core.cleanEmail(typeof to === "string" ? to : "");
  if (!seen || seen.toLowerCase() !== email.toLowerCase()) return {ok: false, reason: "recipient-changed"};
  const body = typeof text === "string" ? text.trim() : "";
  if (!body) return {ok: false, reason: "empty-text"};
  if (body.length > core.BODY_MAX) return {ok: false, reason: "text-too-long"};
  const r = report.reply || {};
  if (r.state === "sending" && nowMs - toMillis(r.startedAt) < STALE_SENDING_MS) {
    return {ok: false, reason: "reply-already-sending"};
  }
  return {ok: true, to: email, subject: SUBJECT, text: body};
}

/**
 * Claim, send and record one reply. Never throws for a per-report problem;
 * returns {status: "sent"|"refused"|"failed", reason?, to?}.
 *
 * @param {object} args
 * @param {FirebaseFirestore.Firestore} args.db
 * @param {string} args.id the document's id
 * @param {string} args.text the reply as the admin edited it
 * @param {string} args.to the address the admin saw on the card
 * @param {{send: Function}} args.mailer
 * @param {string} args.sentBy admin uid
 * @param {"report"|"feedback"} [args.kind] which inbox the message is in
 * @param {(uid: string) => Promise<string|null>} [args.accountEmail] needed for "feedback"
 * @param {number} [args.nowMs]
 */
async function sendReportReply({db, id, text, to, mailer, sentBy, kind = "report", accountEmail, nowMs = Date.now()}) {
  const collection = Object.hasOwn(COLLECTIONS, kind) ? COLLECTIONS[kind] : null;
  if (!collection) return {status: "refused", reason: "report-not-found"};
  const ref = db.collection(collection).doc(id);

  if (kind === "feedback") {
    try {
      const snap = await ref.get();
      if (!snap.exists) return {status: "refused", reason: "report-not-found"};
      const email = core.cleanEmail(await accountEmail(snap.data().uid));
      const seen = core.cleanEmail(typeof to === "string" ? to : "");
      if (!email || !seen || email.toLowerCase() !== seen.toLowerCase()) {
        return {status: "refused", reason: "not-account-email"};
      }
    } catch (err) {
      return {status: "refused", reason: clamp(err)};
    }
  }

  let decision;
  try {
    decision = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const d = validateReportReply(snap.exists ? snap.data() : null, {text, to}, nowMs);
      if (!d.ok) {
        const e = new Error(d.reason);
        e.reason = d.reason;
        throw e;
      }
      tx.update(ref, {
        "reply.state": "sending",
        "reply.startedAt": Timestamp.fromMillis(nowMs),
        "reply.startedBy": sentBy,
      });
      return d;
    });
  } catch (err) {
    return {status: "refused", reason: err.reason || clamp(err)};
  }

  if (kind === "feedback") decision.subject = FEEDBACK_SUBJECT;

  try {
    await mailer.send({to: decision.to, subject: decision.subject, text: decision.text});
  } catch (err) {
    console.warn("[reportReply] send failed", id, clamp(err));
    await ref.update({
      "reply.state": "failed",
      "reply.error": clamp(err),
    });
    return {status: "failed", reason: clamp(err)};
  }

  const record = {
    to: decision.to,
    subject: decision.subject,
    text: decision.text,
    sentBy,
    sentAt: Timestamp.fromMillis(nowMs),
  };
  await ref.update({
    reply: {state: "sent", ...record},
    replyHistory: FieldValue.arrayUnion(record),
  });
  return {status: "sent", to: decision.to};
}

module.exports = {
  SUBJECT,
  FEEDBACK_SUBJECT,
  STALE_SENDING_MS,
  validateReportReply,
  sendReportReply,
};
