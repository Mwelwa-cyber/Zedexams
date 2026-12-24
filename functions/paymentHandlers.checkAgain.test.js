"use strict";

/**
 * initiateLencoPayment with `checkAgain`: the "Check again" button on the "We
 * are not sure your payment started" screen, which promises nobody pays twice.
 *
 * Two ways that promise was broken, both driven through the real handler here:
 *   1. a payment that went through more than three minutes earlier was not
 *      found, so a second collection was started;
 *   2. a Pro to Max step that went through leaves the teacher on Max, where the
 *      same plan costs the full price. The price check refused before the
 *      earlier payment was looked for, and the window asked for the full price.
 *
 * Run: node functions/paymentHandlers.checkAgain.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

const calls = {started: 0, activated: 0};
let statusAnswer = async () => ({data: {status: "pending"}});
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "./paymentProvider") {
    const lenco = realLoad.call(this, "./lencoService", ...rest);
    return {getPaymentProvider: () => ({
      normalizePhone: lenco.normalizePhone,
      detectOperator: lenco.detectOperator,
      getCollectionStatus: () => statusAnswer(),
      initiateMobileMoneyCollection: async () => {
        calls.started += 1;
        return {data: {status: "pending", id: "col"}};
      },
    })};
  }
  if (request === "./subscriptionActivation") {
    return {
      activateSubscriptionFromPayment: async () => { calls.activated += 1; return {ok: true}; },
      markPaymentFailed: async () => {},
    };
  }
  return realLoad.call(this, request, ...rest);
};

const {buildPaymentHandlers} = require("./paymentHandlers");

class FakeHttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const UID = "teacher";
const MIN = 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const inDays = (d) => new Date(Date.now() + d * 24 * 60 * MIN).toISOString();

function build({user, payment}) {
  const store = {[`users/${UID}`]: {role: "teacher", ...user}};
  if (payment) {
    store["payments/pay_1"] = {userId: UID, provider: "lenco", phoneNumber: "0977740465", ...payment};
    store[`paymentLocks/${UID}`] = {paymentId: "pay_1"};
  }
  let n = 0;
  const ref = (path) => ({
    path,
    id: path.split("/")[1],
    get: async () => ({exists: store[path] !== undefined, id: path.split("/")[1], data: () => store[path]}),
    update: async (patch) => { store[path] = {...store[path], ...patch}; },
  });
  const db = {
    collection: (col) => ({doc: (id) => ref(`${col}/${id || `new${++n}`}`)}),
    runTransaction: async (fn) => fn({
      get: (r) => r.get(),
      set: (r, data) => { store[r.path] = data; },
    }),
  };
  return buildPaymentHandlers({
    CAPABILITY_PURCHASE: "purchase",
    HttpsError: FakeHttpsError,
    FieldValue: {serverTimestamp: () => new Date().toISOString()},
    Timestamp: {fromDate: (d) => d},
    getFirestore: () => db,
    assertMayStartPurchase: async () => {},
    assertVerifiedAuth: async (request) => request.auth.uid,
    cleanString: (v, max) => String(v ?? "").trim().slice(0, max),
    lencoApiKeyValue: () => "test-key",
    lencoEmailSecrets: () => ({}),
  });
}

const pay = (state, data) => build(state).initiateLencoPayment({
  auth: {uid: UID, token: {}},
  data: {method: "mobile_money", phone: "0977740465", operator: "airtel", ...data},
});

async function main() {
  let passed = 0;
  const test = async (name, fn) => {
    calls.started = calls.activated = 0;
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  };
  const checkAgain = (ms) => ({checkAgain: true, startedAgoMs: ms});

  await test("a top-up paid 5 minutes ago is found, and no second payment starts", async () => {
    const payment = {planId: "topup_generation", status: "successful", lencoStatus: "successful", amountZMW: 25, createdAt: ago(5 * MIN)};
    const res = await pay({user: {}, payment}, {planId: "topup_generation", ...checkAgain(5 * MIN)});
    assert.strictEqual(res.status, "successful");
    assert.strictEqual(res.alreadyPaid, true);
    assert.strictEqual(res.paymentId, "pay_1");
    assert.strictEqual(calls.started, 0);
  });

  await test("an ordinary tap of Pay after a finished purchase still buys another", async () => {
    const payment = {planId: "topup_generation", status: "successful", createdAt: ago(5 * MIN)};
    const res = await pay({user: {}, payment}, {planId: "topup_generation"});
    assert.notStrictEqual(res.paymentId, "pay_1");
    assert.strictEqual(calls.started, 1);
  });

  // The teacher was on Pro and paid the small difference. They are on Max now.
  const onMax = {teacherPlan: "max", subscriptionPlan: "max_monthly", subscriptionExpiry: inDays(15), teacherPlanExpiresAt: inDays(15)};
  const step = (over) => ({planId: "max_monthly", isUpgrade: true, amountZMW: 45, createdAt: ago(2 * MIN), ...over});

  await test("a Pro to Max step that went through is reported as paid, not re-priced", async () => {
    const res = await pay(
        {user: onMax, payment: step({status: "successful"})},
        {planId: "max_monthly", expectedAmountZMW: 45, ...checkAgain(2 * MIN)},
    );
    assert.strictEqual(res.status, "successful");
    assert.strictEqual(res.amountZMW, 45);
    assert.strictEqual(calls.started, 0);
  });

  await test("a collected payment whose access is not on yet is turned on", async () => {
    statusAnswer = async () => ({data: {status: "successful", amount: 45, currency: "ZMW"}});
    const res = await pay(
        {user: onMax, payment: step({status: "pending", lencoStatus: "unknown", createdAt: ago(40 * MIN)})},
        {planId: "max_monthly", expectedAmountZMW: 45, ...checkAgain(40 * MIN)},
    );
    assert.strictEqual(res.status, "successful");
    assert.strictEqual(calls.activated, 1);
    assert.strictEqual(calls.started, 0);
  });

  await test("with no earlier payment, a changed price is still refused before any charge", async () => {
    await assert.rejects(
        pay({user: onMax}, {planId: "max_monthly", expectedAmountZMW: 45, ...checkAgain(2 * MIN)}),
        (err) => err.details?.code === "quote-changed",
    );
    assert.strictEqual(calls.started, 0);
  });

  await test("a changed price on an ordinary tap is refused as before", async () => {
    await assert.rejects(
        pay({user: onMax, payment: step({status: "successful"})}, {planId: "max_monthly", expectedAmountZMW: 45}),
        (err) => err.details?.code === "quote-changed",
    );
  });

  console.log(`\npaymentHandlers.checkAgain: ${passed} checks passed`);
}

main()
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(() => { Module._load = realLoad; });
