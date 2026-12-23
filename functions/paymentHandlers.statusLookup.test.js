"use strict";

/**
 * `getLencoPaymentStatus` answers the "waiting for your payment" poll.
 *
 * #2622 made both of its return paths build their message with
 * `statusLookupMessage` — but imported that helper inside a DIFFERENT handler
 * (`initiateLencoPayment`), so in this one it was an undefined identifier.
 * Every poll of a payment not yet activated threw a ReferenceError, which the
 * client sees as a bare "internal" error. Activation itself still happened
 * through the webhook and Till's reconcile, so nothing but the buyer's screen
 * noticed. `no-undef` is not enabled for functions/, so lint could not see it.
 *
 * These tests drive BOTH paths (a fresh Lenco answer, and a failed lookup that
 * falls back to the last known status) through the real handler, with the
 * provider stubbed, so the identifier has to resolve at runtime.
 *
 * Plain `node` script. Run: node functions/paymentHandlers.statusLookup.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

let providerBehaviour = null;
let activation = async () => ({ok: true, activated: true});
let webhookResult = null;
const alerts = [];
const ledger = {released: [], claim: () => ({shouldProcess: true, outcome: "claimed", key: "k1"})};
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "./paymentProvider") {
    return {getPaymentProvider: () => ({
      getCollectionStatus: async () => providerBehaviour(),
      submitMobileMoneyOtp: async () => providerBehaviour(),
      verifyWebhookSignature: () => true,
    })};
  }
  if (request === "./subscriptionActivation") {
    return {activateSubscriptionFromPayment: (args) => activation(args), markPaymentFailed: async () => {}};
  }
  if (request === "./opsAlert") return {sendOpsAlert: async (a) => { alerts.push(a); }};
  if (request === "./lencoWebhookProcessor") return {processLencoWebhookEvent: async () => webhookResult()};
  if (request === "./webhookEventLedger") {
    return {
      claimWebhookEvent: async () => ledger.claim(),
      releaseWebhookEvent: async ({key}) => { ledger.released.push(key); return true; },
    };
  }
  return realLoad.call(this, request, ...rest);
};

const {buildPaymentHandlers} = require("./paymentHandlers");

class FakeHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const UID = "buyer_1";

function build(payment) {
  const updates = [];
  const db = {
    collection: (name) => ({
      where() { return this; },
      limit() { return this; },
      get: async () => ({forEach: (fn) => fn({id: "pay_1", data: () => payment})}),
      doc: () => ({
        get: async () => (name === "payments" ?
          {exists: true, data: () => payment} :
          {exists: true, data: () => ({role: "learner"})}),
        update: async (data) => {
          updates.push(data);
        },
      }),
    }),
  };
  const handlers = buildPaymentHandlers({
    CAPABILITY_PURCHASE: "purchase",
    HttpsError: FakeHttpsError,
    getFirestore: () => db,
    assertAdminSecondFactor: async () => {},
    assertLearnerCapability: async () => {},
    assertVerifiedAuth: async (request) => request.auth.uid,
    cleanString: (value, max) => String(value ?? "").trim().slice(0, max),
    crypto: require("node:crypto"),
    emailSmtpPassword: {value: () => ""},
    emailSmtpUser: {value: () => ""},
    googlePlaySaJson: {value: () => ""},
    lencoApiKeyValue: () => "test-key",
    lencoEmailSecrets: () => ({}),
    raisePlayConfigError: () => {},
    recordAppCheckCallable: () => {},
    shouldSendWebhookAlert: () => false,
  });
  return {handlers, updates};
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

async function main() {
  console.log("\npaymentHandlers — getLencoPaymentStatus answers the poll\n");

  await test("a pending payment reports Lenco's status and message", async () => {
    providerBehaviour = async () => ({data: {status: "pay-offline", message: "Approve on your phone"}});
    const {handlers, updates} = build({userId: UID, status: "pending", lencoStatus: "pending"});

    const res = await handlers.getLencoPaymentStatus({auth: {uid: UID}, data: {paymentId: "pay_1"}});

    assert.strictEqual(res.status, "pay-offline");
    assert.strictEqual(res.message, "Approve on your phone");
    assert.strictEqual(updates.length, 1, "the fresh status is persisted");
  });

  await test("a failed lookup falls back to the last known status instead of erroring", async () => {
    providerBehaviour = async () => {
      throw new Error("lenco timeout");
    };
    const {handlers} = build({userId: UID, status: "pending", lencoStatus: "pending"});
    const warn = console.warn;
    console.warn = () => {};
    try {
      const res = await handlers.getLencoPaymentStatus({auth: {uid: UID}, data: {paymentId: "pay_1"}});
      assert.strictEqual(res.status, "pending");
      assert.ok("message" in res, "the fallback still carries a message field");
    } finally {
      console.warn = warn;
    }
  });

  // ── Paid is not the same as active ──────────────────────────────────────
  const paid = async () => ({data: {status: "successful", amount: 50, currency: "ZMW"}});
  const poll = (payment) => build(payment).handlers
      .getLencoPaymentStatus({auth: {uid: UID}, data: {paymentId: "pay_1"}});
  const otp = (payment) => build(payment).handlers
      .submitLencoOtp({auth: {uid: UID}, data: {paymentId: "pay_1", otp: "1234"}});
  const pending = {userId: UID, status: "pending", lencoStatus: "pending"};
  const quiet = async (fn) => {
    const {error, warn} = console;
    console.error = console.warn = () => {};
    try {
      return await fn();
    } finally {
      Object.assign(console, {error, warn});
    }
  };

  await test("collected and activated is successful", async () => {
    providerBehaviour = paid;
    assert.strictEqual((await poll(pending)).status, "successful");
    assert.strictEqual((await otp(pending)).status, "successful");
  });

  await test("an activation that threw is not reported as successful, or as failed", async () => {
    activation = async () => { throw new Error("firestore down"); };
    for (const ask of [poll, otp]) {
      const res = await quiet(() => ask(pending));
      assert.strictEqual(res.status, "pending");
      assert.match(res.message, /do not need to pay again/);
    }
  });

  await test("a short payment says to contact support, and alerts the admins once", async () => {
    activation = async () => ({ok: false, reason: "amount-mismatch", amountMismatch: {reason: "short", userId: UID}});
    alerts.length = 0;
    const first = await quiet(() => poll(pending));
    assert.strictEqual(first.status, "pending", "never 'failed': old apps would say no money was taken");
    assert.strictEqual(first.needsSupport, true);
    assert.match(first.message, /contact support/i);
    const again = await quiet(() => poll({...pending, status: "amount_mismatch", lencoStatus: "successful"}));
    assert.strictEqual(again.needsSupport, true);
    assert.strictEqual(alerts.length, 1);
  });

  await test("a short payment found by 'check my payment' alerts the admins too", async () => {
    alerts.length = 0;
    const res = await quiet(() => build(pending).handlers.recoverMyPendingPayments({auth: {uid: UID}}));
    assert.strictEqual(res.recovered, 0);
    assert.strictEqual(alerts.length, 1);
    assert.match(alerts[0].lines[0], /pay_1/);
  });

  await test("a failed lookup never turns Lenco's 'successful' into ours", async () => {
    providerBehaviour = async () => { throw new Error("timeout"); };
    const res = await quiet(() => poll({...pending, lencoStatus: "successful"}));
    assert.strictEqual(res.status, "pending");
    const short = await quiet(() => poll({...pending, status: "amount_mismatch", lencoStatus: "successful"}));
    assert.strictEqual(short.needsSupport, true);
  });

  // ── The webhook gives its claim back when processing fails ──────────────
  const deliver = async () => {
    const res = {status(c) { this.code = c; return this; }, send() { return this; }};
    await quiet(() => build(pending).handlers.lencoWebhook(
        {method: "POST", get: () => "sig", rawBody: "", body: {data: {reference: "pay_1"}}}, res));
    return res.code;
  };
  await test("a webhook that failed to process releases its claim before the 500", async () => {
    webhookResult = () => { throw new Error("firestore down"); };
    assert.strictEqual(await deliver(), 500);
    assert.deepStrictEqual(ledger.released, ["k1"]);
  });
  await test("a processed webhook keeps its claim", async () => {
    ledger.released.length = 0;
    webhookResult = () => ({matched: true, action: "activated"});
    assert.strictEqual(await deliver(), 200);
    assert.deepStrictEqual(ledger.released, []);
  });

  console.log(`\n${passed} passed`);
}

main()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => {
      Module._load = realLoad;
    });
