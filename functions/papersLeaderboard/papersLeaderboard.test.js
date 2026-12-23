/**
 * The past papers weekly board: its rules (papersLeaderboardCore) and the
 * rollup that applies them (rollup.boardPaperAttempt) against a fake
 * Firestore. Plain node; `test:papers-leaderboard`.
 */
"use strict";

const assert = require("node:assert/strict");
const core = require("./papersLeaderboardCore");
const {boardPaperAttempt, otherSubmittedIds, weekIdForAttempt} = require("./rollup");

let failures = 0;
const pending = [];
function test(name, fn) {
  pending.push((async () => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failures += 1;
      console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
    }
  })());
}

// ── Rules ───────────────────────────────────────────────────────────────
test("a finished paper is 20 points plus 1 for every 1%", () => {
  assert.equal(core.paperPoints(68), 88);
  assert.equal(core.paperPoints(0), 20);
  assert.equal(core.paperPoints(100), 120);
  assert.equal(core.paperPoints(67.6), 88);
  assert.equal(core.paperPoints(140), 120);
  assert.equal(core.paperPoints(undefined), 20);
});

test("only a first, on-time, exam attempt counts", () => {
  const base = {mode: "exam", status: "submitted", unverifiedTiming: false};
  assert.deepEqual(core.attemptMayCount(base), {ok: true});
  assert.equal(core.attemptMayCount({...base, mode: "practice"}).reason, "not-exam");
  assert.equal(core.attemptMayCount({...base, status: "expired"}).reason, "not-submitted");
  assert.equal(core.attemptMayCount({...base, unverifiedTiming: true}).reason, "unverified-timing");
  assert.equal(core.attemptMayCount({...base, otherSubmittedIds: ["a1"]}).reason, "not-first-try");
});

test("a paper is counted once a week, however often the write is retried", () => {
  const one = core.nextEntry({}, {paperId: "p1", points: 88});
  assert.deepEqual(one, {points: 88, papers: 1, paperIds: ["p1"]});
  const two = core.nextEntry(one, {paperId: "p2", points: 70});
  assert.deepEqual(two, {points: 158, papers: 2, paperIds: ["p1", "p2"]});
  assert.equal(core.nextEntry(two, {paperId: "p1", points: 88}), null);
});

// ── Rollup, against a fake Firestore ────────────────────────────────────
function fakeDb(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const ref = (path) => ({
    path,
    get: async () => ({exists: docs.has(path), data: () => docs.get(path)}),
    set: async (data, opts) => {
      docs.set(path, opts?.merge ? {...(docs.get(path) || {}), ...data} : data);
    },
    collection: (name) => col(`${path}/${name}`),
  });
  const col = (path) => ({doc: (id) => ref(`${path}/${id}`)});
  return {
    docs,
    doc: (path) => ref(path),
    collection: (name) => col(name),
  };
}

const SUBMITTED_AT = Date.UTC(2026, 11, 17, 10, 0, 0); // Thursday 17 Dec 2026
const attempt = (over = {}) => ({
  learnerId: "u1", paperId: "p1", mode: "exam", status: "submitted",
  unverifiedTiming: false, score: {right: 34, total: 50, percent: 68},
  submittedAtMs: SUBMITTED_AT, ...over,
});
const learner = {"users/u1": {role: "learner", grade: "7", displayName: "Chanda Mwale"}};
const yes = async () => true;
const none = async () => [];
const stamp = () => "now";

test("a first exam attempt lands on the learner's grade and week", async () => {
  const db = fakeDb(learner);
  const res = await boardPaperAttempt({
    db, attempt: attempt(), attemptId: "a1", resolveConsent: yes, findOthers: none, serverTimestamp: stamp,
  });
  const week = weekIdForAttempt(SUBMITTED_AT);
  assert.equal(week, "2026-W51");
  assert.equal(res.written, true);
  assert.equal(res.path, `papersLeaderboards/7/weeks/${week}/entries/u1`);
  const row = db.docs.get(res.path);
  assert.equal(row.points, 88);
  assert.equal(row.papers, 1);
  assert.equal(row.displayName, "Chanda M.");
  assert.equal(row.uid, "u1");
});

