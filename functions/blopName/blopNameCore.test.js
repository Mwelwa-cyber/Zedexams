/** Run: node functions/blopName/blopNameCore.test.js (test:blop-name) */
"use strict";
const assert = require("node:assert/strict");
const core = require("./blopNameCore");

const {sayableName, mayRecordName, reserveName, settleName, LIMITS} = core;
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };
const named = (displayName, preferredName) => sayableName({displayName, preferredName});

test("only the first name is used, written the way it is said", () => {
  assert.equal(named("Grace Banda"), "Grace");
  assert.equal(named("  GRACE  banda "), "Grace");
  assert.equal(named("Grace Banda", "Gracie"), "Gracie");
  assert.equal(named("Mr. Chanda Mwila"), "Chanda");
  assert.equal(named("mary-jane phiri"), "Mary-Jane");
  assert.equal(named("N’gandu Zulu"), "N'Gandu");
});
test("Zambian names pass, the ones with awkward letters too", () => {
  for (const n of ["Mutale", "Chilufya", "Bwalya", "Mwansa", "Nkandu", "Shitima", "Kassim", "Dickson", "Thandiwe", "Ng'andu", "Mwiinga", "Lweendo", "Joy", "Bupe", "Zoé"]) {
    assert.ok(named(n), n);
  }
});
test("what is not a name is refused", () => {
  for (const n of ["", " ", "A", "123", "grace123", "🙂", "xxx", "bcdfgh", "Aaaaa", "Learner", "test", "user", "zedexams.com", "a@b.com", "Иван", "x".repeat(21), "http://x.y", "Mr", null, 7]) {
    assert.equal(named(n), null, String(n));
  }
});
test("rude words are refused, however they are written", () => {
  for (const n of ["Shit", "FUCKER", "sexy", "Bítch", "poo-poo", "Satan"]) assert.equal(named(n), null, n);
});
test("a name goes out only with a yes: a grown-up's, or an adult's own", () => {
  const learner = {role: "learner"};
  const yes = (reason, limited = false) => mayRecordName(learner, {reason, limited});
  assert.ok(yes("guardian-approved") && yes("link-approved") && yes("adult-learner"));
  assert.ok(!yes("consent-pending", true) && !yes("consent-expired", true) && !yes("guardian-denied", true) && !yes("no-profile", true));
  // Allowed everywhere else today, but nobody was asked about this.
  assert.ok(!yes("migration-grace"));
  assert.ok(!mayRecordName({role: "teacher"}, {reason: "not-a-learner", limited: false}) && !mayRecordName(null, null));
});
test("the switch is off until an admin turns it on", () => {
  assert.ok(!core.nameSwitchOn(null) && !core.nameSwitchOn({}) && !core.nameSwitchOn({enabled: "true"}) && core.nameSwitchOn({enabled: true}));
});
test("one recording for each first name, kept under a mark that does not show the name", () => {
  const key = core.recordingKey(named("Grace Banda"));
  assert.equal(key, core.recordingKey(named("grace mwila")));
  assert.notEqual(key, core.recordingKey("Gracie"));
  assert.match(core.recordingPath(key), /^blop-names\/[a-f0-9]{64}\.mp3$/);
  assert.equal(core.recordingPath("../x"), null);
});

const nowMs = Date.parse("2026-12-30T10:00:00Z");
const ask = (counts, more = {}) => reserveName(counts, {key: "k1", uid: "u1", credits: 13, nowMs, ...more});
test("a name is counted before it is recorded, and two learners never pay for it together", () => {
  const first = ask(null);
  assert.ok(first.ok);
  assert.deepEqual([first.next.dayNames, first.next.monthNames, first.next.monthCredits, first.next.totalNames], [1, 1, 13, 1]);
  assert.equal(ask(first.next, {uid: "u2"}).reason, "making");
  // A server that died in the middle does not hold the name for ever.
  assert.ok(ask(first.next, {uid: "u2", nowMs: nowMs + 3 * 60 * 1000}).ok);
});
test("the limits: a day, a month, credits, and one learner changing their name again and again", () => {
  const counts = {day: "2026-12-30", month: "2026-12"};
  assert.equal(ask({...counts, dayNames: LIMITS.namesPerDay}).reason, "day-limit");
  assert.equal(ask({...counts, monthNames: LIMITS.namesPerMonth}).reason, "month-limit");
  assert.equal(ask({...counts, monthCredits: LIMITS.creditsPerMonth - 5}).reason, "credit-limit");
  assert.equal(ask({...counts, byLearner: {u1: LIMITS.newNamesPerLearnerPerDay}}).reason, "learner-limit");
  const jan = ask({...counts, dayNames: 40, monthNames: 400, monthCredits: 5000, totalNames: 400}, {nowMs: Date.parse("2027-01-01T00:00:01Z")});
  assert.deepEqual([jan.ok, jan.next.dayNames, jan.next.monthNames, jan.next.totalNames], [true, 1, 1, 401]);
});
test("a failed recording is not asked for again the same day", () => {
  const failed = settleName(ask(null).next, {key: "k1", ok: false, nowMs});
  assert.deepEqual(failed.making, {});
  assert.equal(ask(failed, {uid: "u2"}).reason, "failed-today");
  assert.ok(ask(failed, {uid: "u2", nowMs: nowMs + 86400000}).ok);
  assert.deepEqual(settleName(ask(null).next, {key: "k1", ok: true, nowMs}).failed, {});
});
console.log(`${passed} passed`);
