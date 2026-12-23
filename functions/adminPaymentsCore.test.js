/**
 * Unit tests for adminPaymentsCore — the Firebase-free field-shape math
 * behind the audited admin payment callables. Plain `node` assertions.
 */

const assert = require("node:assert");
const {
  teacherTierForPlan,
  resolveDurationDays,
  computeExpiry,
  resolveConfirmExpiry,
  preserveLifetime,
  grantPlanProblem,
  buildActivationFields,
  buildRevokeFields,
  decideAdminPaymentAction,
} = require("./adminPaymentsCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("adminPaymentsCore");

test("teacherTierForPlan maps pro/max ids, null otherwise", () => {
  assert.strictEqual(teacherTierForPlan("pro_monthly"), "pro");
  assert.strictEqual(teacherTierForPlan("pro_yearly"), "pro");
  assert.strictEqual(teacherTierForPlan("max_monthly"), "max");
  assert.strictEqual(teacherTierForPlan("max_yearly"), "max");
  assert.strictEqual(teacherTierForPlan("monthly"), null);
  assert.strictEqual(teacherTierForPlan("grade7_termly"), null);
  assert.strictEqual(teacherTierForPlan(undefined), null);
});

test("resolveDurationDays honours a positive request", () => {
  assert.strictEqual(resolveDurationDays({durationDays: 30}, 7), 7);
});

test("resolveDurationDays falls back to plan then 30 on 0/NaN/negative", () => {
  assert.strictEqual(resolveDurationDays({durationDays: 90}, 0), 90);
  assert.strictEqual(resolveDurationDays({durationDays: 90}, NaN), 90);
  assert.strictEqual(resolveDurationDays({durationDays: 90}, -5), 90);
  assert.strictEqual(resolveDurationDays(null, 0), 30);
  assert.strictEqual(resolveDurationDays(undefined, undefined), 30);
});

test("resolveDurationDays allows an explicit lifetime (0) only when opted in", () => {
  assert.strictEqual(resolveDurationDays({durationDays: 30}, 0, {allowLifetime: true}), 0);
  // A non-zero request is unaffected by the flag.
  assert.strictEqual(resolveDurationDays({durationDays: 30}, 45, {allowLifetime: true}), 45);
});

test("computeExpiry adds days without mutating the base date", () => {
  const base = new Date("2026-01-01T00:00:00.000Z");
  const exp = computeExpiry(base, 30);
  assert.strictEqual(exp.toISOString(), "2026-01-31T00:00:00.000Z");
  // base untouched
  assert.strictEqual(base.toISOString(), "2026-01-01T00:00:00.000Z");
});

test("computeExpiry returns null for a lifetime grant", () => {
  assert.strictEqual(computeExpiry(new Date(), 0), null);
});

test("a confirmed early renewal keeps the days already paid for", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const pay = {planId: "monthly"};
  const iso = (user, p = pay) => resolveConfirmExpiry({user, pay: p, now, durationDays: 30}).toISOString();
  const left25 = new Date("2026-01-26T00:00:00.000Z");
  assert.strictEqual(iso({subscriptionExpiry: left25}), "2026-02-25T00:00:00.000Z");
  // Firestore Timestamps, and a teacher whose only expiry is the tier's.
  assert.strictEqual(iso({subscriptionExpiry: {toDate: () => left25}}), "2026-02-25T00:00:00.000Z");
  assert.strictEqual(iso({teacherPlanExpiresAt: left25}), "2026-02-25T00:00:00.000Z");
  // Lapsed or never subscribed: a fresh period from now.
  assert.strictEqual(iso({subscriptionExpiry: new Date("2025-12-01T00:00:00.000Z")}), "2026-01-31T00:00:00.000Z");
  assert.strictEqual(iso({}), "2026-01-31T00:00:00.000Z");
  // A prorated upgrade paid for no new period, so it keeps the renewal date.
  assert.strictEqual(iso({subscriptionExpiry: left25}, {isUpgrade: true, intendedExpiry: left25}), left25.toISOString());
  assert.strictEqual(iso({subscriptionExpiry: left25}, {isUpgrade: true}), left25.toISOString());
});