test("a second paper adds up, and the same paper again adds nothing", async () => {
  const db = fakeDb(learner);
  const args = {db, resolveConsent: yes, findOthers: none, serverTimestamp: stamp};
  await boardPaperAttempt({...args, attempt: attempt(), attemptId: "a1"});
  await boardPaperAttempt({...args, attempt: attempt({paperId: "p2", score: {percent: 50}}), attemptId: "a2"});
  const again = await boardPaperAttempt({...args, attempt: attempt(), attemptId: "a1"});
  assert.equal(again.reason, "already-counted");
  const row = db.docs.get(`papersLeaderboards/7/weeks/2026-W51/entries/u1`);
  assert.equal(row.points, 158);
  assert.equal(row.papers, 2);
});

test("a retake, practice, a refused consent or a private profile earns nothing", async () => {
  const db = fakeDb({
    ...learner,
    "users/u2": {role: "learner", grade: "7", learnerSettings: {privacy: {profileVisibility: "private"}}},
  });
  const base = {db, attemptId: "a9", serverTimestamp: stamp};
  assert.equal((await boardPaperAttempt({...base, attempt: attempt(), resolveConsent: yes, findOthers: async () => ["a0"]})).reason, "not-first-try");
  assert.equal((await boardPaperAttempt({...base, attempt: attempt({mode: "practice"}), resolveConsent: yes, findOthers: none})).reason, "not-exam");
  assert.equal((await boardPaperAttempt({...base, attempt: attempt(), resolveConsent: async () => false, findOthers: none})).written, false);
  assert.equal((await boardPaperAttempt({...base, attempt: attempt({learnerId: "u2"}), resolveConsent: yes, findOthers: none})).written, false);
  assert.equal(db.docs.has("papersLeaderboards/7/weeks/2026-W51/entries/u1"), false);
});

test("a failed first-try lookup earns nothing rather than guessing", async () => {
  const db = fakeDb(learner);
  const res = await boardPaperAttempt({
    db, attempt: attempt(), attemptId: "a1", resolveConsent: yes, serverTimestamp: stamp,
    findOthers: async () => { throw new Error("offline"); },
  });
  assert.equal(res.reason, "lookup-failed");
});

test("the first-try lookup is a query firestore.indexes.json can serve", async () => {
  // Firestore needs the exact fields AND direction; a mismatch fails every call
  // and leaves the board empty.
  const shape = {eq: [], order: null};
  const q = {
    where: (f, op) => { assert.equal(op, "=="); shape.eq.push(f); return q; },
    orderBy: (f, dir) => { shape.order = [f, dir === "desc" ? "DESCENDING" : "ASCENDING"]; return q; },
    limit: () => q,
    get: async () => ({docs: [
      {id: "a1", data: () => ({mode: "exam"})},
      {id: "a0", data: () => ({mode: "exam"})},
      {id: "p0", data: () => ({mode: "practice"})},
    ]}),
  };
  const ids = await otherSubmittedIds({collection: () => q}, {uid: "u1", paperId: "p1", attemptId: "a1"});
  assert.deepEqual(ids, ["a0"]);
  const {indexes} = require("../../firestore.indexes.json");
  const served = indexes.some((i) => {
    if (i.collectionGroup !== "paperQuizAttempts" || i.fields.length !== shape.eq.length + 1) return false;
    const last = i.fields[i.fields.length - 1];
    const eq = i.fields.slice(0, -1).map((f) => f.fieldPath).sort();
    return last.fieldPath === shape.order[0] && last.order === shape.order[1] &&
      JSON.stringify(eq) === JSON.stringify([...shape.eq].sort());
  });
  assert.ok(served, `no index for ${JSON.stringify(shape)}`);
});

Promise.all(pending).then(() => {
  if (failures) {
    console.error(`papers leaderboard — ${failures} failed`);
    process.exit(1);
  }
  console.log("papers leaderboard — all passed");
});
