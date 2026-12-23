/**
 * The live-race matcher and lobby (./index.js) against an in-memory
 * Firestore: who gets paired once the queue holds leftovers, a learner
 * somebody else already paired, or a game an admin switched off.
 *
 *   node functions/duel/duelQueue.test.js
 */

"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");

// CI runs this with ROOT deps only, where firebase-functions is not
// installed. The triggers are registrations; the stub hands back the body.
const origLoad = Module._load;
let db;
Module._load = function(request, ...rest) {
  if (request === "firebase-functions/v2/firestore") return {onDocumentCreated: (_opts, fn) => fn};
  if (request === "firebase-functions/v2/https") return {onCall: (_opts, fn) => fn, HttpsError: Error};
  if (request === "firebase-admin/firestore") {
    return {getFirestore: () => db, FieldValue: {serverTimestamp: () => "now"}, Timestamp: {}};
  }
  return origLoad.call(this, request, ...rest);
};
const {createDuelQueueOnCreate, handleDuelLobbyQueueWrite} = require("./index");
const {QUEUE_TTL_MS, LIVE_RACE_AGREEMENT_VERSION} = require("./duelCore");
Module._load = origLoad;

function fakeDb(seed) {
  const store = {duelQueue: {}, users: {}, games: {}, matches: {}, duelLobby: {}, ...seed};
  const snapOf = (id, data) => ({id, exists: !!data, data: () => data, get: (k) => (data || {})[k]});
  let nextId = 0;
  const ref = (col, id) => ({
    id,
    get: async () => snapOf(id, store[col][id]),
    set: async (data) => {
      store[col][id] = {...store[col][id], ...data};
    },
  });
  const query = (col, filters = [], order = null, max = Infinity) => ({
    where: (f, op, v) => query(col, [...filters, [f, op, v]], order, max),
    orderBy: (f) => query(col, filters, f, max),
    limit: (n) => query(col, filters, order, n),
    get: async () => {
      let rows = Object.entries(store[col]).filter(([, d]) => filters.every(([f, op, v]) =>
        op === "==" ? d[f] === v : d[f] >= v));
      if (order) rows = rows.sort((a, b) => a[1][order] - b[1][order]);
      return {docs: rows.slice(0, max).map(([id, d]) => snapOf(id, d))};
    },
    doc: (id) => ({...ref(col, id || `m${nextId += 1}`), col}),
  });
  return {
    store,
    collection: (name) => query(name),
    runTransaction: (fn) => fn({
      get: (r) => r.get(),
      create: (r, data) => {
        store[r.col][r.id] = data;
      },
      update: (r, patch) => {
        store[r.col][r.id] = {...store[r.col][r.id], ...patch};
      },
    }),
  };
}

const agreed = {liveRaceAgreement: {version: LIVE_RACE_AGREEMENT_VERSION}, role: "learner", grade: 7};
const quiz = (extra) => ({
  grade: 7, type: "timed_quiz", active: true,
  questions: [{question: "1 + 1", options: ["2", "3"], answer: "2"}], ...extra,
});
const waiting = (ageMs, extra) => ({grade: 7, createdAtMs: Date.now() - ageMs, ...extra});
const join = (uid) => createDuelQueueOnCreate()({
  params: {uid}, data: {data: () => ({grade: 7, createdAtMs: Date.now()})},
});
/** Entries whose learners closed the tab long ago. */
const leftovers = (n) => Object.fromEntries(
    Array.from({length: n}, (_, i) => [`gone${i}`, waiting(QUEUE_TTL_MS + 60000 + i)]));

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

(async () => {
  await test("old entries left in the queue do not stop two learners being paired", async () => {
    db = fakeDb({
      duelQueue: {...leftovers(25), a: waiting(5000), b: waiting(0)},
      users: {a: agreed, b: agreed}, games: {g: quiz()},
    });
    await join("b");
    assert.deepEqual(Object.values(db.store.matches).map((m) => m.players), [["b", "a"]]);
    assert.equal(db.store.duelQueue.a.matchId, db.store.duelQueue.b.matchId);
  });

  await test("the lobby still shows who is waiting behind old entries", async () => {
    db = fakeDb({duelQueue: {...leftovers(25), a: waiting(5000)}});
    await handleDuelLobbyQueueWrite({data: {after: {data: () => ({grade: 7})}}});
    assert.deepEqual(db.store.duelLobby["7"].waitingSince, [db.store.duelQueue.a.createdAtMs]);
  });

  await test("a learner somebody already paired, or who left, is not paired again", async () => {
    db = fakeDb({
      duelQueue: {b: waiting(1000, {matchId: "m0"}), c: waiting(500)},
      users: {b: agreed, c: agreed, d: agreed}, games: {g: quiz()},
    });
    await join("b");
    await join("d"); // no queue doc any more
    assert.deepEqual(db.store.matches, {});
    assert.equal(db.store.duelQueue.b.matchId, "m0");
    assert.equal(db.store.duelQueue.c.matchId, undefined);
  });

  await test("a game an admin switched off, or one with no questions, is passed over", async () => {
    const queue = () => ({a: waiting(5000), b: waiting(0)});
    const users = {a: agreed, b: agreed};
    db = fakeDb({duelQueue: queue(), users,
      games: {off: quiz({active: false}), empty: quiz({questions: []}), on: quiz({active: undefined})}});
    await join("b");
    assert.deepEqual(Object.values(db.store.matches).map((m) => m.gameId), ["on"]);

    db = fakeDb({duelQueue: queue(), users, games: {off: quiz({active: false})}});
    await join("b");
    assert.deepEqual(db.store.matches, {});
  });

  console.log(`duelQueue: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
