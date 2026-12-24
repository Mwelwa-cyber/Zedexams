"use strict";

/**
 * The money a payment brought in, and the rules of "Mark as refunded".
 *
 * `payments/{id}.amountZMW` is the PRICE. An admin who confirms a payment of
 * the wrong amount records what really arrived in `amountReceivedZMW`. Money
 * given back is the `refund` map, written once by adminRefundPayment; the
 * payment's own `status` is never changed by it, because a late webhook, the
 * hourly reconcile and the browser's poll all read "not settled" as "give
 * access". So a sum of money must take the refund away itself: always add up
 * keptZMW, never the two amount fields.
 *
 * The browser's copy is src/shared/utils/paymentMoney.js, held to this one by
 * test:payment-money-mirror. Pure: no Firebase.
 */

const {SETTLED_PAYMENT_STATUSES} = require("./adminPaymentsCore");
const {getPlan} = require("./plans");

const roundZMW = (n) => Math.round(n * 100) / 100;

/** What arrived. */
function arrivedZMW(payment) {
  return Number(payment?.amountReceivedZMW ?? payment?.amountZMW) || 0;
}

/** What was given back. */
function refundedZMW(payment) {
  return Number(payment?.refund?.amountZMW) || 0;
}

/** What ZedExams kept: the number every sum of money adds up. */
function keptZMW(payment) {
  return Math.max(0, roundZMW(arrivedZMW(payment) - refundedZMW(payment)));
}

/** Access an admin gave for nothing. */
function isFreeGrant(payment) {
  return payment?.provider === "manual_grant" && payment.source === "admin_grant";
}

/** Google Play marks its own refunds by status (googlePlayRtdn.js). */
function isRefunded(payment) {
  return Boolean(payment?.refund) || payment?.status === "refunded";
}

/** Why this payment cannot be marked as refunded, as one sentence, or null. */
function refundProblem(payment, amountZMW) {
  if (isRefunded(payment)) return "This payment is already refunded.";
  if (isFreeGrant(payment)) return "This was free access, so there is no money to give back.";
  if (!SETTLED_PAYMENT_STATUSES.has(payment?.status)) return "Only a payment that was paid can be refunded.";
  const arrived = arrivedZMW(payment);
  if (!(arrived > 0)) return "This payment brought in no money, so there is nothing to give back.";
  if (!(amountZMW > 0)) return "Type how much you gave back. It must be more than K0.";
  if (amountZMW > arrived) return `Only K${arrived} arrived, so you cannot give back more than that.`;
  return null;
}

function toMs(value) {
  if (!value) return null;
  const d = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** When the plan would end if it held this payment's days and no others. */
function endOfPaidTermMs(payment) {
  const store = toMs(payment.grantExpiryAt);
  if (store !== null) return store;
  const from = toMs(payment.confirmedAt) ?? toMs(payment.createdAt);
  const days = Number(payment.durationDays) || Number(getPlan(payment.planId || payment.plan)?.durationDays) || 0;
  return from !== null && days > 0 ? from + days * DAY_MS : null;
}

/**
 * Why "End their plan now" must leave the plan on, as one sentence, or null
 * when this payment is what the present plan came from.
 *
 * `subscriptionPaymentId` names the LAST payment, but an early renewal puts its
 * days on top of days another payment bought, and an upgrade only pays the
 * difference. Ending those would take away time somebody else's payment, or an
 * earlier one, still pays for.
 *
 * @param {{user: object|null, payment: object, paymentId: string, now: Date}} args
 */
function endPlanProblem({user, payment, paymentId, now}) {
  if (!user) return "Their account no longer exists, so there was no plan to end.";
  if (getPlan(payment.planId || payment.plan)?.kind === "topup") {
    return "This payment bought extra AI uses, not a plan, so their plan was left as it is.";
  }
  if (user.subscriptionLifetime === true) return "They have a plan with no end date, so it was left on.";
  const endMs = toMs(user.subscriptionExpiry) ?? toMs(user.teacherPlanExpiresAt);
  const on = user.premium === true || user.isPremium === true || Boolean(user.teacherPlan);
  if (!on || (endMs !== null && endMs <= now.getTime())) return "Their plan had already ended.";
  if (user.subscriptionPaymentId !== paymentId) {
    return "Their plan now comes from another payment, so it was left on.";
  }
  if (payment.isUpgrade === true) {
    return "This payment only moved them to a bigger plan. An earlier payment paid for the rest, so the plan was left on.";
  }
  const paidUntil = endOfPaidTermMs(payment);
  // A day of slack: the end is counted from the moment of activation, and by
  // calendar days.
  if (endMs === null || paidUntil === null || endMs > paidUntil + DAY_MS) {
    return "Their plan also has days that did not come from this payment, so it was left on.";
  }
  return null;
}

module.exports = {arrivedZMW, refundedZMW, keptZMW, isFreeGrant, isRefunded, refundProblem, endPlanProblem};
