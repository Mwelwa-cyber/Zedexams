/**
 * functions/adminPayments.js
 *
 * Server-side, audited admin callables for the sensitive money actions
 * on /admin/payments: confirm / reject a pending payment, mark a paid one as
 * refunded, and grant / revoke premium on a user. These replace the equivalent client-side
 * Firestore writes (confirmPayment / rejectPayment / grantPremium /
 * revokePremium in src/hooks/useFirestore.js) so every one of them lands
 * a tamper-resistant entry in adminAuditLogs (the /admin/activity page).
 *
 * Field parity is deliberate: each callable writes exactly the user /
 * payment doc shape the client used to, so the dashboards (today's
 * revenue, activations, My-payments, premium count) keep working with no
 * migration. The deterministic parts of that shape live in
 * adminPaymentsCore.js and are unit-tested there.
 *
 * The client (src/utils/adminPaymentsService.js) falls back to a direct
 * Firestore write when these callables aren't deployed yet, so shipping
 * the frontend ahead of the functions deploy never breaks the panel —
 * only the server-stamped audit entry is missed in that window. A refund has
 * no such fallback: firestore.rules refuses payments.refund from a browser.
 */

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, Timestamp, getFirestore} = require("firebase-admin/firestore");

const {writeAuditLog} = require("./auditLog");
const {requireAdminMfa} = require("./security/requireAdminMfa");
const {getPlan} = require("./plans");
const {creditedUid} = require("./guardianBillingCore");
const {arrivedZMW, refundProblem, endPlanProblem} = require("./paymentMoneyCore");
const {resolveTermEnd} = require("./subscriptionUpgrade");
const {
  resolveDurationDays,
  resolveConfirmExpiry,
  preserveLifetime,
  grantPlanProblem,
  buildActivationFields,
  buildRevokeFields,
  decideAdminPaymentAction,
} = require("./adminPaymentsCore");

// Money actions (confirm/reject payments, grant/revoke premium) are privileged:
// require an admin whose CURRENT session used a second factor (TOTP MFA). See
// functions/security/requireAdminMfa.js.
async function assertCallerIsAdmin(request) {
  const actor = await requireAdminMfa(request);
  return {uid: actor.uid, email: actor.email};
}

/**
 * Convert the plain field bag from buildActivationFields into the
 * Firestore-typed write: Date expiries → Timestamp, and the
 * "activated now" markers → serverTimestamp. Keeps the Timestamp/
 * FieldValue types out of the pure core so it stays node-testable.
 */
function finalizeActivationFields(fields) {
  const out = {...fields};
  const now = FieldValue.serverTimestamp();
  out.premiumActivatedAt = now;
  out.subscriptionActivatedAt = now;
  out.subscriptionExpiry = fields.subscriptionExpiry
    ? Timestamp.fromDate(fields.subscriptionExpiry)
    : null;
  if (fields.teacherPlan) {
    out.teacherPlanExpiresAt = fields.teacherPlanExpiresAt
      ? Timestamp.fromDate(fields.teacherPlanExpiresAt)
      : null;
    out.teacherPlanActivatedAt = now;
  }
  return out;
}

function confirmedPaymentFields(adminUid) {
  return {
    status: "confirmed",
    mtnStatus: "MANUAL_OVERRIDE",
    reason: "",
    confirmedBy: adminUid,
    confirmedAt: FieldValue.serverTimestamp(),
  };
}

/** A Kwacha amount an admin typed: a number from 0 up, or null when none was given. */
function amountOrNull(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000) {
    throw new HttpsError("invalid-argument", `${label} must be an amount in Kwacha, 0 or more.`);
  }
  return Math.round(n * 100) / 100;
}

/**
 * adminConfirmPayment — confirm a pending payment: activate the buyer's
 * subscription and stamp the payment doc as a manual override. Mirrors
 * confirmPayment() in useFirestore.js.
 */
