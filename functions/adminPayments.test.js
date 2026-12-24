// Run with: node functions/adminPayments.test.js
//
// The money half of the admin callables: what a grant and a confirmed
// wrong-amount payment leave on the payment record, which is what every
// revenue figure adds up. The dates and plan fields are adminPaymentsCore's
// (adminPaymentsCore.test.js).
"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");
const {modularAdminModules} = require("./testFixtures/modularAdminStub");

const docs = new Map();
let nextId = 0;
const audit = [];
const snapOf = (path) => ({exists: docs.has(path), data: () => docs.get(path)});
const refOf = (path) => ({path, id: path.split("/").pop(), get: async () => snapOf(path)});
const db = {
  collection: (name) => ({doc: (id) => refOf(`${name}/${id || `new${++nextId}`}`)}),
  runTransaction: async (fn) => {
    const writes = [];
    const out = await fn({
      get: async (ref) => snapOf(ref.path),
      set: (ref, data) => writes.push([ref.path, data]),
      update: (ref, data) => writes.push([ref.path, {...docs.get(ref.path), ...data}]),
    });
    for (const [path, data] of writes) docs.set(path, data);
    return out;
  },
};
const firestore = Object.assign(() => db, {
  FieldValue: {serverTimestamp: () => "NOW", increment: (n) => ({inc: n})},
  Timestamp: {fromDate: (d) => ({ms: d.getTime()})},
});
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const modular = modularAdminModules({firestore});
const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  if (modular[request]) return modular[request];
  if (request === "firebase-functions/v2/https") return {onCall: (_opts, fn) => fn, HttpsError};
  if (request === "./auditLog") return {writeAuditLog: async (entry) => { audit.push(entry); }};
  if (request === "./security/requireAdminMfa") {
    return {requireAdminMfa: async () => ({uid: "admin1", email: "admin@x.zm"})};
  }
  return realLoad.call(this, request, ...rest);
};
const {adminConfirmPayment, adminGrantPremium, adminRefundPaymentHandler: adminRefundPayment} = require("./adminPayments");
// The real activation code: what a late webhook, the browser's poll and the
// hourly reconcile all call.
const {activateSubscriptionFromPayment, markPaymentFailed} = require("./subscriptionActivation");
Module._load = realLoad;

const refused = async (fn, pattern) => {
  await assert.rejects(fn, (err) => err.code === "invalid-argument" && pattern.test(err.message));
};
const paymentRows = () => [...docs.entries()].filter(([path]) => path.startsWith("payments/"));

