// Run with: node functions/incidents/paymentIncidentCore.test.js
const assert = require("node:assert/strict");
const core = require("./paymentIncidentCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = Date.UTC(2026, 11, 14, 8, 0, 0);
const MIN = 60 * 1000;
function pay(id, uid, minsAgo, status, reason, extra = {}) {
  return {id, data: {userId: uid, provider: "lenco", status, failureReason: reason,
    planName: "Pro Monthly", amountZMW: 59, createdAt: NOW - minsAgo * MIN, ...extra}};
}

test("a learner's own mistakes are not our problem", () => {
  assert.equal(core.classifyFailure({failureReason: "Insufficient funds"}), "user");
  assert.equal(core.classifyFailure({failureReason: "Wrong PIN entered"}), "user");
  assert.equal(core.classifyFailure({failureReason: "Customer cancelled the request"}), "user");
  assert.equal(core.classifyFailure({failureReason: "Lenco returned 500"}), "system");
  assert.equal(core.classifyFailure({failureReason: ""}), "system", "no reason counts as ours");
  assert.equal(core.classifyFailure({}), "system");
});

test("sorting keeps only recent Lenco failures with a person, and counts payments that went through", () => {
  const rows = [
    pay("a", "u1", 10, "failed", "Lenco 500"),
    pay("b", "u2", 20, "failed", "Insufficient balance"),
    pay("c", "u3", 30, "successful", ""),
    pay("d", "u4", 500, "failed", "Lenco 500"), // too old
    pay("e", "u5", 5, "failed", "x", {provider: "play"}),
    pay("f", "", 5, "failed", "x"),
    pay("g", "u6", 5, "pending", ""),
  ];
  const s = core.sortPayments(rows, {nowMs: NOW});
  assert.deepEqual(s.systemFailures.map((f) => f.paymentId), ["a"]);
  assert.deepEqual(s.userFailures.map((f) => f.paymentId), ["b"]);
  assert.equal(s.userFailures[0].cause, "unclear");
  assert.equal(s.paid, 1);
  const gift = pay("h", "u7", 5, "confirmed", "", {provider: "manual_grant", amountZMW: 0});
  assert.equal(core.sortPayments([...rows, gift], {nowMs: NOW}).paid, 1,
      "access an admin gave by hand does not show that payments are working");
  const later = core.sortPayments(rows, {nowMs: NOW, ignoreBeforeMs: NOW - 15 * MIN});
  assert.deepEqual(later.systemFailures.map((f) => f.paymentId), ["a"]);
  const none = core.sortPayments(rows, {nowMs: NOW, ignoreBeforeMs: NOW - 5 * MIN});
  assert.equal(none.systemFailures.length, 0, "failures before a closed problem are not counted again");
});

test("one person failing, or two failures, is not a problem", () => {
  const one = core.sortPayments([pay("a", "u1", 1, "failed", "500"), pay("b", "u1", 2, "failed", "500"),
    pay("c", "u1", 3, "failed", "500")], {nowMs: NOW});
  assert.equal(core.decideOpening(one).open, false);
  const two = core.sortPayments([pay("a", "u1", 1, "failed", "500"), pay("b", "u2", 2, "failed", "500")],
      {nowMs: NOW});
  assert.equal(core.decideOpening(two).open, false);
});

test("three of our failures across two people open a problem", () => {
  const s = core.sortPayments([pay("a", "u1", 1, "failed", "500"), pay("b", "u2", 2, "failed", "500"),
    pay("c", "u1", 3, "failed", "timeout from gateway")], {nowMs: NOW});
  const d = core.decideOpening(s);
  assert.equal(d.open, true);
  assert.equal(d.rule, "system-failures");
  assert.equal(d.people, 2);
  assert.equal(d.failures.length, 3);
});

test("when nothing at all goes through, even 'user' reasons count", () => {
  const rows = [];
  for (let i = 0; i < 6; i++) rows.push(pay(`p${i}`, `u${i % 3}`, i + 1, "failed", "Insufficient funds"));
  const s = core.sortPayments(rows, {nowMs: NOW});
  const d = core.decideOpening(s);
  assert.equal(d.open, true);
  assert.equal(d.rule, "nothing-went-through");
  assert.equal(core.failuresToAttach(s).length, 6);
  const withPaid = core.sortPayments([...rows, pay("ok", "u9", 1, "successful", "")], {nowMs: NOW});
  assert.equal(core.decideOpening(withPaid).open, false, "one payment going through means it's people, not us");
  assert.equal(core.failuresToAttach(withPaid).length, 0);
});

test("grouping by person keeps every payment and the newest reason", () => {
  const s = core.sortPayments([pay("a", "u1", 30, "failed", "old"), pay("b", "u1", 10, "failed", "new"),
    pay("c", "u2", 20, "failed", "500")], {nowMs: NOW});
  const g = core.groupByPerson(s.systemFailures);
  assert.equal(g.size, 2);
  assert.deepEqual(g.get("u1").paymentIds, ["a", "b"]);
  assert.equal(g.get("u1").reason, "new");
  assert.equal(g.get("u1").firstFailedAtMs, NOW - 30 * MIN);
  assert.equal(g.get("u1").lastFailedAtMs, NOW - 10 * MIN);
});

test("ids, reasons and day labels", () => {
  assert.equal(core.incidentIdFor(NOW), "payments_20261214-0800");
  const s = core.sortPayments([pay("a", "u1", 1, "failed", "500"), pay("b", "u2", 2, "failed", "500"),
    pay("c", "u3", 3, "failed", "")], {nowMs: NOW});
  assert.deepEqual(core.topReasons(s.systemFailures), [{reason: "500", count: 2}, {reason: "(no reason given)", count: 1}]);
  assert.equal(core.lusakaDayLabel(Date.UTC(2026, 11, 14, 23, 0)), "15 December 2026", "Lusaka is UTC+2");
});

test("people who paid since their failure are not emailed", () => {
  const affected = [
    {uid: "u1", lastFailedAtMs: NOW - 60 * MIN, planName: "Pro Monthly"},
    {uid: "u2", lastFailedAtMs: NOW - 60 * MIN, planName: "Pro Monthly"},
    {uid: "u3", lastFailedAtMs: NOW - 60 * MIN},
  ];
  const paid = new Map([["u1", NOW - 30 * MIN], ["u3", NOW - 90 * MIN]]);
  const r = core.whoToEmail(affected, paid);
  assert.deepEqual(r.paidSince, ["u1"]);
  assert.deepEqual(r.toEmail.map((p) => p.uid), ["u2", "u3"]);
  assert.equal(r.toEmail[0].failedOn, "14 December 2026");
});

test("a problem can be closed once, as fixed or not real", () => {
  assert.deepEqual(core.canClose({status: "open"}, "fixed"), {ok: true});
  assert.deepEqual(core.canClose({status: "open"}, "dismissed"), {ok: true});
  assert.equal(core.canClose({status: "fixed"}, "fixed").reason, "already-fixed");
  assert.equal(core.canClose({status: "open"}, "delete").reason, "bad-action");
  assert.equal(core.canClose(null, "fixed").reason, "not-found");
});

console.log(`\n${passed} passed`);