exports.adminConfirmPayment = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (request) => {
      const actor = await assertCallerIsAdmin(request);
      const {paymentId} = request.data || {};
      if (!paymentId || typeof paymentId !== "string") {
        throw new HttpsError("invalid-argument", "paymentId is required.");
      }
      // What really arrived, when it is not the price (a wrong-amount payment).
      // amountZMW stays the price; revenue sums use this one when it is there.
      const received = amountOrNull(request.data.amountReceivedZMW, "The amount received");
      const paymentFields = {
        ...confirmedPaymentFields(actor.uid),
        ...(received === null ? {} : {amountReceivedZMW: received}),
      };

      const db = getFirestore();
      const payRef = db.collection("payments").doc(paymentId);

      // The status check and both writes run in ONE transaction, so a
      // double-click or two admins confirming at once cannot both pass the
      // check and activate the buyer twice (each activation adds a paid
      // period). A payment the provider or an earlier confirm
      // already settled is answered idempotently and left untouched.
      const outcome = await db.runTransaction(async (tx) => {
        const paySnap = await tx.get(payRef);
        if (!paySnap.exists) {
          throw new HttpsError("not-found", "Payment not found.");
        }
        const pay = paySnap.data() || {};
        const decision = decideAdminPaymentAction(pay.status, "confirm");
        if (!decision.allowed) return {alreadyDone: true, pay};

        // The account this payment CREDITS: the child on a payment a guardian
        // made for one, otherwise the payer. Same rule as the automatic path.
        const userId = pay.userId ? creditedUid(pay) : null;
        if (!userId) {
          throw new HttpsError("failed-precondition", "Payment has no userId.");
        }
        const planId = pay.planId || pay.plan;
        const plan = getPlan(planId);
        const userRef = db.collection("users").doc(userId);

        // A top-up buys generation credits, not a plan. Same grant as the
        // automatic path (subscriptionActivation.js); without this branch its
        // missing durationDays fell back to 30 days of premium.
        if (plan && plan.kind === "topup") {
          tx.update(userRef, {
            generationCredits: FieldValue.increment(Math.max(1, Number(plan.credits || 1))),
            generationCreditsUpdatedAt: FieldValue.serverTimestamp(),
            lastTopUpAt: FieldValue.serverTimestamp(),
          });
          tx.update(payRef, paymentFields);
          return {alreadyDone: false, pay, userId, planId};
        }

        const durationDays = resolveDurationDays(plan, plan && plan.durationDays);
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) {
          throw new HttpsError("not-found", "User not found.");
        }
        const expiry = resolveConfirmExpiry({
          user: userSnap.data() || {}, pay, now: new Date(), durationDays,
        });

        const userUpdate = finalizeActivationFields(
            preserveLifetime(userSnap.data() || {}, buildActivationFields({
              planId,
              expiry,
              adminId: actor.uid,
              provider: "manual_override",
              paymentId,
            })),
        );

        tx.update(userRef, userUpdate);
        tx.update(payRef, paymentFields);
        return {alreadyDone: false, pay, userId, planId};
      });

      if (outcome.alreadyDone) {
        return {ok: true, status: outcome.pay.status, alreadyConfirmed: true};
      }
      const {pay, userId, planId} = outcome;

      await writeAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "payment.confirm",
        targetType: "payment",
        targetId: paymentId,
        before: {status: pay.status || "pending"},
        after: {status: "confirmed"},
        metadata: {
          userId, payerUid: pay.userId || null, planId: planId || null, amountZMW: pay.amountZMW || null,
          ...(received === null ? {} : {amountReceivedZMW: received}),
        },
      });

      return {ok: true, status: "confirmed"};
    },
);

/**
 * adminRejectPayment — reject a pending payment. Mirrors rejectPayment()
 * in useFirestore.js.
 */
exports.adminRejectPayment = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (request) => {
      const actor = await assertCallerIsAdmin(request);
      const {paymentId, reason = ""} = request.data || {};
      if (!paymentId || typeof paymentId !== "string") {
        throw new HttpsError("invalid-argument", "paymentId is required.");
      }

      const db = getFirestore();
      const payRef = db.collection("payments").doc(paymentId);
      const paySnap = await payRef.get();
      if (!paySnap.exists) {
        throw new HttpsError("not-found", "Payment not found.");
      }
      const pay = paySnap.data() || {};
      const decision = decideAdminPaymentAction(pay.status, "reject");
      if (!decision.allowed) {
        if (decision.alreadyDone) return {ok: true, status: "rejected", alreadyRejected: true};
        throw new HttpsError("failed-precondition", decision.reason);
      }

      await payRef.update({
        status: "rejected",
        mtnStatus: "MANUAL_REJECTED",
        reason: String(reason || "Rejected by admin.").slice(0, 500),
        confirmedBy: actor.uid,
        confirmedAt: FieldValue.serverTimestamp(),
      });

      await writeAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "payment.reject",
        targetType: "payment",
        targetId: paymentId,
        before: {status: pay.status || "pending"},
        after: {status: "rejected"},
        metadata: {userId: pay.userId || null, reason: String(reason || "").slice(0, 200) || null},
      });

      return {ok: true, status: "rejected"};
    },
);

