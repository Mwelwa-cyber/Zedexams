// Plain-node tests for the live-challenge decision core (PROMPT 9).
// Run: node functions/duel/duelCore.test.js

"use strict";

const assert = require("node:assert");
const {
  QUEUE_TTL_MS,
  correctIndexOf,
  pickOpponent,
  drawQuestions,
  gradeSubmission,
  settleMatch,
  LIVE_RACE_AGREEMENT_VERSION,
  mayRaceLive,
  raceNickname,
  raceNames,
} = require("./duelCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const NOW = 1_000_000_000;

test("pairs the oldest live entry in the same grade, never yourself", () => {
  const waiting = [
    { uid: "self", grade: 7, createdAtMs: NOW - 10 },
    { uid: "older", grade: 7, createdAtMs: NOW - 5000 },
    { uid: "newer", grade: 7, createdAtMs: NOW - 100 },
    { uid: "other-grade", grade: 6, createdAtMs: NOW - 9000 },
  ];
  assert.deepStrictEqual(pickOpponent(waiting, { uid: "self", grade: 7 }, NOW), { uid: "older" });
});

test("a stale queue entry is a ghost, not an opponent", () => {
  const waiting = [{ uid: "ghost", grade: 7, createdAtMs: NOW - QUEUE_TTL_MS - 1 }];
  assert.strictEqual(pickOpponent(waiting, { uid: "me", grade: 7 }, NOW), null);
});

test("no grade means no pairing — never a cross-grade race by accident", () => {
  const waiting = [{ uid: "w", grade: 7, createdAtMs: NOW }];
  assert.strictEqual(pickOpponent(waiting, { uid: "me", grade: undefined }, NOW), null);
});

test("the question draw is deterministic per match id — both players get the same set", () => {
  const bank = Array.from({ length: 20 }, (_, i) => ({ id: `q${i}`, answer: 0 }));
  const a = drawQuestions(bank, "match-abc", 5);
  const b = drawQuestions(bank, "match-abc", 5);
  assert.deepStrictEqual(a.map((q) => q.id), b.map((q) => q.id));
  assert.strictEqual(a.length, 5);
  // A different match draws a different set (with overwhelming likelihood
  // on a 20-question bank; pinned here as a regression guard).
  const c = drawQuestions(bank, "match-xyz", 5);
  assert.notDeepStrictEqual(a.map((q) => q.id), c.map((q) => q.id));
});

test("a bank smaller than the draw is used whole, never padded", () => {
  const bank = [{ id: "q1", answer: 0 }, { id: "q2", answer: 1 }];
  assert.strictEqual(drawQuestions(bank, "m", 5).length, 2);
});

test("grading resolves the REAL bank shape — answer is the option STRING", () => {
  // The games bank stores answer as the answer string ('42'), matched
  // loosely — the exact shape gamesSeed.js ships. Grading against an
  // integer-index assumption marked every honest answer wrong.
  const qs = [
    { options: ["42", "36", "48"], answer: "42" },   // correct index 0
    { options: [30, 35, 40], answer: "40" },          // loose: 40 vs "40" → 2
    { options: ["a", "b"], answer: "zzz" },           // no match → ungradable
  ];
  const g = gradeSubmission(qs, [0, 2, 0]);
  assert.deepStrictEqual(g, { correct: 2, total: 3, score: 20 });
  // Nulls and gaps are wrong answers, not errors.
  assert.strictEqual(gradeSubmission(qs, [null]).correct, 0);
});

test("an integer answer is accepted as an index, bounds-checked", () => {
  const qs = [{ options: ["x", "y"], answer: 1 }, { options: ["x"], answer: 9 }];
  const g = gradeSubmission(qs, [1, 0]);
  assert.strictEqual(g.correct, 1);
});

test("settle records the first score and waits for the opponent", () => {
  const match = { state: "active", players: ["a", "b"], scores: {}, startedAtMs: NOW };
  const r = settleMatch(match, "a", 30, NOW + 1000);
  assert.ok(r.ok);
  assert.strictEqual(r.patch.scores.a, 30);
  assert.strictEqual(r.patch.state, undefined);
});

test("the second score decides the winner; equal scores draw", () => {
  const match = { state: "active", players: ["a", "b"], scores: { a: 30 }, startedAtMs: NOW };
  const win = settleMatch(match, "b", 40, NOW + 1000);
  assert.strictEqual(win.patch.winner, "b");
  assert.strictEqual(win.patch.state, "done");
  const draw = settleMatch(match, "b", 30, NOW + 1000);
  assert.strictEqual(draw.patch.winner, null);
  assert.strictEqual(draw.patch.draw, true);
});

test("a non-player, a resubmission, and an expired match are all refused", () => {
  const match = { state: "active", players: ["a", "b"], scores: { a: 10 }, startedAtMs: NOW };
  assert.strictEqual(settleMatch(match, "x", 10, NOW).reason, "not_a_player");
  assert.strictEqual(settleMatch(match, "a", 10, NOW).reason, "already_submitted");
  const late = settleMatch(match, "b", 10, NOW + 11 * 60 * 1000);
  assert.strictEqual(late.reason, "match_expired");
  assert.strictEqual(settleMatch({ ...match, state: "done" }, "b", 10, NOW).reason, "match_done");
});

test("options are dealt per match — the answer is not pinned to slot A", () => {
  // The banks list the correct answer first; a match that served stored
  // order let either player win by always tapping the top option.
  const bank = Array.from({ length: 12 }, (_, i) => ({
    id: `q${i}`,
    question: `Q${i}`,
    options: ["right", "wrong1", "wrong2", "wrong3"],
    answer: "right",
  }));
  const drawn = drawQuestions(bank, "match-deal", 5);
  // Grading still finds every answer where it moved to…
  for (const q of drawn) {
    assert.strictEqual(q.options[correctIndexOf(q)], "right");
  }
  // …and across five 4-option deals, at least one moved off slot A
  // (all-first survives a fair deal with probability 4^-5 ≈ 0.1%; the
  // seed is fixed, so this is deterministic, not flaky).
  assert.ok(drawn.some((q) => correctIndexOf(q) !== 0), "every deal left the answer at A");
  // Both players get the SAME deal — determinism covers option order too.
  const again = drawQuestions(bank, "match-deal", 5);
  assert.deepStrictEqual(drawn.map((q) => q.options), again.map((q) => q.options));
});

test("an integer answer is normalised to its option's TEXT through the deal", () => {
  // Normalised to text, never remapped to the dealt index: the live
  // client's verdict paint (DuelLive via the client correctIndexFor)
  // reads every answer as option text, so a dealt integer index over
  // numeric-text options would grade right server-side and paint the
  // wrong option on screen. Text resolves identically on both sides.
  const bank = [
    { id: "q0", options: ["alpha", "beta", "gamma", "delta"], answer: 2 }, // gamma
    { id: "q1", options: ["0", "1", "2", "3"], answer: 1 },                // the trap case
  ];
  const drawn = drawQuestions(bank, "match-int", 5);
  for (const q of drawn) {
    const original = bank.find((b) => b.id === q.id);
    const wantText = String(original.options[original.answer]);
    assert.strictEqual(typeof q.answer, "string");
    assert.strictEqual(q.answer, wantText);
    // Server grading and text-matching clients agree on the same option.
    assert.strictEqual(String(q.options[correctIndexOf(q)]), wantText);
    assert.strictEqual(
      q.options.findIndex((o) => String(o) === String(q.answer)),
      correctIndexOf(q),
    );
  }
});

test("a learner may race only after agreeing to the current race agreement", () => {
  assert.strictEqual(mayRaceLive(null), false);
  assert.strictEqual(mayRaceLive({}), false);
  assert.strictEqual(mayRaceLive({ role: "learner" }), false);
  assert.strictEqual(mayRaceLive({ liveRaceAgreement: { version: LIVE_RACE_AGREEMENT_VERSION } }), true);
  assert.strictEqual(mayRaceLive({ liveRaceAgreement: { version: LIVE_RACE_AGREEMENT_VERSION + 1 } }), true);
  assert.strictEqual(mayRaceLive({ liveRaceAgreement: { version: LIVE_RACE_AGREEMENT_VERSION - 1 } }), false);
  assert.strictEqual(mayRaceLive({ liveRaceAgreement: "yes" }), false);
});

test("a guardian's OFF still blocks a learner who agreed; no decision does not", () => {
  const agreed = { liveRaceAgreement: { version: LIVE_RACE_AGREEMENT_VERSION } };
  assert.strictEqual(mayRaceLive({ ...agreed, guardianControls: { challenges: false } }), false);
  assert.strictEqual(mayRaceLive({ ...agreed, guardianControls: { challenges: null } }), true);
  assert.strictEqual(mayRaceLive({ ...agreed, guardianControls: { challenges: true } }), true);
  assert.strictEqual(mayRaceLive({ ...agreed, guardianControls: { challenges: "false" } }), true);
});

test("a race nickname is an adjective and an animal, the same every time for one uid", () => {
  const nick = raceNickname("learner-abc");
  assert.match(nick, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.strictEqual(raceNickname("learner-abc"), nick);
  // It never carries anything from the uid itself.
  assert.ok(!nick.toLowerCase().includes("learner"));
  const many = new Set(Array.from({ length: 200 }, (_, i) => raceNickname(`uid-${i}`)));
  assert.ok(many.size > 50, `only ${many.size} distinct nicknames over 200 uids`);
});

test("two racers who draw the same nickname are still told apart", () => {
  let a = null;
  let b = null;
  for (let i = 0; i < 5000 && !b; i += 1) {
    for (let j = i + 1; j < i + 50; j += 1) {
      if (raceNickname(`u${i}`) === raceNickname(`u${j}`)) { a = `u${i}`; b = `u${j}`; break; }
    }
  }
  assert.ok(a && b, "expected a nickname collision among a few thousand uids");
  const names = raceNames(a, b);
  assert.notStrictEqual(names[a], names[b]);
  assert.strictEqual(names[a], raceNickname(a));
});

console.log(`\n${passed} duel core tests passed.`);
