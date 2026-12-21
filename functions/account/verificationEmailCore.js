"use strict";

/**
 * The sign-up verification email, sent by ZedExams itself (2026-12-15).
 *
 * Until now the only verification email was Firebase Auth's own
 * (client `sendEmailVerification`), which goes out from Firebase's default
 * firebaseapp.com address. zedexams.com is not set up as that sender, and
 * learners reported that the email never arrived (most likely spam). A failed
 * send also left no record anywhere: the client only logged a console warning.
 *
 * Now the sign-up and the Resend button call `sendVerificationEmail`, which
 * mints the same verification link with the Admin SDK and sends it through
 * the SMTP account every other ZedExams email uses, from
 * "ZedExams Support" <support@zedexams.com> (see ../mailIdentity.js). The
 * outcome is recorded on users/{uid}.verificationEmail so an admin can see it
 * on the user's Account record. If this send fails, the client falls back to
 * Firebase's own email, so the learner is never worse off than before.
 *
 * Pure: no Firebase, no nodemailer. Tested by verificationEmailCore.test.js.
 */

// One send per minute per account, matching the Resend button's own 60 s
// cooldown, and a daily ceiling so the endpoint can't fill someone's inbox.
const VERIFY_COOLDOWN_MS = 60 * 1000;
const VERIFY_MAX_PER_DAY = 6;

function utcDayKey(now) {
  return new Date(now).toISOString().slice(0, 10);
}

function toMillis(value) {
  if (!value) return null;
  if (typeof value === "number") return value;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * Whether another verification email may go out now.
 *
 * Only a SENT email counts toward the cooldown and the daily ceiling: an
 * attempt our mail server refused never reached an inbox, and must not stop
 * the next try.
 *
 * @param {object|null} record users/{uid}.verificationEmail
 * @param {number} now epoch ms
 * @return {{allowed: true} | {allowed: false, reason: string, retryAfterSec: number}}
 */
function decideVerificationSend(record, now) {
  const r = record && typeof record === "object" ? record : {};
  const lastSentMs = toMillis(r.lastSentAt);
  if (lastSentMs && now - lastSentMs < VERIFY_COOLDOWN_MS) {
    return {
      allowed: false,
      reason: "cooldown",
      retryAfterSec: Math.max(1, Math.ceil((VERIFY_COOLDOWN_MS - (now - lastSentMs)) / 1000)),
    };
  }
  const sentToday = r.day === utcDayKey(now) ? Number(r.sentToday) || 0 : 0;
  if (sentToday >= VERIFY_MAX_PER_DAY) {
    const tomorrow = new Date(utcDayKey(now) + "T00:00:00Z").getTime() + 24 * 60 * 60 * 1000;
    return {
      allowed: false,
      reason: "daily-cap",
      retryAfterSec: Math.max(1, Math.ceil((tomorrow - now) / 1000)),
    };
  }
  return {allowed: true};
}

/**
 * The new users/{uid}.verificationEmail after one attempt.
 *
 * @param {object|null} prev the stored record
 * @param {{now: number, status: "sent"|"failed", stage?: string, error?: string}} attempt
 * @param {*} stamp what to store as the attempt's time (a server timestamp in
 *   production, the number in tests)
 */
function nextVerificationRecord(prev, {now, status, stage = null, error = null}, stamp) {
  const p = prev && typeof prev === "object" ? prev : {};
  const day = utcDayKey(now);
  const sentTodayBefore = p.day === day ? Number(p.sentToday) || 0 : 0;
  const out = {
    day,
    sentToday: sentTodayBefore + (status === "sent" ? 1 : 0),
    lastAttemptAt: stamp,
    lastStatus: status,
    lastSentAt: status === "sent" ? stamp : (p.lastSentAt || null),
    lastFailedStage: status === "failed" ? (stage || "unknown") : null,
    lastError: status === "failed" ? String(error || "").slice(0, 200) || null : null,
    via: "support",
  };
  return out;
}

function escapeHtml(value) {
  return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
}

function firstName(displayName) {
  const s = String(displayName || "").trim().split(/\s+/)[0] || "";
  return s.slice(0, 40);
}

/**
 * Subject, text and HTML for the verification email. Same look as the
 * password-reset email (passwordResetEmailCore.js buildPasswordResetEmailHtml).
 *
 * @param {{link: string, displayName?: string, recipientEmail: string}} args
 */
function buildVerificationEmail({link, displayName, recipientEmail}) {
  const name = firstName(displayName);
  const greeting = name ? `Hi ${name},` : "Hi,";
  const subject = "Confirm your email for ZedExams";
  const text = [
    greeting,
    "",
    "Welcome to ZedExams. Please confirm your email address by opening this link:",
    link,
    "",
    "If you did not create a ZedExams account, you can ignore this email.",
    "",
    "ZedExams Support",
  ].join("\n");
  const logoUrl = "https://zedexams.com/password-reset-logo.png";
  const safeLink = escapeHtml(link);
  const html = `
    <div style="margin:0;padding:24px;background-color:#f4f1ea;font-family:Arial,sans-serif;color:#1f2937;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
        <div style="padding:28px 32px;background:#1a1f2e;color:#ffffff;">
          <div style="margin-bottom:16px;">
            <img src="${logoUrl}" alt="ZedExams" width="96" height="96"
              style="display:block;width:96px;height:96px;border-radius:20px;" />
          </div>
          <div style="font-size:28px;font-weight:700;letter-spacing:0.02em;">ZedExams</div>
          <div style="margin-top:8px;font-size:14px;line-height:1.5;color:#d1d5db;">Confirm your email</div>
        </div>
        <div style="padding:32px;">
          <p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#374151;">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#374151;">
            Welcome to ZedExams. Please confirm your email address so you can start learning.
          </p>
          <div style="margin:0 0 24px;">
            <a href="${safeLink}" style="display:inline-block;background:#c5613f;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:10px;">
              Confirm my email
            </a>
          </div>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.7;color:#4b5563;">
            If the button does not work, open this link:
          </p>
          <p style="margin:0 0 24px;padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;font-size:12px;line-height:1.7;word-break:break-word;color:#374151;">
            ${safeLink}
          </p>
          <p style="margin:0;font-size:13px;line-height:1.7;color:#6b7280;">
            This email was sent to ${escapeHtml(recipientEmail)}. If you did not create a ZedExams account, you can ignore it.
          </p>
        </div>
      </div>
    </div>
  `;
  return {subject, text, html};
}

module.exports = {
  VERIFY_COOLDOWN_MS,
  VERIFY_MAX_PER_DAY,
  utcDayKey,
  decideVerificationSend,
  nextVerificationRecord,
  buildVerificationEmail,
  escapeHtml,
};