/**
 * adminRefundPaymentHandler — write down that money was given back. It sends NO
 * money: the owner does that by mobile money, or in Google Play.
 *
 * `payments.status` is deliberately left alone. A late webhook, the hourly
 * reconcile, the browser's poll and Google Play verification all decide on it,
 * and a payment that no longer reads as settled would be activated again. The
 * `refund` map is the record, and every sum of money takes it away
 * (paymentMoneyCore.keptZMW). Written once: a second try is refused.
 *
 * `endPlan` also ends the plan, only when this payment is what the present
 * plan came from (endPlanProblem). When it is not, the refund is still
 * recorded and `planProblem` says why the plan was left on.
 *
 * The callable itself is built in index.js.
 */
async function adminRefundPaymentHandler(request) {
  const actor = await assertCallerIsAdmin(request);
  const {paymentId, endPlan = false} = request.data || {};
  if (!paymentId || typeof paymentId !== "string") {
    throw new HttpsError("invalid-argument", "paymentId is required.");
  }
  const amountZMW = amountOrNull(request.data.amountZMW, "The amount given back");
  const reason = String(request.data.reason || "").trim().slice(0, 500);
  if (!reason) throw new HttpsError("invalid-argument", "Say why the money was given back.");

  const db = getFirestore();
  const payRef = db.collection("payments").doc(paymentId);
  const {pay, userId, accessEnded, planProblem} = await db.runTransaction(async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) throw new HttpsError("not-found", "Payment not found.");
    const pay = paySnap.data() || {};
    const problem = refundProblem(pay, amountZMW);
    if (problem) throw new HttpsError("failed-precondition", problem);

    // The account this payment CREDITED: the child on a payment a guardian
    // made for one. Nobody else's plan is ever touched.
    const userId = pay.userId ? creditedUid(pay) : null;
    let planProblem = null;
    if (endPlan === true) {
      const userRef = userId ? db.collection("users").doc(userId) : null;
      const userSnap = userRef ? await tx.get(userRef) : null;
      const user = userSnap && userSnap.exists ? userSnap.data() || {} : null;
      planProblem = endPlanProblem({user, payment: pay, paymentId, now: new Date()});
      if (!planProblem) tx.update(userRef, buildRevokeFields());
    }
    const accessEnded = endPlan === true && !planProblem;
    tx.update(payRef, {
      refund: {amountZMW, reason, by: actor.uid, at: FieldValue.serverTimestamp(), accessEnded},
    });
    return {pay, userId, accessEnded, planProblem};
  });

  await writeAuditLog({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: "payment.refund",
    targetType: "payment",
    targetId: paymentId,
    before: {arrivedZMW: arrivedZMW(pay)},
    after: {refundedZMW: amountZMW, accessEnded},
    metadata: {
      userId, payerUid: pay.userId || null, planId: pay.planId || pay.plan || null,
      amountZMW, reason: reason.slice(0, 200), accessEnded, planProblem,
    },
  });

  return {ok: true, refund: {amountZMW, reason, by: actor.uid, accessEnded}, planProblem};
}
exports.adminRefundPaymentHandler = adminRefundPaymentHandler;

/**
 * What the "Give access" form says about the money: null when the caller says
 * nothing (then no payment record is written, as before).
 *   kind "free"         → a gift: the record holds amountZMW 0, never the price
 *   kind "paid_outside" → they paid by hand: the record holds what arrived
 */
function readGrantPayment(raw) {
  if (raw === undefined || raw === null) return null;
  if (raw.kind !== "free" && raw.kind !== "paid_outside") {
    throw new HttpsError("invalid-argument", "Say if this is free access or a payment made outside the site.");
  }
  const free = raw.kind === "free";
  const amountZMW = free ? 0 : amountOrNull(raw.amountZMW, "The amount paid");
  if (!free && !(amountZMW > 0)) {
    throw new HttpsError("invalid-argument", "Type the amount they paid.");
  }
  return {
    free,
    amountZMW,
    paymentReference: String(raw.paymentReference || "").trim().slice(0, 120),
    phoneNumber: String(raw.phoneNumber || "").trim().slice(0, 40),
  };
}