test("a confirmed payment honours the store's own date and a change of tier", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const store = new Date("2026-02-10T00:00:00.000Z");
  const left = new Date("2026-10-28T00:00:00.000Z"); // 300 days
  assert.strictEqual(
      resolveConfirmExpiry({user: {subscriptionExpiry: left}, pay: {planId: "monthly", grantExpiryAt: store}, now, durationDays: 30}).toISOString(),
      store.toISOString());
  const proYear = {teacherPlan: "pro", subscriptionPlan: "pro_yearly", subscriptionExpiry: left, teacherPlanExpiresAt: left};
  const days = (resolveConfirmExpiry({user: proYear, pay: {planId: "max_monthly"}, now, durationDays: 30}) - now) / 86400000;
  assert.ok(days > 30 && days < 130, `${days}`);
});

test("a lifetime account is never given an end date", () => {
  const expiry = new Date("2026-02-01T00:00:00.000Z");
  const grant = (planId) => buildActivationFields({planId, expiry, adminId: "a", provider: "manual_grant"});
  const lifetimeMax = {subscriptionLifetime: true, subscriptionExpiry: null, teacherPlan: "max", teacherPlanExpiresAt: null};
  const f = preserveLifetime(lifetimeMax, grant("pro_monthly"));
  assert.strictEqual(f.subscriptionExpiry, null);
  assert.ok(!("teacherPlan" in f) && !("teacherPlanExpiresAt" in f), "endless Max is not replaced by dated Pro");
  // A lifetime learner plan holds no teacher tier, so a bought one is dated.
  const g = preserveLifetime({subscriptionLifetime: true}, grant("pro_monthly"));
  assert.strictEqual(g.subscriptionExpiry, null);
  assert.strictEqual(g.teacherPlanExpiresAt, expiry);
  assert.strictEqual(preserveLifetime({subscriptionExpiry: expiry}, grant("monthly")).subscriptionExpiry, expiry);
});

test("a learner plan is refused on a teacher account", () => {
  assert.match(grantPlanProblem("teacher", "monthly"), /teacher account/);
  assert.strictEqual(grantPlanProblem("teacher", "pro_monthly"), null);
  assert.strictEqual(grantPlanProblem("learner", "monthly"), null);
  assert.strictEqual(grantPlanProblem(undefined, "monthly"), null);
});

test("buildActivationFields (confirm) carries the full premium shape", () => {
  const expiry = new Date("2026-02-01T00:00:00.000Z");
  const f = buildActivationFields({
    planId: "monthly",
    expiry,
    adminId: "admin-1",
    provider: "manual_override",
    paymentId: "pay-9",
  });
  assert.strictEqual(f.plan, "premium");
  assert.strictEqual(f.premium, true);
  assert.strictEqual(f.isPremium, true);
  assert.strictEqual(f.paymentStatus, "active");
  assert.strictEqual(f.subscriptionStatus, "active");
  assert.strictEqual(f.subscriptionPlan, "monthly");
  assert.strictEqual(f.subscriptionExpiry, expiry);
  assert.strictEqual(f.subscriptionActivatedBy, "admin-1");
  assert.strictEqual(f.subscriptionProvider, "manual_override");
  assert.strictEqual(f.subscriptionPaymentId, "pay-9");
  // A learner plan carries no teacher tier and no lifetime marker.
  assert.ok(!("teacherPlan" in f));
  assert.ok(!("subscriptionLifetime" in f));
});

test("buildActivationFields sets teacher tier for a pro/max plan", () => {
  const expiry = new Date("2026-02-01T00:00:00.000Z");
  const f = buildActivationFields({
    planId: "pro_monthly",
    expiry,
    adminId: "admin-1",
    provider: "manual_grant",
  });
  assert.strictEqual(f.teacherPlan, "pro");
  assert.strictEqual(f.teacherPlanExpiresAt, expiry);
  // No payment id supplied → field omitted, not written as null.
  assert.ok(!("subscriptionPaymentId" in f));
});

test("buildActivationFields marks a lifetime grant with a null expiry", () => {
  const f = buildActivationFields({
    planId: "monthly",
    expiry: null,
    adminId: "admin-1",
    provider: "manual_grant",
    lifetime: true,
  });
  assert.strictEqual(f.subscriptionLifetime, true);
  assert.strictEqual(f.subscriptionExpiry, null);
});

test("buildRevokeFields returns the free-tier reset shape", () => {
  const f = buildRevokeFields();
  assert.strictEqual(f.plan, "free");
  assert.strictEqual(f.premium, false);
  assert.strictEqual(f.isPremium, false);
  assert.strictEqual(f.paymentStatus, "inactive");
  assert.strictEqual(f.subscriptionStatus, "inactive");
  assert.strictEqual(f.subscriptionPlan, "free");
  assert.strictEqual(f.subscriptionExpiry, null);
  assert.strictEqual(f.subscriptionProvider, null);
  assert.strictEqual(f.subscriptionPaymentId, null);
});

