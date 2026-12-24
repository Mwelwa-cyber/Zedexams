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
const {adminConfirmPayment, adminGrantPremium} = require("./adminPayments");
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

  console.log(`\n${passed} passed`);
})().catch((err) => { console.error(err); process.exit(1); });