/** The payments/{id} record of a grant. Same shape as grantAccessByEmail (adminData.js). */
function grantPaymentRecord({uid, user, plan, planId, days, payment, adminUid}) {
  const now = FieldValue.serverTimestamp();
  return {
    userId: uid,
    displayName: user.displayName || "",
    email: String(user.email || "").trim().toLowerCase(),
    userRole: user.role || "learner",
    planId,
    planName: plan.name,
    amountZMW: payment.amountZMW,
    planPriceZMW: Number(plan.priceZMW || 0),
    durationDays: days,
    currency: "ZMW",
    provider: "manual_grant",
    source: payment.free ? "admin_grant" : "paid_outside",
    method: payment.free ? "free" : "outside_the_site",
    paymentReference: payment.paymentReference,
    status: "confirmed",
    confirmedBy: adminUid,
    confirmedAt: now,
    createdAt: now,
  };
}

/**
 * adminGrantPremium — manually grant premium to a user by uid. Mirrors
 * grantPremium() in useFirestore.js, including the durationDays === 0
 * lifetime/comp path. With `payment`, the matching payments record is written
 * in the same transaction (see readGrantPayment).
 */
exports.adminGrantPremium = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (request) => {
      const actor = await assertCallerIsAdmin(request);
      const {uid, planId, durationDays} = request.data || {};
      if (!uid || typeof uid !== "string") {
        throw new HttpsError("invalid-argument", "uid is required.");
      }
      const plan = getPlan(planId);
      if (!plan) {
        throw new HttpsError("invalid-argument", `Unknown plan: ${planId}`);
      }

      const payment = readGrantPayment(request.data.payment);

      const db = getFirestore();
      const userRef = db.collection("users").doc(uid);
      const payRef = payment ? db.collection("payments").doc() : null;
      const days = resolveDurationDays(plan, durationDays, {allowLifetime: true});

      // Read and write in one transaction: the new end date is worked out from
      // the account's live subscription, so a payment landing in between must
      // not be overwritten. Granted days go on top of the days already held.
      const expiryMs = await db.runTransaction(async (tx) => {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) {
          throw new HttpsError("not-found", "User not found.");
        }
        const user = userSnap.data() || {};
        const planProblem = grantPlanProblem(user.role, planId);
        if (planProblem) throw new HttpsError("failed-precondition", planProblem);

        const expiry = days === 0 ? null : resolveTermEnd({user, planId, days, now: new Date()});
        const fields = finalizeActivationFields(
            preserveLifetime(user, buildActivationFields({
              planId,
              expiry,
              adminId: actor.uid,
              provider: "manual_grant",
              paymentId: payRef ? payRef.id : null,
              lifetime: days === 0,
            })),
        );
        if (payment) {
          // Their next "your plan is ending" WhatsApp may go out again.
          fields.expiryReminderSentAt = null;
          if (payment.phoneNumber) fields.subscriptionPhoneNumber = payment.phoneNumber;
          tx.set(payRef, grantPaymentRecord({uid, user, plan, planId, days, payment, adminUid: actor.uid}));
        }
        tx.update(userRef, fields);
        return fields.subscriptionExpiry ? expiry.getTime() : null;
      });

      await writeAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "payment.grant",
        targetType: "user",
        targetId: uid,
        after: {subscriptionPlan: planId, lifetime: days === 0},
        metadata: {
          planId, durationDays: days,
          ...(payment ? {
            paymentId: payRef.id, free: payment.free, amountZMW: payment.amountZMW,
            paymentReference: payment.paymentReference || null,
          } : {}),
        },
      });

      return {
        ok: true, planId, durationDays: days, expiresAtMs: expiryMs,
        ...(payment ? {paymentId: payRef.id} : {}),
      };
    },
);

/**
 * adminRevokePremium — drop a user back to the free tier. Mirrors
 * revokePremium() in useFirestore.js.
 */
exports.adminRevokePremium = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (request) => {
      const actor = await assertCallerIsAdmin(request);
      const {uid} = request.data || {};
      if (!uid || typeof uid !== "string") {
        throw new HttpsError("invalid-argument", "uid is required.");
      }

      const db = getFirestore();
      const userRef = db.collection("users").doc(uid);
      const userSnap = await userRef.get();
      if (!userSnap.exists) {
        throw new HttpsError("not-found", "User not found.");
      }
      const before = userSnap.data() || {};

      await userRef.update(buildRevokeFields());

      await writeAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "payment.revoke",
        targetType: "user",
        targetId: uid,
        before: {subscriptionPlan: before.subscriptionPlan || null, premium: before.premium || false},
        after: {subscriptionPlan: "free", premium: false},
      });

      return {ok: true};
    },
);
