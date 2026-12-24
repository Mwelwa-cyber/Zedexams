// Run with: node functions/paymentMoneyCore.test.js
"use strict";

const assert = require("node:assert/strict");
const {arrivedZMW, keptZMW, refundProblem, endPlanProblem, isRefunded} = require("./paymentMoneyCore");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const NOW = new Date("2026-12-24T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const inDays = (n) => new Date(NOW.getTime() + n * DAY);
const stamp = (d) => ({toDate: () => d});

check("what was kept is what arrived, less what was given back", () => {
  assert.equal(keptZMW({amountZMW: 50}), 50);
  assert.equal(keptZMW({amountZMW: 50, amountReceivedZMW: 15}), 15);
  assert.equal(keptZMW({amountZMW: 50, refund: {amountZMW: 50}}), 0);
  assert.equal(keptZMW({amountZMW: 50, amountReceivedZMW: 15, refund: {amountZMW: 5}}), 10);
  assert.equal(keptZMW({amountZMW: 0.3, refund: {amountZMW: 0.1}}), 0.2);
  assert.equal(keptZMW({amountZMW: 5, refund: {amountZMW: 9}}), 0, "never below nothing");
  assert.equal(keptZMW({}), 0);
  assert.equal(keptZMW(null), 0);
  assert.equal(arrivedZMW({amountZMW: 50, amountReceivedZMW: 0}), 0, "a recorded 0 is an answer");
});

check("only a paid payment with money in it, once, and never for more than arrived", () => {
  const paid = {status: "successful", provider: "lenco", amountZMW: 50};
  assert.equal(refundProblem(paid, 50), null);
  assert.equal(refundProblem({...paid, status: "confirmed"}, 20), null);
  assert.match(refundProblem(paid, 51), /Only K50 arrived/);
  assert.match(refundProblem({...paid, amountReceivedZMW: 15}, 20), /Only K15 arrived/);
  for (const amount of [0, null, NaN, -1]) assert.match(refundProblem(paid, amount), /more than K0/);
  for (const status of ["pending", "rejected", "failed", "amount_mismatch", undefined]) {
    assert.match(refundProblem({...paid, status}, 50), /Only a payment that was paid/);
  }
  assert.match(refundProblem({status: "confirmed", provider: "manual_grant", source: "admin_grant", amountZMW: 0}, 1), /free access/);
  assert.match(refundProblem({...paid, amountZMW: 0}, 1), /no money/);
  assert.match(refundProblem({...paid, refund: {amountZMW: 5}}, 5), /already refunded/);
  assert.match(refundProblem({...paid, status: "refunded"}, 5), /already refunded/, "voided by Google Play");
  assert.equal(isRefunded(paid), false);
});

const payment = {status: "successful", planId: "monthly", amountZMW: 50, confirmedAt: stamp(inDays(-3))};
const user = {
  premium: true, subscriptionPlan: "monthly", subscriptionPaymentId: "p1", subscriptionExpiry: stamp(inDays(27)),
};
const ask = (u = {}, p = {}) => endPlanProblem({
  user: u && {...user, ...u}, payment: {...payment, ...p}, paymentId: "p1", now: NOW,
});

check("ends the plan this payment bought", () => {
  assert.equal(ask(), null);
  assert.equal(ask({}, {grantExpiryAt: stamp(inDays(27))}), null, "Google Play's own end date");
  assert.equal(ask({subscriptionExpiry: stamp(inDays(7))}, {planId: "monthly", durationDays: 10}), null, "a grant's own length");
});

check("leaves every other plan on, and says why", () => {
  assert.match(ask({subscriptionPaymentId: "p2"}), /another payment/);
  assert.match(ask({subscriptionPaymentId: null}), /another payment/);
  assert.match(ask({subscriptionLifetime: true, subscriptionExpiry: null}), /no end date/);
  assert.match(ask({}, {isUpgrade: true}), /earlier payment paid for the rest/);
  // Renewed five days early: 5 of the days were bought by the payment before.
  assert.match(ask({subscriptionExpiry: stamp(inDays(32))}), /did not come from this payment/);
  assert.match(ask({subscriptionExpiry: null}), /did not come from this payment/, "an end we cannot read is not ended");
  assert.match(ask({}, {confirmedAt: null, createdAt: null}), /did not come from this payment/);
  assert.match(ask({}, {planId: "topup_generation"}), /not a plan/);
});

check("nothing to end", () => {
  assert.match(ask({subscriptionExpiry: stamp(inDays(-1))}), /already ended/);
  assert.match(ask({premium: false, isPremium: false}), /already ended/);
  assert.match(ask(null), /no longer exists/);
});

console.log(`\n${passed} checks passed.`);
