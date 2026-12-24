/**
 * Payments, billing and subscription-granting callables (Lenco checkout + webhook,
 * Google Play Billing verification, invoice resend, bulk demo trials).
 *
 * Phase 5 batch 3 (docs/phase5-plan.md): the BODIES live here; the builders
 * and their frozen options — region, timeout, memory, secrets, App Check —
 * stay in functions/index.js, where the frozen-surface guard reads them.
 * Moving an option here would move it out of the guard's sight, which is the
 * one thing this phase must not do.
 *
 * Bodies are moved VERBATIM. An extraction PR carries no behaviour change, so
 * that a failure can be attributed to relocation or to behaviour and never
 * both; the audit burn-down items on these same functions are separate PRs.
 *
 * Everything the bodies close over is INJECTED rather than re-required. The
 * secret params (`defineSecret` handles) must be the same instances the
 * builders bind — re-declaring them here would create different objects bound
 * to nothing.
 *
 * These are the phase's highest-risk surface: every one of them either moves
 * money or grants paid access. That is why they were held to last and why the
 * payment-lifecycle emulator and webhook-signature suites gate the batch.
 */
exports.buildPaymentHandlers = (deps) => {
  const {
    CAPABILITY_PURCHASE,
    HttpsError,
    FieldValue,
    Timestamp,
    getAuth,
    getFirestore,
    assertAdminSecondFactor,
    assertLearnerCapability,
    assertMayStartPurchase,
    assertVerifiedAuth,
    cleanString,
    crypto,
    emailSmtpPassword,
    emailSmtpUser,
    googlePlaySaJson,
    lencoApiKeyValue,
    lencoEmailSecrets,
    raisePlayConfigError,
    recordAppCheckCallable,
    shouldSendWebhookAlert,
  } = deps;

  /**
   * Lenco says a payment was collected: turn the access on, and say what
   * actually happened. "successful" is returned ONLY when the access is on.
   *
   * Both other outcomes are reported as "pending", never "failed": the money
   * HAS left the buyer, and an installed app answers "failed" with "No money
   * was taken, try again", which would charge them twice.
   *  - the activation threw: the webhook, the next poll or the Till sweep
   *    finishes it, so the buyer is told to wait;
   *  - the amount did not match, so the activation was withheld: nobody but an
   *    admin can finish it. `needsSupport` tells the buyer to contact us, and
   *    the admins are alerted the first time.
   */
  const settleCollected = async ({paymentId, data = {}, alreadyMismatched = false, label}) => {
    const {activateSubscriptionFromPayment} = require("./subscriptionActivation");
    const {PAID_NOT_ACTIVE_MESSAGE, PAID_NEEDS_SUPPORT_MESSAGE} = require("./paymentInitiationCore");
    let result;
    try {
      // Lenco's reported amount goes along so activation checks it against the
      // charged one (same guard as the webhook + Till paths; undefined skips it).
      result = await activateSubscriptionFromPayment({
        paymentId, lencoStatus: "successful",
        collectedAmount: data.amount, collectedCurrency: data.currency,
        emailSecrets: lencoEmailSecrets(),
      });
    } catch (err) {
      console.error(`[${label}] activation failed`, err);
      return {status: "pending", message: PAID_NOT_ACTIVE_MESSAGE};
    }
    if (result?.ok !== false) return {status: "successful"};

    const mm = result.amountMismatch || {};
    console.error(`[${label}] activation withheld`, {paymentId, reason: mm.reason || result.reason});
    if (!alreadyMismatched) {
      try {
        const {sendOpsAlert} = require("./opsAlert");
        await sendOpsAlert({
          title: "Lenco payment amount mismatch: activation blocked",
          severity: "critical",
          lines: [
            `Payment: ${paymentId}`,
            `User: ${mm.userId || "(unknown)"}`,
            `Reason: ${mm.reason || result.reason || "amount mismatch"}`,
            "The buyer was NOT granted access and has been told to contact support. " +
              "Verify the collection in Lenco and resolve the payment manually.",
          ],
        });
      } catch (_alertErr) { /* alerting is best-effort */ }
    }
    return {status: "pending", needsSupport: true, message: PAID_NEEDS_SUPPORT_MESSAGE};
  };

  // A learner plan is refused when the account it is FOR is a teacher's. See
  // paymentInitiationCore.planReceiverProblem.
  const refuseWrongReceiver = (plan, receiverRole) => {
    const {planReceiverProblem} = require("./paymentInitiationCore");
    const message = planReceiverProblem({plan, receiverRole});
    if (message) throw new HttpsError("permission-denied", message, {reason: "teacher-account"});
  };

  return {
    resendInvoiceEmail: async (request) => {
      const uid = await assertVerifiedAuth(request, "Sign in required.");

      // An invoice is a ZMW amount and a plan name, so the same population
      // refused checkout is refused a copy of one. Ownership is a different
      // question from age and answers only half of this: the invoice IS the
      // learner's own, and that is exactly why the ownership check passes.
      //
      // No-ops for teachers, parents, admins and adult learners — they all
      // resolve to the full capability set — so the admin branch below still
      // reaches every invoice.
      await assertLearnerCapability(uid, CAPABILITY_PURCHASE);

      const invoiceId = String(request.data?.invoiceId || "").trim();
      if (!invoiceId) throw new HttpsError("invalid-argument", "invoiceId is required.");

      // Authorization: admin always; otherwise the buyer of this
      // invoice. (A teacher viewing /admin/payments has admin role
      // already; a parent should never reach this callable but the
      // ownership check costs us nothing extra.)
      const db = getFirestore();
      const callerSnap = await db.collection("users").doc(uid).get();
      const callerRole = callerSnap.exists ? (callerSnap.data() || {}).role : null;
      const isAdmin = callerRole === "admin" || callerRole === "superAdmin";

      const invoiceSnap = await db.collection("invoices").doc(invoiceId).get();
      if (!invoiceSnap.exists) {
        throw new HttpsError("not-found", "Invoice not found.");
      }
      const invoice = invoiceSnap.data() || {};
      if (!isAdmin && invoice.userId !== uid) {
        throw new HttpsError("permission-denied", "Only the buyer or an admin can resend this invoice.");
      }

      const {resendInvoiceEmail: resendInvoiceEmailHelper} = require("./invoiceGenerator");
      const result = await resendInvoiceEmailHelper({
        invoiceId,
        senderEmail: emailSmtpUser.value() || process.env.EMAIL_SMTP_USER || "",
        senderPassword: emailSmtpPassword.value() || process.env.EMAIL_SMTP_PASSWORD || "",
        requestedByUid: uid,
      });

      if (!result.ok) {
        throw new HttpsError(
            "failed-precondition",
            result.reason || "Could not resend the invoice.",
        );
      }
      return {ok: true, emailedTo: result.emailedTo};
    },

    getUpgradeQuote: async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in first.");

      // A QUOTE IS A PRICE. `initiateLencoPayment` below refuses an
      // unapproved under-18 learner because purchase is a gated capability;
      // the callable that says what the purchase COSTS was left open, so a
      // child's token could ask for the kwacha figure directly even after
      // the screens stopped showing it. Play's Families policy and the
      // published /child-safety page are about the price reaching the child,
      // not about which component renders it — so the gate belongs on both.
      //
      // Before the plan lookup, so a refused call costs nothing.
      //
      // `assertMayStartPurchase`, not the strict gate: a quote is the step
      // BEFORE a payment, and a payment is what resolves a pending approval
      // (see consentGuard.assertMayStartPurchase). A declined account is still
      // refused.
      await assertMayStartPurchase(uid);

      const {getPlan, retiredPlanMessage} = require("./plans");
      const planId = cleanString(request.data?.planId, 60);
      const plan = getPlan(planId);
      if (!plan) throw new HttpsError("invalid-argument", "Unknown plan.");
      if (plan.retired) throw new HttpsError("failed-precondition", retiredPlanMessage(plan), {reason: "plan-retired"});

      const db = getFirestore();
      const userSnap = await db.collection("users").doc(uid).get();
      const user = userSnap.exists ? (userSnap.data() || {}) : {};
      // A quote for a linked child is about the child, whose link is checked
      // when the payment starts; every other quote is for the caller.
      if (!request.data?.beneficiaryUid) refuseWrongReceiver(plan, user.role);
      const {quoteUpgradeForUser, projectRenewalDate} = require("./subscriptionUpgrade");
      const quote = quoteUpgradeForUser(user, planId);
      const renewal = projectRenewalDate(user, planId);
      return {
        planId,
        currency: "ZMW",
        amountZMW: quote.isUpgrade ? quote.amountZMW : Number(plan.priceZMW),
        fullPriceZMW: Number(plan.priceZMW),
        isUpgrade: quote.isUpgrade,
        daysRemaining: quote.daysRemaining,
        renewalDate: renewal ? renewal.toISOString() : null,
        quotedAt: new Date().toISOString(),
      };
    },

    initiateLencoPayment: async (request) => {
      const trustedLinkFields = (req) => {
        const t = req && req.trustedPaymentFields;
        const id = t && typeof t.guardianRequestId === "string" ? t.guardianRequestId.trim() : "";
        return id ? {guardianRequestId: id, startedVia: "guardian_link"} : {};
      };
      const uid = await assertVerifiedAuth(request, "Please sign in first.");

      // PURCHASE IS A GATED CAPABILITY. An unapproved under-18 learner
      // must be refused checkout when the callable is invoked DIRECTLY,
      // not merely shown no price — which is what the published
      // /child-safety page commits us to and what a Families reviewer
      // tests. `assertLearnerCapability` no-ops for teachers, parents and
      // adult learners (they resolve to the full capability set), so this
      // is a refusal for exactly one population.
      //
      // It sits before the provider is even constructed: a refused call
      // should cost nothing and leave no payments document behind.
      //
      // A learner whose guardian has NOT YET approved may start the payment —
      // `assertMayStartPurchase` lets pending/expired/migrating accounts
      // through and refuses a declined or unreadable one. The approval is
      // recorded only once Lenco confirms the charge (subscriptionActivation),
      // so a prompt nobody approves grants nothing.
      await assertMayStartPurchase(uid);

      const lenco = require("./paymentProvider").getPaymentProvider();
      const {getPlan, retiredPlanMessage} = require("./plans");

      const planId = cleanString(request.data?.planId, 60);
      const requestedMethod = cleanString(request.data?.method, 20);
      if (requestedMethod === "card") {
        throw new HttpsError(
            "failed-precondition",
            "Card checkout is currently unavailable. Please use Mobile Money.",
        );
      }
      const method = "mobile_money";
      const plan = getPlan(planId);
      if (!plan) throw new HttpsError("invalid-argument", "Unknown plan.");
      if (plan.retired) throw new HttpsError("failed-precondition", retiredPlanMessage(plan), {reason: "plan-retired"});

      const apiKey = lencoApiKeyValue();
      if (!apiKey) {
        throw new HttpsError("failed-precondition", "Payments are not configured yet. Please try again later.");
      }

      const db = getFirestore();
      const userSnap = await db.collection("users").doc(uid).get();
      const user = userSnap.exists ? (userSnap.data() || {}) : {};
      const bearer = process.env.LENCO_FEE_BEARER === "customer" ? "customer" : "merchant";

      // Validate the destination BEFORE any write — an invalid number should
      // never mint a payments doc.
      const rawPhone = cleanString(request.data?.phone, 20);
      const phoneNumber = lenco.normalizePhone(rawPhone);
      if (!phoneNumber) {
        throw new HttpsError("invalid-argument", "Enter a valid Zambian mobile number, e.g. 097 123 4567.");
      }
      const operator = cleanString(request.data?.operator, 12).toLowerCase() || lenco.detectOperator(rawPhone);
      if (!operator) {
        throw new HttpsError("invalid-argument", "Could not detect your mobile money operator — please choose one.");
      }

      // ── Is this a guardian buying for a child? ────────────────────────
      //
      // Authorised from the server's own read of parentLinks, before
      // anything is written or charged. The client sends a uid and nothing
      // more; a client that could name any beneficiary could credit a
      // stranger's account.
      //
      // The lookup lives in guardianBillingAuth so the Google Play rail
      // asks the same question of the same data — see that module's
      // docblock for why a second copy here would be the dangerous kind
      // of fork.
      const {guardianPaymentFields} = require("./guardianBillingCore");
      const {authoriseGuardianPurchase} = require("./guardianBillingAuth");

      const guardianAuth = await authoriseGuardianPurchase({
        db,
        payerUid: uid,
        beneficiaryUid: request.data?.beneficiaryUid,
        guardianRequestId: request.data?.guardianRequestId,
        logLabel: "initiateLencoPayment",
      });
      if (!guardianAuth.ok) {
        throw new HttpsError(guardianAuth.code, guardianAuth.message, {reason: guardianAuth.reason});
      }
      const {beneficiaryUid, beneficiary, guardianRequestId} = guardianAuth;
      refuseWrongReceiver(plan, (beneficiaryUid ? beneficiary : user)?.role);

      // ── Already paying on the other rail? ─────────────────────────────
      //
      // Neither rail can see the other's charge, so a parent who paid on
      // Android and then opens the website would otherwise be shown a Buy
      // button and pay twice — every month, because a Play subscription
      // renews itself. The browser hides the button using this same
      // module; this is the half that actually refuses.
      {
        const {RAIL, decideCrossRail, crossRailMessage} =
          await import("./shared/billing/crossRailCore.js");
        const payerSnap = await db.collection("users").doc(uid).get();
        const verdict = decideCrossRail({
          rail: RAIL.LENCO,
          accounts: [
            {who: "payer", user: payerSnap.exists ? payerSnap.data() : null},
            ...(beneficiary ? [{who: "child", user: beneficiary}] : []),
          ],
        });
        if (!verdict.allowed) {
          console.warn("[initiateLencoPayment] refused — active on the other rail", {
            uid, who: verdict.who, existingRail: verdict.existing?.rail,
          });
          throw new HttpsError("failed-precondition", crossRailMessage(verdict), {
            reason: verdict.reason,
            existingRail: verdict.existing?.rail || null,
          });
        }
      }

      // Pro → Max upgrade: charge ONLY the prorated daily-rate difference for the
      // days the teacher has left, and keep their existing renewal date (the
      // activation step preserves the expiry when isUpgrade is set). Recomputed
      // server-side from the user record so the client can never dictate the
      // prorated amount.
      //
      // A GUARDIAN payment is never an upgrade, and the reason is the line
      // above: the quote is computed from the PAYER's subscription. A parent
      // holding an active plan would be quoted a few kwacha of tier
      // difference and their child would receive a full fresh period for it.
      // Guardian purchases pay full plan price. (guardianPaymentFields also
      // writes `isUpgrade: false` explicitly, so the activation branch cannot
      // pick one up from anywhere else either.)
      const {quoteUpgradeForUser, projectRenewalDate} = require("./subscriptionUpgrade");
      const quote = beneficiaryUid ?
        {isUpgrade: false, amountZMW: Number(plan.priceZMW)} :
        quoteUpgradeForUser(user, planId);
      const amount = quote.isUpgrade ? quote.amountZMW : Number(plan.priceZMW);

      // Displayed-price integrity: when the client echoes the amount it showed
      // (from getUpgradeQuote), refuse to charge a different one — the client
      // must refresh its quote and re-confirm with the buyer. Legacy clients
      // that send nothing skip the check (the server amount is charged either
      // way; this only protects the display promise).
      //
      // "Check again" is the exception to doing this first: a Pro to Max step
      // that went through leaves the teacher on Max, where the same plan costs
      // the full price, so the amounts differ BECAUSE they already paid. That
      // tap looks for the earlier payment before the price is compared.
      const {
        decideLockedInitiation, resolveCheckAgainMs, quoteMismatch, reuseInitiationMessage, statusLookupMessage,
        classifyStatusCheck, isAmbiguousInitiationError, UNKNOWN_LENCO_STATUS,
      } = require("./paymentInitiationCore");
      const checkAgainMs = resolveCheckAgainMs(request.data);
      const refuseChangedQuote = () => {
        if (quoteMismatch(request.data?.expectedAmountZMW, amount)) {
          const renewal = projectRenewalDate(user, planId);
          throw new HttpsError(
              "failed-precondition",
              "The amount for this purchase has changed. Please review the updated amount.",
              {
                code: "quote-changed",
                amountZMW: amount,
                fullPriceZMW: Number(plan.priceZMW),
                isUpgrade: quote.isUpgrade,
                daysRemaining: quote.daysRemaining,
                renewalDate: renewal ? renewal.toISOString() : null,
              },
          );
        }
      };
      if (checkAgainMs == null) refuseChangedQuote();

      const upgradeFields = quote.isUpgrade ? {
        isUpgrade: true,
        upgradeFromPlanId: quote.fromPlanId,
        fullPriceZMW: Number(plan.priceZMW),
        proratedDaysRemaining: quote.daysRemaining,
        // Capture the renewal date at quote time. Activation pins an upgrade to
        // THIS date (not a fresh period), so a webhook that lands after the sub has
        // lapsed can't grant a full month for the prorated price.
        ...(quote.expiry ? {intendedExpiry: Timestamp.fromDate(quote.expiry)} : {}),
      } : {};

      // Duplicate-initiation protection — ATOMIC. paymentLocks/{uid} points at
      // the user's latest payment attempt (server-only collection: no Firestore
      // rule matches it, so clients are default-denied). Inside one transaction
      // we read the lock + the payment doc it points at, decide via the pure
      // rules in paymentInitiationCore, and either return that attempt (same
      // reference — double-tap, second tab, second device, repeated invocation,
      // retry after a lost response) or create the new payment doc AND move the
      // lock in the same commit. Concurrent requests serialize on the lock doc,
      // so Lenco can never receive two initiations for one purchase attempt,
      // and an attempt whose first response was lost after SUCCESS comes back
      // as already-paid instead of charging twice.
      //
      // The payment doc id IS the Lenco reference, so the webhook resolves the
      // doc by a direct lookup (no query/index).
      const lockRef = db.collection("paymentLocks").doc(uid);
      const newPayRef = db.collection("payments").doc();
      const readLocked = async (tx) => {
        const lockSnap = await tx.get(lockRef);
        const lock = lockSnap.exists ? (lockSnap.data() || {}) : null;
        let existing = null;
        if (lock?.paymentId) {
          const paySnap = await tx.get(db.collection("payments").doc(String(lock.paymentId)));
          if (paySnap.exists) existing = {id: paySnap.id, data: paySnap.data() || {}};
        }
        return decideLockedInitiation({existing, planId, phone: rawPhone, beneficiaryUid, checkAgainMs});
      };
      const runLockedInitiation = () => db.runTransaction(async (tx) => {
        const decision = await readLocked(tx);
        if (decision.action !== "create") return decision;

        tx.set(newPayRef, {
          userId: uid,
          displayName: user.displayName || "",
          email: user.email || "",
          userRole: user.role || "learner",
          planId,
          planName: plan.name,
          amountZMW: amount,
          currency: "ZMW",
          provider: "lenco",
          method,
          phoneNumber,
          operator,
          paymentReference: "",
          status: "pending",
          lencoStatus: "pending",
          ...upgradeFields,
          // Written LAST so `isUpgrade: false` wins over upgradeFields —
          // which is inert here anyway, since a beneficiary payment never
          // gets an upgrade quote — rather than depending on the order of
          // two spreads staying what it is today.
          ...guardianPaymentFields({
            beneficiaryUid,
            beneficiaryName: beneficiary?.displayName,
            guardianRequestId,
          }),
          // Set ONLY by guardianUnlock/linkPayment.js, on a request object it
          // builds itself after verifying the pay-link token. A real callable
          // request has no such property and a client cannot add one, so this
          // is not a field the caller can choose. Written in the SAME commit
          // that creates the payment, so activation (webhook or poll) can never
          // observe the payment without it.
          ...trustedLinkFields(request),
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.set(lockRef, {
          paymentId: newPayRef.id,
          userId: uid,
          planId,
          phoneNumber,
          beneficiaryUid: beneficiaryUid || null,
          createdAt: FieldValue.serverTimestamp(),
        });
        return {action: "created"};
      });

      // An earlier attempt at this purchase never settled and its prompt may
      // still be live (see decideLockedInitiation's `verify`). Ask Lenco about
      // it before starting a second collection. Returns the reply for the
      // client when the earlier attempt is still going or already paid, or
      // null once it is settled as not paid and a new attempt may start.
      const settleUnclearAttempt = async (payment) => {
        const prevRef = db.collection("payments").doc(payment.id);
        let response = null;
        let error = null;
        try {
          response = await lenco.getCollectionStatus({apiKey, reference: payment.id});
        } catch (err) {
          error = err;
        }
        const verdict = classifyStatusCheck({response, error});
        const data = response?.data || {};

        if (verdict === "paid") {
          const settled = await settleCollected({
            paymentId: payment.id, data, label: "initiateLencoPayment",
            alreadyMismatched: payment.data.status === "amount_mismatch",
          });
          const active = settled.status === "successful";
          return {
            paymentId: payment.id,
            reference: payment.id,
            requiresOtp: false,
            amountZMW: Number(payment.data.amountZMW) || amount,
            reused: true,
            ...(active ? {
              alreadyPaid: true,
              message: "Your earlier payment went through — your access is active.",
            } : {}),
            ...settled,
            authorization: null,
          };
        }
        if (verdict === "pending") {
          const lencoStatus = String(data.status || "pending");
          await prevRef.update({
            lencoStatus,
            ...(data.id ? {lencoCollectionId: data.id} : {}),
            ...(data.message ? {lencoMessage: data.message} : {}),
          }).catch(() => {});
          return {
            paymentId: payment.id,
            reference: payment.id,
            status: lencoStatus,
            requiresOtp: lencoStatus === "otp-required",
            amountZMW: Number(payment.data.amountZMW) || amount,
            reused: true,
            message: reuseInitiationMessage(lencoStatus, data.message || payment.data.lencoMessage),
            authorization: null,
          };
        }
        if (verdict === "failed") {
          const {markPaymentFailed} = require("./subscriptionActivation");
          await markPaymentFailed({
            paymentId: payment.id, lencoStatus: "failed",
            reason: data.reasonForFailure || data.message || "",
          }).catch(() => {});
          return null;
        }
        if (verdict === "not-found") {
          // Lenco has no such collection, so nothing can still be charged.
          // Closed quietly: the buyer already saw this attempt fail to start.
          await prevRef.update({
            status: "failed",
            lencoStatus: "failed",
            failureReason: "Lenco has no record of this collection.",
          }).catch(() => {});
          return null;
        }
        // Could not tell. Starting another collection now risks a second
        // charge, so refuse; the webhook or the Till sweep will settle it.
        console.warn("[initiateLencoPayment] earlier attempt could not be checked", {
          paymentId: payment.id, status: error?.status, message: error?.message,
        });
        throw new HttpsError(
            "unavailable",
            "We're still checking your last payment. Please wait a minute, then try again.",
            {code: "payment-unclear"},
        );
      };

      // The reply for an attempt the lock already holds, or null when it holds
      // none that can be reused.
      const replyFromLock = (outcome) => {
        if (outcome.action === "reuse-paid") {
          const existing = outcome.payment.data;
          return {
            paymentId: outcome.payment.id,
            reference: outcome.payment.id,
            status: "successful",
            requiresOtp: false,
            amountZMW: Number(existing.amountZMW) || amount,
            reused: true,
            alreadyPaid: true,
            message: "This payment was already completed — your access is active.",
            authorization: null,
          };
        }
        if (outcome.action === "reuse-pending") {
          const existing = outcome.payment.data;
          const existingStatus = String(existing.lencoStatus || "pending");
          const reuseMessage = reuseInitiationMessage(existingStatus, existing.lencoMessage);
          return {
            paymentId: outcome.payment.id,
            reference: outcome.payment.id,
            status: existingStatus,
            requiresOtp: existingStatus === "otp-required",
            amountZMW: Number(existing.amountZMW) || amount,
            reused: true,
            message: reuseMessage,
            authorization: null,
          };
        }
        return null;
      };

      if (checkAgainMs != null) {
        const found = await db.runTransaction(readLocked);
        const reply = found.action === "verify" ?
          await settleUnclearAttempt(found.payment) :
          replyFromLock(found);
        if (reply) return reply;
        // Nothing was paid and nothing is waiting, so this starts a payment:
        // now the price shown must be the price charged.
        refuseChangedQuote();
      }

      let outcome = await runLockedInitiation();
      if (outcome.action === "verify") {
        const reply = await settleUnclearAttempt(outcome.payment);
        if (reply) return reply;
        outcome = await runLockedInitiation();
        // Another request moved the lock between the two transactions.
        if (outcome.action === "verify") {
          throw new HttpsError(
              "unavailable",
              "We're still checking your last payment. Please wait a minute, then try again.",
              {code: "payment-unclear"},
          );
        }
      }

      const reused = replyFromLock(outcome);
      if (reused) return reused;

      const payRef = newPayRef;
      const reference = payRef.id;

      try {
        const resp = await lenco.initiateMobileMoneyCollection({apiKey, operator, phone: phoneNumber, amount, reference, bearer});

        const data = resp?.data || {};
        const lencoStatus = String(data.status || "pending");
        const lencoMessage = data.message || resp?.message || null;
        await payRef.update({
          lencoStatus,
          lencoCollectionId: data.id || null,
          ...(lencoMessage ? {lencoMessage} : {}),
          ...(phoneNumber ? {phoneNumber} : {}),
          ...(operator ? {operator} : {}),
        });

        let settled = {};
        if (lencoStatus === "successful") {
          settled = await settleCollected({paymentId: reference, data, label: "initiateLencoPayment"});
        } else if (lencoStatus === "failed") {
          const {markPaymentFailed} = require("./subscriptionActivation");
          await markPaymentFailed({paymentId: reference, lencoStatus, reason: data.reasonForFailure || data.message || ""})
              .catch(() => {});
        }

        return {
          paymentId: reference,
          reference,
          status: lencoStatus,
          requiresOtp: lencoStatus === "otp-required",
          amountZMW: amount,
          message: lencoMessage,
          ...settled,
          authorization: null,
        };
      } catch (err) {
        // A network error, timeout, 5xx or 429 does not tell us whether Lenco
        // started the collection. Marking it failed would let the next tap
        // start a second one beside it — two prompts, possibly two charges —
        // so it stays pending as "unknown" and the next attempt asks Lenco.
        if (!(err instanceof HttpsError) && isAmbiguousInitiationError(err)) {
          await payRef.update({
            lencoStatus: UNKNOWN_LENCO_STATUS,
            failureReason: String(err?.message || err).slice(0, 300),
          }).catch(() => {});
          console.error("[initiateLencoPayment] Lenco call ended without a clear answer", {
            code: err?.code, status: err?.status, message: err?.message,
          });
          throw new HttpsError(
              "unavailable",
              "We couldn't confirm the payment started. If a prompt appears on your phone, " +
              "approve it. Otherwise wait a minute, then try again.",
              {code: "payment-unclear"},
          );
        }
        await payRef.update({
          status: "failed",
          lencoStatus: "failed",
          failureReason: String(err?.message || err).slice(0, 300),
        }).catch(() => {});
        if (err instanceof HttpsError) throw err;
        // Surface Lenco's actual rejection reason (auth, operator, phone,
        // amount, account-not-enabled, …) so the buyer and support see WHY
        // instead of an opaque "try again". err.body holds Lenco's JSON.
        console.error("[initiateLencoPayment] Lenco error", {
          code: err?.code, message: err?.message, body: err?.body,
        });
        const detail = typeof err?.message === "string" && err.message ?
          `: ${err.message.slice(0, 160)}` :
          ".";
        throw new HttpsError("internal", `Could not start the payment${detail}`);
      }
    },

    submitLencoOtp: async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in first.");

      const paymentId = cleanString(request.data?.paymentId, 60);
      const otp = cleanString(request.data?.otp, 12);
      if (!paymentId || !otp) {
        throw new HttpsError("invalid-argument", "Payment reference and OTP are required.");
      }

      const db = getFirestore();
      const payRef = db.collection("payments").doc(paymentId);
      const snap = await payRef.get();
      if (!snap.exists || (snap.data() || {}).userId !== uid) {
        throw new HttpsError("permission-denied", "This payment is not yours.");
      }

      const apiKey = lencoApiKeyValue();
      if (!apiKey) throw new HttpsError("failed-precondition", "Payments are not configured.");

      const lenco = require("./paymentProvider").getPaymentProvider();
      let resp;
      try {
        resp = await lenco.submitMobileMoneyOtp({apiKey, reference: paymentId, otp});
      } catch (err) {
        throw new HttpsError("invalid-argument", err?.message || "The code could not be verified. Please try again.");
      }

      const data = resp?.data || {};
      const lencoStatus = String(data.status || "pending");
      await payRef.update({lencoStatus}).catch(() => {});

      if (lencoStatus === "successful") {
        return {
          ...(await settleCollected({
            paymentId, data, label: "submitLencoOtp",
            alreadyMismatched: (snap.data() || {}).status === "amount_mismatch",
          })),
          requiresOtp: false,
        };
      } else if (lencoStatus === "failed") {
        const {markPaymentFailed} = require("./subscriptionActivation");
        await markPaymentFailed({paymentId, lencoStatus, reason: data.reasonForFailure || ""}).catch(() => {});
      }

      return {status: lencoStatus, requiresOtp: lencoStatus === "otp-required"};
    },

    getLencoPaymentStatus: async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in first.");

      const paymentId = cleanString(request.data?.paymentId, 60);
      if (!paymentId) throw new HttpsError("invalid-argument", "Payment reference is required.");

      const db = getFirestore();
      const payRef = db.collection("payments").doc(paymentId);
      const snap = await payRef.get();
      if (!snap.exists) throw new HttpsError("not-found", "Payment not found.");
      const pay = snap.data() || {};
      const callerSnap = await db.collection("users").doc(uid).get();
      const callerRole = callerSnap.exists ? (callerSnap.data() || {}).role : null;
      const isAdmin = callerRole === "admin" || callerRole === "superAdmin";
      if (pay.userId !== uid && !isAdmin) {
        throw new HttpsError("permission-denied", "This payment is not yours.");
      }

      // Already activated — short-circuit without hitting Lenco.
      if (pay.status === "successful" || pay.status === "confirmed") {
        return {status: "successful"};
      }

      const apiKey = lencoApiKeyValue();
      if (!apiKey) throw new HttpsError("failed-precondition", "Payments are not configured.");

      const {
        statusLookupMessage, PAID_NOT_ACTIVE_MESSAGE, PAID_NEEDS_SUPPORT_MESSAGE,
      } = require("./paymentInitiationCore");
      const lenco = require("./paymentProvider").getPaymentProvider();
      let resp;
      try {
        resp = await lenco.getCollectionStatus({apiKey, reference: paymentId});
      } catch (err) {
        // Transient lookup failure — report the last known status so the
        // client keeps polling rather than erroring out.
        console.warn("[getLencoPaymentStatus] lookup failed", err?.message);
        const lastStatus = pay.lencoStatus || "pending";
        // Lenco collected it, but this doc is not settled (checked above), so
        // the access is not on. Saying "successful" here would be a lie.
        if (pay.status === "amount_mismatch") {
          return {status: "pending", needsSupport: true, message: PAID_NEEDS_SUPPORT_MESSAGE};
        }
        if (lastStatus === "successful") {
          return {status: "pending", message: PAID_NOT_ACTIVE_MESSAGE};
        }
        return {
          status: lastStatus,
          message: statusLookupMessage({
            freshMessage: null, currentStatus: lastStatus,
            persistedStatus: pay.lencoStatus, persistedMessage: pay.lencoMessage,
          }),
        };
      }

      const data = resp?.data || {};
      const lencoStatus = String(data.status || pay.lencoStatus || "pending");
      const lencoMessage = statusLookupMessage({
        freshMessage: data.message, currentStatus: lencoStatus,
        persistedStatus: pay.lencoStatus, persistedMessage: pay.lencoMessage,
      });
      await payRef.update({lencoStatus, ...(lencoMessage ? {lencoMessage} : {})}).catch(() => {});

      if (lencoStatus === "successful") {
        return settleCollected({
          paymentId, data, label: "getLencoPaymentStatus",
          alreadyMismatched: pay.status === "amount_mismatch",
        });
      }
      if (lencoStatus === "failed") {
        const {markPaymentFailed} = require("./subscriptionActivation");
        await markPaymentFailed({paymentId, lencoStatus, reason: data.reasonForFailure || ""}).catch(() => {});
      }
      return {status: lencoStatus, requiresOtp: lencoStatus === "otp-required", message: lencoMessage};
    },

    recoverMyPendingPayments: async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in first.");

      const apiKey = lencoApiKeyValue();
      if (!apiKey) throw new HttpsError("failed-precondition", "Payments are not configured.");

      const lenco = require("./paymentProvider").getPaymentProvider();
      const {activateSubscriptionFromPayment, markPaymentFailed} = require("./subscriptionActivation");
      const {reconcilePendingPayments} = require("./agents/runners/till");

      const summary = await reconcilePendingPayments({
        db: getFirestore(),
        apiKey,
        getCollectionStatus: lenco.getCollectionStatus,
        activate: activateSubscriptionFromPayment,
        markFailed: markPaymentFailed,
        emailSecrets: lencoEmailSecrets(),
        userId: uid,
        // The user explicitly waited and asked — don't skip fresh payments.
        minAgeMs: 0,
        maxPerRun: 20,
      });

      // A mismatch found here is parked, so the hourly sweep never sees it.
      const {tillMismatchAlert} = require("./agents/cronCore");
      const alert = tillMismatchAlert(summary);
      if (alert) {
        try {
          const {sendOpsAlert} = require("./opsAlert");
          await sendOpsAlert(alert);
        } catch (_alertErr) { /* alerting is best-effort */ }
      }

      return {
        recovered: summary.recovered.length,
        stillPending: summary.stillPending,
        failedClosed: summary.failedClosed.length,
        checked: summary.checked,
      };
    },

    verifyGooglePlayPurchase: async (request) => {
      await recordAppCheckCallable(request, "verifyGooglePlayPurchase");
      const uid = await assertVerifiedAuth(request, "Please sign in first.");

      const saJson = googlePlaySaJson.value() || process.env.GOOGLE_PLAY_SA_JSON || "";
      if (!saJson.trim()) {
        console.error("[verifyGooglePlayPurchase] GOOGLE_PLAY_SA_JSON is empty");
        await raisePlayConfigError({uid, reason: "sa-json-missing",
          message: "GOOGLE_PLAY_SA_JSON secret is empty"});
      }

      const raw = Array.isArray(request.data?.purchases) ? request.data.purchases : [];
      const purchases = raw
          .map((p) => ({
            purchaseToken: String(p?.purchaseToken || "").slice(0, 2000),
            productId: String(p?.productId || "").slice(0, 200),
          }))
          .filter((p) => p.purchaseToken);
      if (!purchases.length || purchases.length > 10) {
        throw new HttpsError("invalid-argument", "Send between 1 and 10 purchases to verify.");
      }
      const source = request.data?.source === "restore" ? "restore" : "purchase";

      // ── Is this a guardian buying for a child? ────────────────────────
      //
      // The Android parent checkout sends the child it is buying for, the
      // same way the web one does. Authorised HERE against the server's own
      // read of parentLinks, through the SAME module the Lenco initiate
      // uses — a second copy of "who may spend a parent's money" is the one
      // fork whose halves keep working on different rules until a family
      // disputes a charge.
      //
      // A RESTORE sends no beneficiary: it enumerates whatever the Google
      // account owns and has no idea who any of it was for. That means a
      // purchase whose verification was interrupted and later restored
      // credits the PAYER rather than the named child — the child is still
      // unlocked, via the guardian cascade, so the failure costs the
      // receipt's "for Mutinta" line and nothing else.
      const {authoriseGuardianPurchase} = require("./guardianBillingAuth");
      const guardianAuth = await authoriseGuardianPurchase({
        db: getFirestore(),
        payerUid: uid,
        beneficiaryUid: request.data?.beneficiaryUid,
        guardianRequestId: request.data?.guardianRequestId,
        logLabel: "verifyGooglePlayPurchase",
      });
      if (!guardianAuth.ok) {
        throw new HttpsError(guardianAuth.code, guardianAuth.message, {reason: guardianAuth.reason});
      }

      const play = require("./googlePlayBilling");
      let accessToken;
      try {
        accessToken = await play.getAccessToken(saJson);
      } catch (err) {
        console.error("[verifyGooglePlayPurchase] token error", err);
        await raisePlayConfigError({uid,
          reason: err?.reason || "token-fetch-failed",
          message: String(err?.message || err)});
      }

      const results = [];
      for (const p of purchases) {
        try {
          const r = await play.verifyAndApplyPurchase({
            uid,
            purchaseToken: p.purchaseToken,
            // Chooses the Play endpoint (subscription vs one-time pass).
            // Every fact used to grant still comes from Google's response.
            productId: p.productId,
            accessToken,
            emailSecrets: lencoEmailSecrets(),
            beneficiaryUid: guardianAuth.beneficiaryUid,
            beneficiaryName: guardianAuth.beneficiary?.displayName || null,
            guardianRequestId: guardianAuth.guardianRequestId,
          });
          results.push(r);
        } catch (err) {
          if (err instanceof play.PlayConfigError) {
            console.error("[verifyGooglePlayPurchase] config error", err);
            await raisePlayConfigError({uid,
              reason: err.reason || "config",
              message: String(err.message || err)});
          }
          // Per-token failures (Google 5xx, transient network) become result
          // statuses so one bad token can't abort a multi-token restore.
          console.error("[verifyGooglePlayPurchase] verify failed", err);
          results.push({status: "error", productId: p.productId || null});
        }
      }
      console.log(`[verifyGooglePlayPurchase] uid=${uid} source=${source} ` +
        `results=${results.map((r) => r.status).join(",")}`);

      // Every result failed with a transient error → tell the client to retry
      // rather than pretending the verification concluded.
      if (results.length && results.every((r) => r.status === "error")) {
        throw new HttpsError("unavailable", "Could not reach Google Play. Please try again.");
      }

      return {results, verifiedAt: new Date().toISOString()};
    },

    lencoWebhook: async (req, res) => {
      if (req.method !== "POST") {
        res.status(405).send("Use POST.");
        return;
      }

      const lenco = require("./paymentProvider").getPaymentProvider();
      const signature = req.get("x-lenco-signature") || req.get("X-Lenco-Signature");
      const ok = lenco.verifyWebhookSignature({
        rawBody: req.rawBody,
        signature,
        apiToken: lencoApiKeyValue(),
        webhookKey: process.env.LENCO_WEBHOOK_KEY || "",
      });
      if (!ok) {
        console.warn("[lencoWebhook] rejected: bad or missing signature");
        res.status(401).send("invalid signature");
        return;
      }

      // Processed-event ledger (SECURITY_ENDPOINT_AUDIT §4.1) — after the
      // signature check, so an unsigned payload can never write a ledger row
      // and thereby suppress the genuine delivery it was forged to shadow.
      //
      // Identity is reference + type + status, NOT the collection id: Lenco
      // sends pending and then successful for one payment, both carrying the
      // same id, and dropping the second would leave a paid buyer without
      // access. Fails open — activation is already idempotent, so processing a
      // duplicate is safe, while refusing a real one is not.
      const {claimWebhookEvent, releaseWebhookEvent} = require("./webhookEventLedger");
      let claimedKey = null;
      {
        const {lencoEventParts, PROVIDERS} = require("./webhookEventLedgerCore");
        const body = req.body || {};
        const claim = await claimWebhookEvent({
          db: getFirestore(),
          provider: PROVIDERS.LENCO,
          parts: lencoEventParts(body),
          meta: {
            reference: body?.data?.reference || body?.data?.id || null,
            type: String(body?.event || body?.type || ""),
            status: String(body?.data?.status || ""),
          },
        });
        if (!claim.shouldProcess) {
          // 200, not 4xx: Lenco should stop retrying something we have already
          // handled. A non-2xx would keep the redeliveries coming.
          res.status(200).send("duplicate");
          return;
        }
        if (claim.outcome === "claimed") claimedKey = claim.key;
      }

      try {
        const {processLencoWebhookEvent} = require("./lencoWebhookProcessor");
        const {
          activateSubscriptionFromPayment,
          markPaymentFailed,
        } = require("./subscriptionActivation");
        const emailSecrets = lencoEmailSecrets();

        const result = await processLencoWebhookEvent({
          event: req.body || {},
          db: getFirestore(),
          activate: ({paymentId, lencoStatus, collectedAmount, collectedCurrency}) =>
            activateSubscriptionFromPayment({
              paymentId, lencoStatus, collectedAmount, collectedCurrency, emailSecrets,
            }),
          markFailed: ({paymentId, lencoStatus, reason}) =>
            markPaymentFailed({paymentId, lencoStatus, reason}),
        });

        if (!result.matched) {
          console.warn("[lencoWebhook] no matching payment", {
            reference: req.body?.data?.reference || null,
            collectionId: req.body?.data?.id || null,
            type: req.body?.event || req.body?.type || "",
          });
          res.status(200).send("ignored");
          return;
        }

        // Lenco collected less than we charged (or a different currency): activation
        // was BLOCKED and the payment parked as 'amount_mismatch'. Page an admin to
        // resolve — the buyer paid but was not granted access. Throttled.
        if (result.action === "amount_mismatch") {
          const mm = result.amountMismatch || {};
          console.error("[lencoWebhook] amount mismatch — activation blocked", mm);
          try {
            if (shouldSendWebhookAlert(Date.now())) {
              const {sendOpsAlert} = require("./opsAlert");
              await sendOpsAlert({
                title: "Lenco payment amount mismatch — activation blocked",
                severity: "critical",
                lines: [
                  `Payment: ${mm.paymentId || result.paymentId || "(unknown)"}`,
                  `User: ${mm.userId || "(unknown)"}`,
                  `Reason: ${mm.reason || "amount mismatch"}`,
                  "The buyer was NOT granted access. Verify the collection in Lenco " +
                    "and resolve the payment manually.",
                ],
              });
            }
          } catch (_alertErr) { /* alerting is best-effort */ }
          res.status(200).send("amount mismatch recorded");
          return;
        }

        // Over-collection still activates (buyer keeps their plan) but is worth a
        // heads-up. Best-effort + throttled.
        if (result.overCollected) {
          console.warn("[lencoWebhook] over-collection", result.overCollected);
          try {
            if (shouldSendWebhookAlert(Date.now())) {
              const {sendOpsAlert} = require("./opsAlert");
              await sendOpsAlert({
                title: "Lenco over-collection (activated anyway)",
                severity: "warning",
                lines: [
                  `Payment: ${result.overCollected.paymentId || result.paymentId}`,
                  `Charged ${result.overCollected.charged}, collected ${result.overCollected.collected} ZMW.`,
                ],
              });
            }
          } catch (_alertErr) { /* best-effort */ }
        }

        res.status(200).send("ok");
      } catch (err) {
        console.error("[lencoWebhook] processing error", err);
        // Give the claim back BEFORE answering 500, or Lenco's retry finds the
        // row, is told "duplicate", and the payment is never activated by it.
        if (claimedKey) await releaseWebhookEvent({db: getFirestore(), key: claimedKey});
        // A processing exception means the payment integration itself is broken
        // (key rotation, schema change making every event unprocessable) — the
        // money path is down and nobody is watching Cloud Logging. Page an admin.
        // Best-effort + throttled so a Lenco retry storm doesn't spam the inbox.
        try {
          if (shouldSendWebhookAlert(Date.now())) {
            const {sendOpsAlert} = require("./opsAlert");
            await sendOpsAlert({
              title: "Lenco webhook processing error — payment activation may be down",
              severity: "critical",
              lines: [
                `Error: ${String((err && err.message) || err).slice(0, 300)}`,
                `Event: ${req.body?.event || req.body?.type || "(unknown)"}`,
                "Lenco will retry (activation is idempotent), but if this repeats " +
                  "the integration is broken — check the LENCO secrets and the " +
                  "webhook payload schema.",
              ],
            });
          }
        } catch (_alertErr) { /* never let alerting mask the original error */ }
        // 500 → Lenco retries; activation is idempotent so this is safe.
        res.status(500).send("processing error");
      }
    },

    bulkGrantDemoTrials: async (request) => {
      const callerUid = await assertVerifiedAuth(request, "Sign in required.");
      const {buildDemoTrialResultRow} = require("./demoTrialResultCore");

      const db = getFirestore();
      const callerSnap = await db.collection("users").doc(callerUid).get();
      const callerRole = callerSnap.exists ? (callerSnap.data() || {}).role : null;
      if (callerRole !== "admin" && callerRole !== "superAdmin") {
        throw new HttpsError("permission-denied", "Admin access required.");
      }
      // Bulk account creation is a privileged admin op — require MFA evidence.
      await assertAdminSecondFactor(request, {actorRole: callerRole});

      const data = request.data || {};
      const rawEntries = Array.isArray(data.entries) ? data.entries : [];
      if (rawEntries.length === 0) {
        throw new HttpsError("invalid-argument", "Provide at least one entry.");
      }
      if (rawEntries.length > 50) {
        throw new HttpsError(
            "invalid-argument",
            "Max 50 demo accounts per batch. Split the list and try again.",
        );
      }

      const grade = Number.isInteger(data.grade) ? data.grade : 7;
      if (grade < 1 || grade > 12) {
        throw new HttpsError("invalid-argument", "grade must be 1–12.");
      }
      const days = Number.isInteger(data.days) ? data.days : 30;
      if (days < 1 || days > 365) {
        throw new HttpsError("invalid-argument", "days must be 1–365.");
      }
      const allowedPlans = new Set(["weekly", "monthly"]);
      const plan = typeof data.plan === "string" && allowedPlans.has(data.plan) ?
        data.plan :
        "monthly";
      const school = cleanString(data.school || "Demo School", 120);
      const sharedPassword = data.password ? String(data.password) : "";
      if (sharedPassword && (sharedPassword.length < 6 || sharedPassword.length > 128)) {
        throw new HttpsError(
            "invalid-argument",
            "Shared password must be 6–128 characters.",
        );
      }
      // Mirrors the whitespace half of src/utils/passwordPolicy.js, which the
      // admin panel applies before calling. Kept here as well because this is
      // the one path where the SERVER sets a real account's password: a padded
      // shared password mints a whole cohort of Auth users whose owners can
      // never type their way in, and the credentials CSV does not show the
      // space. An interior space is fine here too — only the edges and
      // whitespace that cannot be seen are refused.
      if (sharedPassword &&
          /^\s|\s$|[^\S ]|[\u200b-\u200d\u2060]/.test(sharedPassword)) {
        throw new HttpsError(
            "invalid-argument",
            "Shared password cannot start or end with a space, or contain " +
            "tabs or other invisible characters.",
        );
      }

      // Normalise each entry to { name, email }. Names that fail to slugify
      // or that produce a duplicate email abort the entire batch BEFORE any
      // Auth user is created — we never want a partial run that leaves
      // half the cohort in inconsistent state.
      const passwordAlphabet =
        "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
      function generatePassword() {
        let out = "";
        for (let i = 0; i < 12; i++) {
          out += passwordAlphabet[crypto.randomInt(0, passwordAlphabet.length)];
        }
        return out;
      }
      function slugify(name) {
        return String(name || "")
            .toLowerCase()
            .normalize("NFKD")
            .replace(/[̀-ͯ]/g, "")
            .replace(/[^a-z0-9\s.-]/g, "")
            .trim()
            .replace(/\s+/g, ".")
            .replace(/\.+/g, ".")
            .replace(/^\.+|\.+$/g, "");
      }
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const seen = new Set();
      const planRows = rawEntries.map((entry, idx) => {
        const name = cleanString(entry?.name || "", 120);
        if (!name) {
          throw new HttpsError("invalid-argument", `Entry #${idx + 1} is missing a name.`);
        }
        let email = cleanString(entry?.email || "", 254).toLowerCase();
        if (!email) {
          const slug = slugify(name);
          if (!slug) {
            throw new HttpsError(
                "invalid-argument",
                `Could not derive an email from the name "${name}".`,
            );
          }
          email = `${slug}@zedexams.com`;
        }
        if (!emailRe.test(email)) {
          throw new HttpsError("invalid-argument", `Invalid email: ${email}`);
        }
        if (seen.has(email)) {
          throw new HttpsError(
              "invalid-argument",
              `Duplicate email in batch: ${email}`,
          );
        }
        seen.add(email);
        return {name, email, password: sharedPassword || generatePassword()};
      });

      // Now do the writes. Each entry is independent — one failure does
      // not abort the rest, but its row is reported back with an error
      // status so the operator can retry just the failed names.
      const adminId = `admin:bulkGrantDemoTrials:${callerUid}`;
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + days);
      const expiryTs = Timestamp.fromDate(expiry);
      const ts = FieldValue.serverTimestamp();

      const results = [];
      for (const row of planRows) {
        try {
          let userRecord;
          let createdAuth = false;
          try {
            userRecord = await getAuth().createUser({
              email: row.email,
              password: row.password,
              displayName: row.name,
              emailVerified: true,
              disabled: false,
            });
            createdAuth = true;
          } catch (err) {
            if (err && err.code === "auth/email-already-exists") {
              userRecord = await getAuth().getUserByEmail(row.email);
            } else {
              throw err;
            }
          }

          const uid = userRecord.uid;

          // Account-takeover guard. An email collision — a slugified name
          // that matches a real staff @zedexams.com mailbox, or an explicit
          // email pointing at an existing teacher/admin/paying learner —
          // used to silently overwrite that account with role:"learner",
          // demo:true and a premium grant (role downgrade + data clobber).
          // Only (re)apply the demo grant to a brand-new account or one that
          // is ALREADY a demo account. Real collisions are refused and
          // surfaced so the operator handles them explicitly.
          if (!createdAuth) {
            const existingSnap = await db.doc(`users/${uid}`).get();
            if (existingSnap.exists && existingSnap.data()?.demo !== true) {
              results.push(buildDemoTrialResultRow(row, {
                status: "error",
                error:
                  "Refused: an existing non-demo account already uses this " +
                  "email (possible staff/teacher/paying user). Provide a " +
                  "unique explicit email for this entry.",
              }));
              continue;
            }
          }

          // merge: true so we never wipe out fields on a re-used uid (e.g.
          // an existing DEMO account whose trial is being extended).
          await db.doc(`users/${uid}`).set({
            displayName: row.name,
            email: row.email,
            role: "learner",
            grade,
            school,
            dailyAttempts: 0,
            lastAttemptDate: "",
            referralCode: null,
            referredBy: null,
            referralCount: 0,
            referralCredits: 0,
            demo: true,
            createdAt: ts,
            // Premium grant — same shape as grantPremium() in useFirestore.
            plan: "premium",
            premium: true,
            isPremium: true,
            paymentStatus: "active",
            subscriptionStatus: "active",
            premiumActivatedAt: ts,
            subscriptionPlan: plan,
            subscriptionExpiry: expiryTs,
            subscriptionActivatedBy: adminId,
            subscriptionActivatedAt: ts,
            subscriptionProvider: "manual_grant",
          }, {merge: true});

          // Only a password this run actually set is returned: a reused
          // demo account keeps its existing password (createUser never ran).
          results.push(buildDemoTrialResultRow(row, {
            status: createdAuth ? "created" : "reused",
            uid,
          }));
        } catch (err) {
          results.push(buildDemoTrialResultRow(row, {
            status: "error",
            error: err?.message || String(err),
          }));
        }
      }

      const counted = (status) => results.filter((r) => r.status === status).length;
      const {writeAuditLog} = require("./auditLog");
      await writeAuditLog({
        actorUid: callerUid,
        actorEmail: request.auth?.token?.email || null,
        action: "trials.bulk_grant",
        targetType: "users",
        after: {created: counted("created"), extended: counted("reused"), failed: counted("error")},
        metadata: {
          plan, days, grade, school,
          accounts: results.filter((r) => r.uid).map((r) => r.uid),
        },
      });

      return {
        ok: true,
        grade,
        days,
        plan,
        expiresAt: expiry.toISOString(),
        results,
      };
    },
  };
};
