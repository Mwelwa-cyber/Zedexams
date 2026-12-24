/**
 * Outbound messaging callables — password-reset email and the two WhatsApp sends.
 *
 * Phase 5 batch 2 (docs/phase5-plan.md): the BODIES live here; the builders
 * and their frozen options — region, timeout, memory, secrets, App Check —
 * stay in functions/index.js, where the frozen-surface guard reads them.
 * Moving an option here would move it out of the guard's sight, which is the
 * one thing this phase must not do.
 *
 * Bodies are moved VERBATIM. An extraction PR carries no behaviour change, so
 * that a failure can be attributed to relocation or to behaviour and never
 * both; audit burn-down items are separate PRs even on these same functions.
 *
 * Everything the bodies close over is INJECTED rather than re-required. The
 * secret params (`defineSecret` handles) must be the same instances the
 * builders bind — re-declaring them here would create different objects
 * bound to nothing.
 */
exports.buildMessagingHandlers = (deps) => {
  const {
    HttpsError,
    FieldValue,
    Timestamp,
    getAuth,
    getFirestore,
    assertAdminSecondFactor,
    assertVerifiedAuth,
    buildPasswordResetEmailHtml,
    buildPasswordResetEmailText,
    cleanString,
    crypto,
    describePasswordResetRequest,
    emailSmtpPassword,
    emailSmtpUser,
    passwordResetDayKey,
    passwordResetRateLimitKeys,
    passwordResetRateLimited,
    refundPasswordResetAttempt,
    resolvePasswordResetContinueUrl,
    supportMailHeaders,
  } = deps;

  return {
    sendPasswordResetEmail: async (request) => {
      const email = cleanString(request.data?.email, 254).toLowerCase();
      if (!email || !email.includes("@")) {
        throw new HttpsError("invalid-argument", "Valid email address is required.");
      }

      // Uniform reply for success and unknown-account alike. Never reveal
      // whether an account exists (was an enumeration oracle via the old
      // auth/user-not-found → "No account found" throw).
      const uniformOk = {
        success: true,
        message:
          "If an account exists for that email, a password reset link has been sent.",
      };

      const db = getFirestore();
      const ip = String(request.rawRequest?.ip || "unknown").slice(0, 64);
      const day = passwordResetDayKey();
      // Both the charge below and the refund in the catch read their document
      // ids from here, so "the refund gives back what the charge took" is one
      // definition rather than two matching string literals.
      const rateLimitKeys = passwordResetRateLimitKeys({email, ip, day});
      const limited = await passwordResetRateLimited(
        db,
        rateLimitKeys[0] || null,
        rateLimitKeys[1] || null,
      );
      // Over a daily limit: say so with an error rather than the uniform
      // "a link has been sent", because nothing is sent here. The learner's
      // app then falls back to Firebase's own reset email (AuthContext
      // resetPassword), which has its own throttling, so the learner still
      // gets a link. This reveals nothing about accounts: both counters are
      // charged before any account lookup, for real and unknown addresses
      // alike. It matters most in a school lab, where a whole class shares
      // one internet address.
      if (limited) {
        throw new HttpsError(
            "resource-exhausted",
            "Too many reset requests today. Please try again later.",
        );
      }

      // Which step failed, for the log line in the catch. The reply is
      // deliberately uniform, so this variable is the only thing that can
      // tell "the reset link could not be minted" from "the mail server
      // refused it" — two different outages with two different fixes.
      let stage = "lookup";
      try {
        let account;
        try {
          account = await getAuth().getUserByEmail(email);
        } catch (lookupError) {
          if (lookupError.code === "auth/user-not-found") {
            // No account: do not send, do not reveal. Uniform reply.
            return uniformOk;
          }
          throw lookupError;
        }

        stage = "generate-link";
        const senderEmail = cleanString(emailSmtpUser.value(), 254);
        const senderDomain = senderEmail.split("@")[1] || "zedexams.com";
        const continueUrl = resolvePasswordResetContinueUrl(request.data?.continueUrl);
        const actionCodeSettings = {url: continueUrl};
        const resetLink = await getAuth().generatePasswordResetLink(email, actionCodeSettings);

        stage = "smtp";
        // Lazy require rather than an injected dep: this factory is called at
        // functions/index.js module load, so destructuring nodemailer out of
        // `deps` loaded it into all 196 exports for one password-reset mailer.
        // Required here, at the point a reset email is actually sent.
        const nodemailer = require("nodemailer");
        const transporter = nodemailer.createTransport({
          host: "mail.privateemail.com",
          port: 587,
          secure: false,
          requireTLS: true,
          auth: {
            user: senderEmail,
            pass: emailSmtpPassword.value(),
          },
          tls: {
            minVersion: "TLSv1.2",
            servername: "mail.privateemail.com",
          },
        });

        // When, on what kind of device, and whether they were signed in to
        // THIS account, so the reader can tell their own tap from somebody
        // else's. `request.auth` is the verified token, not caller input.
        const requestInfo = describePasswordResetRequest({
          headers: request.rawRequest?.headers,
          signedIn: Boolean(request.auth?.uid) && request.auth.uid === account.uid,
        });

        await transporter.sendMail({
          // From and Reply-To are support@zedexams.com (mailIdentity.js).
          ...supportMailHeaders(senderEmail, {to: email}),
          to: email,
          subject: "ZedExams password reset request",
          text: buildPasswordResetEmailText({resetLink, requestInfo}),
          html: buildPasswordResetEmailHtml({resetLink, recipientEmail: email, requestInfo}),
          messageId: `<password-reset-${crypto.randomUUID()}@${senderDomain}>`,
          headers: {
            "X-Auto-Response-Suppress": "All",
          },
        });

        return uniformOk;
      } catch (error) {
        // The attempt never reached an inbox, so it must not spend the
        // user's five-a-day. Without this, an SMTP outage burns the whole
        // allowance in five clicks and the sixth click reports the uniform
        // SUCCESS message — the user is then told a mail is on its way that
        // nothing even tried to send.
        await refundPasswordResetAttempt(db, rateLimitKeys);

        // Structured, because this line is the ONLY diagnosis this endpoint
        // has: the reply is uniform by design, so a failure not described
        // here is a failure nobody can explain. SMTP rejections carry the
        // real reason on `.response` / `.responseCode` / `.command`, which
        // logging the bare error object drops. No email address — the log is
        // not a place to accumulate who asked for a reset.
        console.error("sendPasswordResetEmail error:", {
          stage,
          code: error?.code || null,
          command: error?.command || null,
          responseCode: error?.responseCode || null,
          response: cleanString(error?.response, 300) || null,
          message: cleanString(error?.message, 300) || String(error),
        });
        // Generic failure only — never branch the response on account
        // existence (that was the enumeration oracle). A real send/SMTP
        // failure happens regardless of whether the account exists, so
        // surfacing it here is not an oracle.
        throw new HttpsError(
          "internal",
          "Failed to send password reset email. Please try again.",
        );
      }
    },

    sendActivationConfirmation: async (request) => {
    const uid = await assertVerifiedAuth(request, "Sign in required.");

    const db = getFirestore();
    const callerSnap = await db.collection("users").doc(uid).get();
    const role = callerSnap.exists ? (callerSnap.data()?.role || "") : "";
    if (role !== "admin" && role !== "superAdmin") {
      throw new HttpsError("permission-denied", "Admin only.");
    }
    // Same bar as every other admin money or messaging action.
    await assertAdminSecondFactor(request, {actorRole: role});

    const rawPhone = String(request.data?.phone || "").trim();
    const body = String(request.data?.body || "").trim();
    if (!rawPhone) throw new HttpsError("invalid-argument", "phone is required.");
    if (!body) throw new HttpsError("invalid-argument", "body is required.");

    const {normalizeToWhatsApp, sendWhatsAppDigest} = require("./metaWhatsApp");
    const to = normalizeToWhatsApp(rawPhone);
    if (!to) {
      throw new HttpsError(
        "invalid-argument",
        `Could not parse phone number "${rawPhone}" — use 09XXXXXXXX or +2609XXXXXXXX.`,
      );
    }

    const result = await sendWhatsAppDigest({to, body: body.slice(0, 1600)});
    return {
      status: result.status,
      messageId: result.messageId || null,
      reason: result.reason || null,
      error: result.error || null,
      to,
    };
  },

    sendExpiryReminders: async (request) => {
    const uid = await assertVerifiedAuth(request, "Sign in required.");

    const db = getFirestore();
    const callerSnap = await db.collection("users").doc(uid).get();
    const role = callerSnap.exists ? (callerSnap.data()?.role || "") : "";
    if (role !== "admin" && role !== "superAdmin") {
      throw new HttpsError("permission-denied", "Admin only.");
    }
    // Same bar as every other admin money or messaging action.
    await assertAdminSecondFactor(request, {actorRole: role});

    const {
      normalizeToWhatsApp,
      sendWhatsAppDigest,
      isConfigured,
    } = require("./metaWhatsApp");
    const {
      guardianUidFor, isGuardianLinkFunded, renewalReminderUnwanted,
    } = require("./notifications/subscriptionExpiryReminderCore");
    if (!isConfigured()) {
      return {
        status: "skipped",
        reason: "meta-not-configured",
        sent: 0, skipped: 0, failed: 0, candidates: 0, results: [],
      };
    }

    const COOLDOWN_HOURS = 20;
    const REMIND_FUTURE_DAYS = 3;
    const REMIND_LAPSED_DAYS = 14;
    const now = new Date();
    const cooldownCutoff = new Date(now.getTime() - COOLDOWN_HOURS * 60 * 60 * 1000);
    const futureCutoff = new Date(now.getTime() + REMIND_FUTURE_DAYS * 24 * 60 * 60 * 1000);
    const lapsedCutoff = new Date(now.getTime() - REMIND_LAPSED_DAYS * 24 * 60 * 60 * 1000);

    // Both ends of the window go to the server. With only the upper bound,
    // the range scan returns the OLDEST expiries first, so once more than 200
    // premium accounts had lapsed beyond the window, the page held nothing
    // but out-of-window rows and nobody in the window was ever reminded.
    // Two inequalities on the SAME field need no extra composite index.
    const snap = await db.collection("users")
      .where("premium", "==", true)
      .where("subscriptionExpiry", ">=", Timestamp.fromDate(lapsedCutoff))
      .where("subscriptionExpiry", "<=", Timestamp.fromDate(futureCutoff))
      .limit(200)
      .get();

    const results = [];
    let sent = 0; let skipped = 0; let failed = 0;

    for (const userDoc of snap.docs) {
      const user = userDoc.data() || {};
      // Who this row is about, so the page can name the people not messaged.
      const who = {uid: userDoc.id, name: String(user.displayName || user.email || "").slice(0, 80)};
      const expiry = user.subscriptionExpiry?.toDate?.();
      if (!expiry || expiry < lapsedCutoff) {
        results.push({...who, status: "skipped", reason: "out-of-window"});
        skipped += 1;
        continue;
      }

      // Google Play renews by itself, or the person chose to stop: "renew it"
      // would be wrong for both.
      if (renewalReminderUnwanted(user)) {
        results.push({...who, status: "skipped", reason: "no-renewal-needed"});
        skipped += 1;
        continue;
      }

      const lastSent = user.expiryReminderSentAt?.toDate?.();
      if (lastSent && lastSent > cooldownCutoff) {
        results.push({...who, status: "skipped", reason: "cooldown"});
        skipped += 1;
        continue;
      }

      // PAY-001, Limit 2 (BUG_REPORT.md): a guardian-funded child has no way
      // to pay. Route the WhatsApp nudge to the guardian's OWN phone rather
      // than the child's — which, for a cascaded sibling, may not even
      // exist (`subscriptionPhoneNumber` is only ever set on the account a
      // payment directly credited; see subscriptionExpiryReminderCore.js).
      const guardianUid = guardianUidFor(user, userDoc.id);
      // A plan paid from a guardian pay link has no guardian ACCOUNT to route
      // to, but the number on file is the guardian's: write to it as a
      // message about the child, not as if the child had paid.
      let linkFunded = false;
      if (!guardianUid && user.subscriptionPaymentId) {
        try {
          const paySnap = await db.collection("payments").doc(String(user.subscriptionPaymentId)).get();
          linkFunded = paySnap.exists && isGuardianLinkFunded(paySnap.data());
        } catch (err) {
          console.warn("[sendExpiryReminders] payment lookup failed", err?.message || err);
        }
      }
      const aboutChild = !!guardianUid || linkFunded;
      let rawPhone = user.subscriptionPhoneNumber || user.phoneNumber || "";
      let recipientName = linkFunded ? "" : user.displayName;
      if (guardianUid) {
        const guardianSnap = await db.collection("users").doc(guardianUid).get();
        const guardian = guardianSnap.exists ? (guardianSnap.data() || {}) : null;
        const guardianPhone = guardian?.phoneNumber || guardian?.subscriptionPhoneNumber || "";
        if (!guardianPhone) {
          results.push({...who, status: "skipped", reason: "guardian-no-phone", guardianUid});
          skipped += 1;
          continue;
        }
        rawPhone = guardianPhone;
        recipientName = guardian?.displayName;
      }

      const to = rawPhone ? normalizeToWhatsApp(rawPhone) : null;
      if (!to) {
        results.push({...who, status: "skipped", reason: "no-phone"});
        skipped += 1;
        continue;
      }

      const body = renewalMessage({
        recipientName,
        childName: user.displayName,
        aboutChild,
        planId: user.subscriptionPlan || "",
        isTeacher: user.role === "teacher",
        expiryStr: expiry.toLocaleDateString("en-GB", {
          day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lusaka",
        }),
        isLapsed: expiry < now,
      });

      try {
        const sendResult = await sendWhatsAppDigest({to, body});
        if (sendResult.status === "sent") {
          sent += 1;
          results.push({
            ...who, status: "sent",
            messageId: sendResult.messageId, expiry: expiry.toISOString(),
            guardianUid: guardianUid || null,
          });
          // Stamp the cooldown ONLY on success so a failure doesn't burn
          // the next eligible retry.
          await userDoc.ref.update({
            expiryReminderSentAt: FieldValue.serverTimestamp(),
          });
        } else {
          failed += 1;
          results.push({
            ...who, status: "failed",
            reason: sendResult.reason || sendResult.error || "unknown",
          });
        }
      } catch (err) {
        failed += 1;
        results.push({...who, status: "failed", reason: String(err?.message || err)});
      }
    }

    return {
      status: "ok",
      candidates: snap.size,
      sent, skipped, failed,
      results,
    };
  },
  };
};

