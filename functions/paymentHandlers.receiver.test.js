"use strict";

/**
 * A learner plan is refused when the account it is FOR is a teacher's, both at
 * the quote and at the payment, before anything is written or charged. A
 * teacher or a guardian paying for a linked child still goes through.
 *
 * Mock provider and an in-memory Firestore, like paymentHandlers.linkTag.test.js.
 * Run: node functions/paymentHandlers.receiver.test.js
 */

process.env.NODE_ENV = "test";
process.env.PAYMENTS_PROVIDER = "mock";

const assert = require("node:assert");
const {buildPaymentHandlers} = require("./paymentHandlers");
const {planReceiverProblem} = require("./paymentInitiationCore");

class FakeHttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function setup() {
  const store = {
    "users/teach": {displayName: "Teacher", role: "teacher"},
    "users/guard": {displayName: "Guardian", role: "parent"},
    "users/kid": {displayName: "Kid", role: "learner"},
    "users/teachkid": {displayName: "Teacher two", role: "teacher"},
    "parentLinks/teach_kid": {parentUid: "teach", learnerUid: "kid", guardianRole: "owner", consent: {state: "approved"}},
    "parentLinks/guard_teachkid": {
      parentUid: "guard", learnerUid: "teachkid", guardianRole: "owner", consent: {state: "approved"},
    },
  };
  const payments = [];
  let n = 0;
  const ref = (path) => ({
    __path: path,
    id: path.split("/")[1],
    get: async () => ({exists: store[path] !== undefined, id: path.split("/")[1], data: () => store[path]}),
    update: async (patch) => { store[path] = {...(store[path] || {}), ...patch}; },
    set: async (data) => { store[path] = data; },
  });
  const db = {
    collection: (col) => ({
      doc: (id) => ref(`${col}/${id || `gen${++n}`}`),
      where: (field, _op, value) => ({
        get: async () => ({
          docs: Object.keys(store)
              .filter((k) => k.startsWith(`${col}/`) && store[k][field] === value)
              .map((k) => ({id: k.split("/")[1], data: () => store[k]})),
        }),
      }),
    }),
    runTransaction: async (fn) => fn({
      get: async (r) => r.get(),
      set: (r, data) => {
        store[r.__path] = data;
        if (r.__path.startsWith("payments/")) payments.push(data);
      },
    }),
  };
  const handlers = buildPaymentHandlers({
    HttpsError: FakeHttpsError,
    FieldValue: {serverTimestamp: () => "TS"},
    Timestamp: {fromDate: (d) => d},
    getFirestore: () => db,
    assertMayStartPurchase: async () => {},
    assertVerifiedAuth: async (req) => req.auth.uid,
    cleanString: (v, max) => String(v ?? "").trim().slice(0, max),
    lencoApiKeyValue: () => "test-key",
    lencoEmailSecrets: () => ({}),
  });
  const call = (name, uid, data) => handlers[name]({
    auth: {uid, token: {}},
    data: {method: "mobile_money", phone: "0971234567", operator: "airtel", ...data},
  });
  return {call, payments};
}

const refused = (err) => err.code === "permission-denied" && err.details?.reason === "teacher-account" &&
  /teacher account/.test(err.message);

(async () => {
  let passed = 0;
  const test = async (name, fn) => { await fn(); passed += 1; console.log(`  ✓ ${name}`); };

  await test("the rule: learner plans only, and only on a teacher account", () => {
    const plan = (id, kind) => ({id, kind});
    assert.ok(planReceiverProblem({plan: plan("monthly"), receiverRole: "teacher"}));
    assert.ok(planReceiverProblem({plan: plan("day_pass"), receiverRole: "teacher"}));
    assert.strictEqual(planReceiverProblem({plan: plan("pro_monthly"), receiverRole: "teacher"}), null);
    assert.strictEqual(planReceiverProblem({plan: plan("max_yearly"), receiverRole: "teacher"}), null);
    assert.strictEqual(planReceiverProblem({plan: plan("topup_generation", "topup"), receiverRole: "teacher"}), null);
    for (const receiverRole of ["learner", "student", "parent", undefined]) {
      assert.strictEqual(planReceiverProblem({plan: plan("monthly"), receiverRole}), null);
    }
  });

  await test("a teacher is refused the quote and the payment, and nothing is written", async () => {
    const {call, payments} = setup();
    await assert.rejects(call("getUpgradeQuote", "teach", {planId: "monthly"}), refused);
    await assert.rejects(call("initiateLencoPayment", "teach", {planId: "monthly"}), refused);
    // Naming yourself as the child changes nothing.
    await assert.rejects(call("initiateLencoPayment", "teach", {planId: "monthly", beneficiaryUid: "teach"}), refused);
    assert.strictEqual(payments.length, 0);
  });

  await test("a teacher still buys Pro and an extra document", async () => {
    for (const planId of ["pro_monthly", "topup_generation"]) {
      const {call, payments} = setup();
      assert.ok((await call("getUpgradeQuote", "teach", {planId})).amountZMW > 0);
      assert.ok((await call("initiateLencoPayment", "teach", {planId})).paymentId);
      assert.strictEqual(payments.length, 1);
    }
  });

  await test("a teacher paying for a linked child goes through, for the child", async () => {
    const {call, payments} = setup();
    assert.strictEqual((await call("getUpgradeQuote", "teach", {planId: "monthly", beneficiaryUid: "kid"})).amountZMW, 50);
    await call("initiateLencoPayment", "teach", {planId: "monthly", beneficiaryUid: "kid"});
    assert.strictEqual(payments[0].beneficiaryUid, "kid");
    assert.strictEqual(payments[0].userId, "teach");
  });

  await test("a guardian cannot buy a learner plan for a teacher account", async () => {
    const {call, payments} = setup();
    await assert.rejects(call("initiateLencoPayment", "guard", {planId: "monthly", beneficiaryUid: "teachkid"}), refused);
    assert.strictEqual(payments.length, 0);
  });

  await test("a learner buys as before", async () => {
    const {call, payments} = setup();
    await call("initiateLencoPayment", "kid", {planId: "weekly"});
    assert.strictEqual(payments[0].planId, "weekly");
  });

  console.log(`\npaymentHandlers.receiver: ${passed} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
