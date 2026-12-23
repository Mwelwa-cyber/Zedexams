/**
 * Referral bonus days must reach the TEACHER half of a plan.
 *
 * Teacher tools read `teacherPlanExpiresAt`, not `subscriptionExpiry`. The
 * bonus used to move only the second, so a Pro teacher's "free month" was a
 * month in which every studio was back on the Free limits.
 *
 * Run: node functions/referralRedemption.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");
const {modularAdminModules} = require("./testFixtures/modularAdminStub");

const DAY = 24 * 60 * 60 * 1000;
let store = {};
let autoId = 0;
const ref = (path) => ({path});
const db = {
  collection: (col) => ({doc: (id) => ref(`${col}/${id || `auto${autoId++}`}`)}),
  runTransaction: async (fn) => fn({
    get: async (r) => ({exists: r.path in store, data: () => store[r.path]}),
    set: (r, data) => { store[r.path] = data; },
    update: (r, data) => { store[r.path] = {...store[r.path], ...data}; },
  }),
};
const ts = (d) => ({toDate: () => d});
const firestore = Object.assign(() => db, {
  FieldValue: {serverTimestamp: () => "now", increment: (n) => n},
  Timestamp: {fromDate: ts},
});
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  const modular = modularAdminModules({firestore});
  if (modular[request]) return modular[request];
  return realLoad.call(this, request, ...rest);
};
const {redeemReferralCredit, consumeReferralCredits} = require("./referralRedemption");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
const inDays = (n) => ts(new Date(Date.now() + n * DAY));
const daysLeft = (v) => Math.round((v.toDate() - Date.now()) / DAY);

(async () => {
  console.log("referralRedemption");

  await test("a referred Pro teacher's studios get the bonus month too", async () => {
    store = {
      "users/t": {referredBy: "ABC", teacherPlan: "pro", subscriptionExpiry: inDays(30), teacherPlanExpiresAt: inDays(30)},
      "users/r": {},
      "referralCodes/ABC": {uid: "r"},
    };
    assert.strictEqual((await redeemReferralCredit({userId: "t"})).status, "redeemed");
    assert.strictEqual(daysLeft(store["users/t"].subscriptionExpiry), 60);
    assert.strictEqual(daysLeft(store["users/t"].teacherPlanExpiresAt), 60);
  });

  await test("a referrer's saved months reach the studios too", async () => {
    store = {"users/t": {referralCredits: 2, teacherPlan: "max", subscriptionExpiry: inDays(30), teacherPlanExpiresAt: inDays(30)}};
    assert.strictEqual((await consumeReferralCredits({userId: "t"})).status, "consumed");
    assert.strictEqual(daysLeft(store["users/t"].subscriptionExpiry), 90);
    assert.strictEqual(daysLeft(store["users/t"].teacherPlanExpiresAt), 90);
  });

  await test("a learner, a trial, a lapsed tier and an endless tier are left alone", async () => {
    const untouched = [
      {},
      {teacherPlan: "trial", teacherTrialEndsAt: inDays(2)},
      {teacherPlan: "pro", teacherPlanExpiresAt: inDays(-3)},
      {teacherPlan: "max", teacherPlanExpiresAt: null},
    ];
    for (const fields of untouched) {
      store = {"users/u": {referralCredits: 1, subscriptionExpiry: inDays(7), ...fields}};
      await consumeReferralCredits({userId: "u"});
      assert.strictEqual(store["users/u"].teacherPlanExpiresAt, fields.teacherPlanExpiresAt);
      assert.strictEqual(daysLeft(store["users/u"].subscriptionExpiry), 37);
    }
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
