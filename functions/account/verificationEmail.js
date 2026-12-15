"use strict";

/**
 * sendVerificationEmail [signed-in, NOT yet verified]
 *
 * Sends the caller's own email-verification link from
 * "ZedExams Support" <support@zedexams.com>. Why it exists, and what the
 * client does when it fails, is in ./verificationEmailCore.js.
 *
 * Deliberately NOT behind assertVerifiedAuth: its whole audience is accounts
 * that are not verified yet. The address always comes from the caller's own
 * Auth record, never from the request, so it can only ever mail the caller.
 *
 * Replies:
 *   {status: "sent"}              the email left our mail server
 *   {status: "already-verified"}  nothing to send
 * Throws:
 *   resource-exhausted  cooldown / daily ceiling (client shows "wait"; it
 *                       must NOT fall back to Firebase, or the limit is moot)
 *   failed-precondition no email on the account
 *   internal            link or SMTP failure, recorded on the user doc; the
 *                       client falls back to Firebase's own email
 *
 * The builder and its options (region, secrets) stay in functions/index.js,
 * where the frozen-surface manifest reads them. Everything the body needs is
 * injected so verificationEmail.test.js can run it without Firebase.
 */

const {
  buildVerificationEmail,
  decideVerificationSend,
  nextVerificationRecord,
} = require("./verificationEmailCore");
const {supportMailHeaders} = require("../mailIdentity");

function cleanMessage(err) {
  const parts = [err?.responseCode, err?.code, err?.message || String(err)]
      .filter(Boolean)
      .map(String);
  return parts.join(" ").slice(0, 200);
}

/**
 * @param {object} deps
 * @param {Function} deps.HttpsError
 * @param {Function} deps.getAuth
 * @param {Function} deps.getFirestore
 * @param {Function} deps.serverTimestamp
 * @param {Function} deps.smtpUser       () => string
 * @param {Function} deps.createTransport (smtpUser) => {sendMail}
 * @param {Function} [deps.rateLimit]     async (request) => void (throws when blocked)
 * @param {Function} [deps.now]
 */
function buildSendVerificationEmailHandler(deps) {
  const {HttpsError, getAuth, getFirestore, serverTimestamp, smtpUser, createTransport} = deps;
  const rateLimit = deps.rateLimit || (async () => {});
  const clock = deps.now || (() => Date.now());

  return async function sendVerificationEmail(request) {
    const uid = request?.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
    await rateLimit(request);

    const authUser = await getAuth().getUser(uid);
    if (authUser.emailVerified) return {status: "already-verified"};
    const email = String(authUser.email || "").trim();
    if (!email) throw new HttpsError("failed-precondition", "This account has no email address.");

    const db = getFirestore();
    const userRef = db.collection("users").doc(uid);
    const snap = await userRef.get().catch(() => null);
    const profile = snap && snap.exists ? (snap.data() || {}) : null;
    const prev = profile?.verificationEmail || null;
    const now = clock();

    const decision = decideVerificationSend(prev, now);
    if (!decision.allowed) {
      throw new HttpsError(
          "resource-exhausted",
          decision.reason === "cooldown" ?
            "We just sent you an email. Please wait a minute before asking again." :
            "Too many emails today. Please try again tomorrow.",
          {reason: decision.reason, retryAfterSec: decision.retryAfterSec},
      );
    }

    // Recorded only on a profile that exists: an update, never a set, so a
    // half-made account never gains a users/{uid} stub holding only this.
    const record = async (attempt) => {
      if (!profile) return;
      await userRef.update({
        verificationEmail: nextVerificationRecord(prev, {now, ...attempt}, serverTimestamp()),
      }).catch((err) => console.warn("[sendVerificationEmail] record failed", err?.message));
    };

    let stage = "generate-link";
    try {
      const link = await getAuth().generateEmailVerificationLink(email);
      stage = "smtp";
      const sender = smtpUser();
      const {subject, text, html} = buildVerificationEmail({
        link,
        displayName: profile?.displayName || authUser.displayName || "",
        recipientEmail: email,
      });
      await createTransport(sender).sendMail({
        ...supportMailHeaders(sender, {to: email}),
        to: email,
        subject,
        text,
        html,
        headers: {"X-Auto-Response-Suppress": "All"},
      });
    } catch (err) {
      // No email address in the log line, same as sendPasswordResetEmail.
      console.error("sendVerificationEmail error:", {
        stage,
        code: err?.code || null,
        responseCode: err?.responseCode || null,
        message: cleanMessage(err),
      });
      await record({status: "failed", stage, error: cleanMessage(err)});
      throw new HttpsError("internal", "Could not send the verification email.");
    }

    await record({status: "sent"});
    return {status: "sent"};
  };
}

module.exports = {buildSendVerificationEmailHandler};
