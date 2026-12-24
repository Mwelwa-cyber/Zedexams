/**
 * A Spelling Bee invitation leaves the games hub once it is answered.
 *
 * Drives the real callable body against an in-memory Firestore: playing the
 * challenge or saying "Not now" marks the caller's own invite notification
 * read; only opening it does not, and nobody else's is touched.
 *
 * Run: npm run test:spelling-bee-invite
 */

"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

const store = new Map();
let failFeed = false;
const snapOf = (path) => {
  const data = store.get(path);
  return {
    id: path.split("/").pop(), ref: docRef(path), exists: data !== undefined,
    data: () => data, get: (field) => data?.[field],
  };
};
function docRef(path) {
  return {
    path,
    get: async () => snapOf(path),
    update: async (patch) => { store.set(path, {...store.get(path), ...patch}); },
    collection: (name) => colRef(`${path}/${name}`),
  };
}
function colRef(path) {
  return {
    doc: (id) => docRef(`${path}/${id}`),
    where: (field, op, value) => ({
      get: async () => {
        if (failFeed) throw new Error("unavailable");
        assert.equal(op, "==");
        const depth = path.split("/").length + 1;
        return {docs: [...store.keys()]
            .filter((k) => k.startsWith(`${path}/`) && k.split("/").length === depth && store.get(k)[field] === value)
            .map(snapOf)};
      },
    }),
  };
}
const db = {
  collection: colRef,
  runTransaction: async (fn) => {
    const writes = [];
    const out = await fn({get: (ref) => ref.get(), update: (ref, patch) => writes.push([ref, patch])});
    for (const [ref, patch] of writes) await ref.update(patch);
    return out;
  },
};
const firestore = () => db;
firestore.FieldValue = {serverTimestamp: () => "TS"};
firestore.Timestamp = {now: () => "NOW"};
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    Object.assign(this, {code, details});
  }
}
const stubs = {
  ...modularAdminModules({firestore}),
  "firebase-functions/v2/https": {HttpsError},
  "../gamesLeaderboard/rollup": {handleScoreCreated: async () => {}},
  "../notifications/createNotification": {createNotification: async () => {}},
};
const load = Module._load;
Module._load = function(request, ...rest) {
  return Object.prototype.hasOwnProperty.call(stubs, request) ? stubs[request] : load.call(this, request, ...rest);
};
const {handleSpellingBee} = require("./index");
const core = require("./spellingBeeCore");

const FEED = "notifications/you/feed";
const invite = (id) => ({type: "spelling_bee_invite", dedupeKey: `spelling_bee_invite-${id}`, read: false, readAt: null});
function seed() {
  store.clear();
  failFeed = false;
  for (const uid of ["me", "you"]) store.set(`users/${uid}`, {role: "learner", grade: 7});
  store.set("beeChallenges/c1", {
    players: ["me", "you"], fromUid: "me", toUid: "you", names: {me: "Swift Kudu", you: "Brave Zebra"},
    grade: 7, words: core.drawWords(require("./beeWords").BEE_WORDS, "c1", core.BEE_WORD_COUNT),
    state: "open", rounds: {}, winner: null, draw: false,
    createdAtMs: Date.now() - 1000, expiresAtMs: Date.now() + core.BEE_TTL_MS,
  });
  store.set(`${FEED}/n1`, invite("c1"));
  store.set(`${FEED}/n2`, invite("c2"));
  store.set("notifications/me/feed/n3", invite("c1"));
}
const call = (uid, action, extra) => handleSpellingBee({auth: {uid}, data: {action, id: "c1", ...extra}});
const read = (path) => store.get(path).read;
const play = {answers: Array(core.BEE_WORD_COUNT).fill("")};

(async () => {
  seed();
  await call("you", "get");
  assert.equal(read(`${FEED}/n1`), false, "opening an invitation is not answering it");
  await call("you", "submit", play);
  assert.deepEqual([read(`${FEED}/n1`), store.get(`${FEED}/n1`).readAt], [true, "TS"]);
  assert.equal(read(`${FEED}/n2`), false, "another invitation is untouched");
  assert.equal(read("notifications/me/feed/n3"), false, "another learner's feed is untouched");

  // A second hand-in, after the first one's reply was lost.
  store.set(`${FEED}/n1`, invite("c1"));
  await call("you", "submit", play);
  assert.equal(read(`${FEED}/n1`), true, "already played counts as answered");

  seed();
  const declined = await call("you", "decline");
  assert.equal(store.get("beeChallenges/c1").closedReason, "declined");
  assert.ok(declined.challenge);
  assert.equal(read(`${FEED}/n1`), true, "Not now answers it too");

  // The sender cannot decline, so nothing is answered.
  seed();
  await call("me", "decline");
  assert.equal(read("notifications/me/feed/n3"), false);

  // A round is never lost because a notification could not be updated.
  seed();
  failFeed = true;
  const warn = console.warn;
  console.warn = () => {};
  const res = await call("you", "submit", play);
  console.warn = warn;
  assert.ok(res.challenge);
  assert.ok(store.get("beeChallenges/c1").rounds.you);

  console.log("spellingBeeInvite: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
