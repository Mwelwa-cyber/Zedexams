"use strict";

/**
 * Stops a leftover Google Play subscription once the same account has paid on
 * the website.
 *
 * Neither checkout sells to somebody the other already covers
 * (shared/billing/crossRailCore.js). What got through is a Play renewal that
 * FAILED: the plan here ends, so the website sells one, while Google keeps
 * retrying the old charge for weeks. When a retry succeeds the buyer has paid
 * twice, and Google does not refund a renewal by itself.
 *
 * Runs in the hourly payment job rather than at activation: website payments
 * are confirmed from five different functions and only a job can try again. A
 * payment is stamped once dealt with, so each is looked at until that works.
 *
 * Every dependency is injected; no firebase-admin import.
 */

const {creditedUid} = require("./guardianBillingCore");
const {getPlan} = require("./plans");

/** How long a failed cancel is retried. Also bounds the query. */
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** A day pass is not a replacement for a subscription, so it stops nothing. */
const MIN_PLAN_DAYS = 7;
const PAGE_SIZE = 200;

/** Will Google try to charge this subscription again? */
function willChargeAgain(sub) {
  if (!sub) return false;
  if (sub.state === "SUBSCRIPTION_STATE_ACTIVE") return sub.autoRenewing === true;
  return [
    "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_ON_HOLD", "SUBSCRIPTION_STATE_PAUSED",
  ].includes(sub.state);
}

/** Is this a website payment for a plan long enough to replace a subscription? */
function replacesSubscription(pay) {
  if ((pay.provider || "lenco") !== "lenco") return false;
  return (getPlan(pay.planId)?.durationDays || 0) >= MIN_PLAN_DAYS;
}

/** Play subscription tokens that paid for THIS account, whoever bought them. */
async function playTokensFor(db, uid) {
  const tokens = new Set();
  for (const field of ["userId", "beneficiaryUid"]) {
    const snap = await db.collection("payments").where(field, "==", uid).get();
    for (const doc of snap.docs) {
      const pay = doc.data() || {};
      if (pay.provider !== "google_play" || pay.googlePlayProductType === "inapp") continue;
      // A parent's own payments include plans they bought for another child.
      if (pay.googlePlayPurchaseToken && creditedUid(pay) === uid) tokens.add(pay.googlePlayPurchaseToken);
    }
  }
  return [...tokens];
}

/**
 * @param {object} deps
 * @param {object} deps.db
 * @param {number} deps.now  epoch ms
 * @param {(token: string) => Promise<object|null>} deps.getSubscription  parsed, or null when Google has no such token
 * @param {(token: string, sub: object) => Promise<void>} deps.markUnpaid
 *   remember that this period was never paid (googlePlayBilling.markUnpaidPeriod)
 * @param {(token: string) => Promise<void>} deps.cancel
 * @param {(uid: string, paymentId: string) => Promise<*>} deps.notify
 * @param {(alert: object) => Promise<object>} deps.sendAlert
 * @return {Promise<{checked: number, stopped: number, errors: object[]}>}
 */
async function stopLeftoverPlayRenewals({db, now, getSubscription, markUnpaid, cancel, notify, sendAlert}) {
  const {activeRailFor, RAIL} = await import("./shared/billing/crossRailCore.js");
  const summary = {checked: 0, stopped: 0, errors: []};
  // An admin-confirmed payment is stored under "manual_override", which is not
  // a rail, so that plan is recognised by the payment it came from.
  const onWebsitePlan = (user, paymentId) =>
    activeRailFor(user, now)?.rail === RAIL.LENCO ||
    (user?.subscriptionProvider === "manual_override" && user.subscriptionPaymentId === paymentId &&
      !!activeRailFor({...user, subscriptionProvider: "lenco"}, now));

  for (let after = null; ;) {
    let q = db.collection("payments")
        // "confirmed" is a website payment an admin confirmed by hand.
        .where("status", "in", ["successful", "confirmed"])
        .where("confirmedAt", ">=", new Date(now - WINDOW_MS))
        .orderBy("confirmedAt", "asc")
        .limit(PAGE_SIZE);
    if (after) q = q.startAfter(after);
    const {docs} = await q.get();

    for (const doc of docs) {
      const pay = doc.data() || {};
      if (pay.playRenewalCheckedAt || !replacesSubscription(pay)) continue;
      const uid = creditedUid(pay);
      if (!uid) continue;
      summary.checked += 1;
      try {
        const tokens = await playTokensFor(db, uid);
        if (tokens.length) {
          // Only while the website plan is the one in force. If they have since
          // gone back to Google Play, that subscription is what they want.
          const user = (await db.collection("users").doc(uid).get()).data();
          if (onWebsitePlan(user, doc.id)) {
            let stopped = 0;
            let failure = null;
            for (const token of tokens) {
              // One token Google will not answer for must not hide the others.
              try {
                const sub = await getSubscription(token);
                if (!willChargeAgain(sub)) continue;
                // Before the cancel: Google's notice of it can arrive at once.
                if (sub.state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD") await markUnpaid(token, sub);
                await cancel(token);
                stopped += 1;
              } catch (err) {
                failure = err;
              }
            }
            if (stopped) {
              summary.stopped += stopped;
              console.log("[playRenewalStop] stopped", {uid, paymentId: doc.id, stopped});
              // The money is safe either way: a lost message is not a failure.
              await notify(uid, doc.id).catch((err) =>
                console.warn("[playRenewalStop] message failed", err?.message || err));
            }
            if (failure) throw failure;
          }
        }
        await doc.ref.update({playRenewalCheckedAt: new Date(now)});
      } catch (err) {
        summary.errors.push({paymentId: doc.id, uid, message: String(err?.message || err).slice(0, 300)});
        if (pay.playRenewalAlertedAt) continue;
        try {
          const sent = await sendAlert({
            title: "Could not stop a Google Play renewal after a website payment",
            severity: "warning",
            lines: [
              `User: ${uid}`,
              `Website payment: ${doc.id}`,
              `Reason: ${String(err?.message || err).slice(0, 300)}`,
              "It is tried again every hour for 7 days. If it keeps failing, cancel their subscription in " +
                "Play Console, or they may be charged twice.",
            ],
          });
          if (sent?.delivered) await doc.ref.update({playRenewalAlertedAt: new Date(now)});
        } catch (alertErr) {
          console.error("[playRenewalStop] alert failed", alertErr?.message || alertErr);
        }
      }
    }
    if (docs.length < PAGE_SIZE) return summary;
    after = docs[docs.length - 1];
  }
}

module.exports = {stopLeftoverPlayRenewals, willChargeAgain, replacesSubscription, WINDOW_MS, PAGE_SIZE};