let passed = 0;
async function test(name, fn) {
  docs.clear();
  audit.length = 0;
  docs.set("users/u1", {displayName: "Chanda Mwale", email: "Chanda@x.zm", role: "learner"});
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

(async () => {
  await test("free access is recorded as K0, never as the plan's price", async () => {
    const out = await adminGrantPremium({data: {
      uid: "u1", planId: "monthly", durationDays: 10, payment: {kind: "free", amountZMW: 50, phoneNumber: "0977000001"},
    }});
    const [[path, row]] = paymentRows();
    assert.equal(row.amountZMW, 0);
    assert.equal(row.planPriceZMW, 50);
    assert.equal(row.source, "admin_grant");
    assert.equal(row.status, "confirmed");
    assert.equal(row.email, "chanda@x.zm");
    const user = docs.get("users/u1");
    assert.equal(user.subscriptionPaymentId, path.split("/")[1]);
    assert.equal(user.subscriptionPhoneNumber, "0977000001");
    assert.equal(user.expiryReminderSentAt, null);
    assert.equal(user.subscriptionExpiry.ms, out.expiresAtMs);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].metadata.free, true);
    assert.equal(audit[0].metadata.amountZMW, 0);
  });

  await test("a payment made outside the site is recorded as the amount that arrived", async () => {
    await adminGrantPremium({data: {
      uid: "u1", planId: "monthly", durationDays: 30,
      payment: {kind: "paid_outside", amountZMW: "45", paymentReference: " MP1 "},
    }});
    const [[, row]] = paymentRows();
    assert.equal(row.amountZMW, 45);
    assert.equal(row.source, "paid_outside");
    assert.equal(row.paymentReference, "MP1");
    assert.equal("subscriptionPhoneNumber" in docs.get("users/u1"), false, "an empty number clears nothing");
  });

  await test("a missing amount or an unknown kind is refused and nothing is written", async () => {
    const base = {uid: "u1", planId: "monthly", durationDays: 30};
    await refused(() => adminGrantPremium({data: {...base, payment: {kind: "paid_outside"}}}), /amount/);
    await refused(() => adminGrantPremium({data: {...base, payment: {kind: "paid_outside", amountZMW: -5}}}), /Kwacha/);
    await refused(() => adminGrantPremium({data: {...base, payment: {kind: "gift"}}}), /free access/);
    assert.equal(paymentRows().length, 0);
    assert.equal(docs.get("users/u1").premium, undefined);
  });

  await test("a call that says nothing about money works as before", async () => {
    await adminGrantPremium({data: {uid: "u1", planId: "monthly", durationDays: 0}});
    assert.equal(paymentRows().length, 0);
    assert.equal(docs.get("users/u1").subscriptionLifetime, true);
    assert.equal("subscriptionPaymentId" in docs.get("users/u1"), false);
  });

  await test("a wrong-amount payment keeps its price and records what arrived", async () => {
    docs.set("payments/p1", {userId: "u1", planId: "monthly", amountZMW: 50, status: "amount_mismatch"});
    await refused(() => adminConfirmPayment({data: {paymentId: "p1", amountReceivedZMW: "lots"}}), /Kwacha/);
    assert.equal(docs.get("payments/p1").status, "amount_mismatch");
    await adminConfirmPayment({data: {paymentId: "p1", amountReceivedZMW: 15}});
    const pay = docs.get("payments/p1");
    assert.deepEqual([pay.status, pay.amountZMW, pay.amountReceivedZMW], ["confirmed", 50, 15]);
    assert.equal(audit[0].metadata.amountReceivedZMW, 15);

    docs.set("payments/p2", {userId: "u1", planId: "monthly", amountZMW: 50, status: "pending"});
    await adminConfirmPayment({data: {paymentId: "p2"}});
    assert.equal("amountReceivedZMW" in docs.get("payments/p2"), false);
  });

  // ── Mark as refunded ─────────────────────────────────────────────────────
  const DAY = 24 * 60 * 60 * 1000;
  const at = (days) => ({toDate: () => new Date(Date.now() + days * DAY)});
  const paidPayment = (over = {}) => ({
    userId: "u1", planId: "monthly", amountZMW: 50, status: "successful", provider: "lenco", confirmedAt: at(-3), ...over,
  });
  const onPlan = (over = {}) => ({
    displayName: "Chanda Mwale", role: "learner", premium: true, isPremium: true, plan: "premium",
    subscriptionPlan: "monthly", subscriptionPaymentId: "p1", subscriptionExpiry: at(27), ...over,
  });
  const refund = (over = {}) => adminRefundPayment({data: {paymentId: "p1", amountZMW: 50, reason: "Paid twice", ...over}});
  const refusedWith = (fn, code, pattern) => assert.rejects(fn, (err) => err.code === code && pattern.test(err.message));

  await test("a refund is written once, changes no status and leaves the plan alone unless asked", async () => {
    docs.set("payments/p1", paidPayment());
    docs.set("users/u1", onPlan());
    const user = docs.get("users/u1");
    const out = await refund({amountZMW: "15", reason: "  Paid twice  "});
    const pay = docs.get("payments/p1");
    assert.deepEqual(pay.refund, {amountZMW: 15, reason: "Paid twice", by: "admin1", at: "NOW", accessEnded: false});
    assert.deepEqual([pay.status, pay.amountZMW], ["successful", 50]);
    assert.equal(docs.get("users/u1"), user, "the account was not touched");
    assert.deepEqual([out.refund.accessEnded, out.planProblem], [false, null]);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "payment.refund");
    assert.deepEqual([audit[0].metadata.amountZMW, audit[0].metadata.userId, audit[0].metadata.reason], [15, "u1", "Paid twice"]);

    await refusedWith(() => refund({amountZMW: 5}), "failed-precondition", /already refunded/);
    assert.equal(docs.get("payments/p1").refund.amountZMW, 15);
    assert.equal(audit.length, 1, "a refused try is not recorded as a refund");
  });

  await test("a refund is refused for the wrong amount, no reason, free access or an unpaid payment", async () => {
    docs.set("payments/p1", paidPayment({amountReceivedZMW: 15}));
    await refusedWith(() => refund({amountZMW: 16}), "failed-precondition", /Only K15 arrived/);
    await refusedWith(() => refund({amountZMW: 0}), "failed-precondition", /more than K0/);
    await refusedWith(() => refund({amountZMW: undefined}), "failed-precondition", /more than K0/);
    await refusedWith(() => refund({amountZMW: -5}), "invalid-argument", /Kwacha/);
    await refusedWith(() => refund({amountZMW: 15, reason: "   "}), "invalid-argument", /Say why/);
    await refusedWith(() => refund({paymentId: "nobody"}), "not-found", /not found/);
    for (const status of ["pending", "rejected", "failed", "amount_mismatch"]) {
      docs.set("payments/p1", paidPayment({status}));
      await refusedWith(() => refund(), "failed-precondition", /was paid/);
    }
    docs.set("payments/p1", paidPayment({status: "confirmed", provider: "manual_grant", source: "admin_grant", amountZMW: 0}));
    await refusedWith(() => refund({amountZMW: 1}), "failed-precondition", /free access/);
    assert.equal(docs.get("payments/p1").refund, undefined);
    assert.equal(audit.length, 0);
  });

  await test("ending the plan ends it for the account the payment credited, and nobody else", async () => {
    // A guardian paid for a child: the child is credited. A brother holds a plan
    // from the same payment by the guardian's own cascade.
    docs.set("payments/p1", paidPayment({userId: "mum", beneficiaryUid: "u1"}));
    docs.set("users/u1", onPlan());
    docs.set("users/mum", {role: "parent", premium: true});
    docs.set("users/brother", onPlan());
    const others = [docs.get("users/mum"), docs.get("users/brother")];
    const out = await refund({endPlan: true});
    assert.equal(out.refund.accessEnded, true);
    const child = docs.get("users/u1");
    assert.deepEqual([child.premium, child.subscriptionPlan, child.subscriptionExpiry, child.subscriptionPaymentId], [false, "free", null, null]);
    assert.equal(docs.get("payments/p1").refund.accessEnded, true);
    assert.deepEqual([docs.get("users/mum"), docs.get("users/brother")], others);
    assert.equal(audit[0].after.accessEnded, true);
  });

  await test("a plan another payment pays for stays on, the refund is still written, and the answer says so", async () => {
    for (const [user, pattern] of [
      [onPlan({subscriptionPaymentId: "p2"}), /another payment/],
      [onPlan({subscriptionLifetime: true, subscriptionExpiry: null}), /no end date/],
      [onPlan({subscriptionExpiry: at(40)}), /did not come from this payment/],
    ]) {
      docs.set("payments/p1", paidPayment());
      docs.set("users/u1", user);
      const out = await refund({endPlan: true});
      assert.match(out.planProblem, pattern);
      assert.equal(out.refund.accessEnded, false);
      assert.equal(docs.get("users/u1"), user);
      assert.equal(docs.get("payments/p1").refund.amountZMW, 50);
    }
  });

  await test("nothing that arrives after a refund gives the access back", async () => {
    docs.set("payments/p1", paidPayment());
    docs.set("users/u1", onPlan());
    await refund({endPlan: true});
    const [pay, user] = [docs.get("payments/p1"), docs.get("users/u1")];
    // The webhook, the poll and the reconcile job, late or sent twice.
    const late = await activateSubscriptionFromPayment({paymentId: "p1", collectedAmount: 50, collectedCurrency: "ZMW"});
    assert.equal(late.activated || false, false);
    await markPaymentFailed({paymentId: "p1", reason: "reversed"});
    // An admin's own Confirm, from a page that was open before the refund.
    const again = await adminConfirmPayment({data: {paymentId: "p1"}});
    assert.equal(again.alreadyConfirmed, true);
    assert.equal(docs.get("payments/p1"), pay);
    assert.equal(docs.get("users/u1"), user);
    assert.equal(user.premium, false);
  });

  console.log(`\n${passed} passed`);
})().catch((err) => { console.error(err); process.exit(1); });