/** The plan as the site names it, for a message: "Monthly plan", "Day pass". */
function planWords(planId) {
  const {getPlan} = require("./plans");
  const name = String((getPlan(planId) || {}).name || "").trim();
  if (!name) return "plan";
  return /\b(?:pass|plan|pack)\b/i.test(name) ? name : `${name} plan`;
}

/**
 * The renewal message. It sends people to the plan page, where they pay by
 * themselves and get access at once. (It used to ask for a screenshot of the
 * payment, which nobody has read since payments became automatic.)
 */
function renewalMessage({recipientName, childName, aboutChild, planId, isTeacher, expiryStr, isLapsed}) {
  const firstName = String(recipientName || "").trim().split(" ")[0] || "there";
  const whose = aboutChild ? `${String(childName || "").trim().split(" ")[0] || "Your child"}'s` : "Your";
  const link = `https://zedexams.com/${isTeacher ? "teacher/subscription" : "my-subscription"}`;
  return `Hi ${firstName}! ${whose} ZedExams ${planWords(planId)} ${isLapsed ? "ended" : "ends"} on ${expiryStr}. ` +
    `To ${isLapsed ? "carry on" : "keep it"}, sign in${aboutChild ? " to their account" : ""} at ${link} and renew it there. ` +
    "It opens as soon as the payment goes through. ZedExams";
}
exports.renewalMessage = renewalMessage;