test("buildRevokeFields clears the lifetime and teacher-tier grants too", () => {
  // A revoke that leaves either of these behind does not revoke: planState.js
  // treats subscriptionLifetime as permanently active, and the studio usage
  // meter reads only teacherPlan / teacherPlanExpiresAt.
  const f = buildRevokeFields();
  assert.strictEqual(f.subscriptionLifetime, false);
  assert.strictEqual(f.teacherPlan, null);
  assert.strictEqual(f.teacherPlanExpiresAt, null);
});

test("revoke KEEPS the paid-history marker, so a revoked teacher cannot claim a fresh trial", () => {
  // teacherPlanActivatedAt grants nothing; it is what the existing-teacher
  // trial offer refuses on ("previously-paid"). Clearing it on revoke would
  // make every revoked Pro/Max teacher trial-eligible again.
  const f = buildRevokeFields();
  assert.ok(!("teacherPlanActivatedAt" in f), "revoke must not touch teacherPlanActivatedAt");
  const {resolveExistingTeacherTrialEligibility} = require("./teacherTrial/teacherTrialCore");
  const paidThenRevoked = {role: "teacher", teacherPlanActivatedAt: new Date("2026-01-01"), ...f};
  const eligibility = resolveExistingTeacherTrialEligibility(paidThenRevoked, new Date("2026-11-22"));
  assert.strictEqual(eligibility.eligible, false);
  assert.strictEqual(eligibility.reason, "previously-paid");
});

test("revoke clears every field a grant sets that grants access", () => {
  // Anything buildActivationFields can set to a truthy access value must be
  // reset by buildRevokeFields, or some reader keeps the grant alive.
  const grant = buildActivationFields({planId: "pro_monthly", expiry: new Date(), adminId: "a",
    provider: "manual_grant", paymentId: "p", lifetime: true});
  const revoke = buildRevokeFields();
  for (const key of Object.keys(grant)) {
    assert.ok(key in revoke, `revoke leaves ${key} as the grant set it`);
  }
});

test("confirm refuses a payment that already granted access (no double activation)", () => {
  for (const status of ["successful", "confirmed"]) {
    const d = decideAdminPaymentAction(status, "confirm");
    assert.strictEqual(d.allowed, false, status);
    assert.strictEqual(d.alreadyDone, true, status);
  }
});

test("confirm allows every unsettled status, including reversing a rejection", () => {
  for (const status of ["pending", "failed", "error", "amount_mismatch", "rejected", undefined]) {
    assert.strictEqual(decideAdminPaymentAction(status, "confirm").allowed, true, String(status));
  }
});

test("reject refuses a settled payment with a reason pointing at Revoke", () => {
  const d = decideAdminPaymentAction("successful", "reject");
  assert.strictEqual(d.allowed, false);
  assert.strictEqual(d.alreadyDone, false);
  assert.match(d.reason, /Revoke/);
});

test("rejecting twice is an idempotent no-op", () => {
  const d = decideAdminPaymentAction("rejected", "reject");
  assert.deepStrictEqual([d.allowed, d.alreadyDone], [false, true]);
  assert.strictEqual(decideAdminPaymentAction("pending", "reject").allowed, true);
});

test("adminConfirmPayment checks status inside a transaction before writing", () => {
  // Shape guard: the check must sit in the same transaction as the writes,
  // or two concurrent confirms both pass it.
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "adminPayments.js"), "utf8");
  const start = src.indexOf("exports.adminConfirmPayment");
  const body = src.slice(start, src.indexOf("exports.adminRejectPayment"));
  const txAt = body.indexOf("db.runTransaction");
  assert.ok(txAt > 0, "confirm must run in a transaction");
  const inTx = body.slice(txAt);
  assert.ok(inTx.indexOf('decideAdminPaymentAction(pay.status, "confirm")') > 0, "status decision inside the transaction");
  assert.ok(inTx.indexOf("decideAdminPaymentAction") < inTx.indexOf("tx.update("), "decision before any write");
  assert.ok(inTx.includes("tx.get(userRef)") && inTx.includes("resolveConfirmExpiry("), "expiry built from the user's live subscription");
  assert.ok(!/batch\.commit|payRef\.get\(\)/.test(body), "no non-transactional read/write path left");
});

console.log(`\n${passed} passed`);
