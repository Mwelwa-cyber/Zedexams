// Plain-node tests for the live-challenge lobby core (counts, never a roster).
// Run: node functions/duel/duelLobbyCore.test.js

"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {QUEUE_TTL_MS} = require("./duelCore");
const {
  ONLINE_WINDOW_MS,
  ONLINE_REFRESH_MS,
  MAX_WAITING_LISTED,
  lobbyGradeKey,
  waitingSinceFrom,
  countOnlineByGrade,
  onlineWrites,
  sameWaiting,
} = require("./duelLobbyCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const NOW = 2_000_000_000;

test("grade keys are whole grades 1-12 only", () => {
  assert.strictEqual(lobbyGradeKey(7), "7");
  assert.strictEqual(lobbyGradeKey("7"), "7");
  assert.strictEqual(lobbyGradeKey(0), null);
  assert.strictEqual(lobbyGradeKey(13), null);
  assert.strictEqual(lobbyGradeKey(7.5), null);
  assert.strictEqual(lobbyGradeKey("Form 3"), null);
  assert.strictEqual(lobbyGradeKey(undefined), null);
});

test("waiting times drop matched and stale entries, oldest first", () => {
  const out = waitingSinceFrom([
    {createdAtMs: NOW - 30_000},
    {createdAtMs: NOW - 5_000},
    {createdAtMs: NOW - 10_000, matchId: "m1"},
    {createdAtMs: NOW - QUEUE_TTL_MS - 1},
    {createdAtMs: "junk"},
    null,
  ], NOW);
  assert.deepStrictEqual(out, [NOW - 30_000, NOW - 5_000]);
});

test("waiting times carry no identity, and are capped", () => {
  const entries = Array.from({length: 25}, (_, i) => ({uid: `u${i}`, createdAtMs: NOW - i * 1000}));
  const out = waitingSinceFrom(entries, NOW);
  assert.strictEqual(out.length, MAX_WAITING_LISTED);
  assert.ok(out.every((v) => typeof v === "number"));
});

test("a far-future queue time is not advertised", () => {
  assert.deepStrictEqual(waitingSinceFrom([{createdAtMs: NOW + 60_000}], NOW), []);
});

test("online counts learners per grade inside the window", () => {
  const presence = [
    {uid: "a", lastActiveMs: NOW - 1000},
    {uid: "b", lastActiveMs: NOW - ONLINE_WINDOW_MS + 1},
    {uid: "c", lastActiveMs: NOW - ONLINE_WINDOW_MS - 1}, // left
    {uid: "t", lastActiveMs: NOW - 1000}, // teacher
    {uid: "g6", lastActiveMs: NOW - 1000},
    {uid: "ghost", lastActiveMs: NOW - 1000}, // no profile
    {uid: "nograde", lastActiveMs: NOW - 1000},
  ];
  const profiles = {
    a: {role: "learner", grade: 7},
    b: {role: "student", grade: "7"},
    c: {role: "learner", grade: 7},
    t: {role: "teacher", grade: 7},
    g6: {role: "learner", grade: 6},
    ghost: null,
    nograde: {role: "learner"},
  };
  assert.deepStrictEqual(countOnlineByGrade(presence, profiles, NOW), {7: 2, 6: 1});
});

test("only changed grades are written, including a drop to zero", () => {
  const fresh = NOW - 1000;
  assert.deepStrictEqual(
    onlineWrites({7: {online: 3, updatedAtMs: fresh}, 6: {online: 1, updatedAtMs: fresh}}, {7: 3, 8: 2}, NOW),
    {6: 0, 8: 2},
  );
  assert.deepStrictEqual(onlineWrites({7: {online: 3, updatedAtMs: fresh}}, {7: 3}, NOW), {});
  assert.deepStrictEqual(onlineWrites({}, {}, NOW), {});
});

test("a grade nobody has been online in gets no doc at all", () => {
  assert.deepStrictEqual(onlineWrites({}, {9: 0}, NOW), {});
});

test("an unchanged count is rewritten once it is old, so readers can trust it", () => {
  const old = NOW - ONLINE_REFRESH_MS;
  assert.deepStrictEqual(onlineWrites({7: {online: 0, updatedAtMs: old}}, {}, NOW), {7: 0});
  assert.deepStrictEqual(onlineWrites({7: {online: 2}}, {7: 2}, NOW), {7: 2});
});

test("sameWaiting compares lists by value", () => {
  assert.ok(sameWaiting([1, 2], [1, 2]));
  assert.ok(sameWaiting(undefined, []));
  assert.ok(!sameWaiting([1], [1, 2]));
  assert.ok(!sameWaiting([1, 3], [1, 2]));
});

test("online window mirrors the admin presence window", () => {
  const file = path.join(__dirname, "../../src/shared/utils/presenceCore.js");
  if (!fs.existsSync(file)) {
    // presenceCore.js arrives with the admin "Online now" change; until it
    // does there is nothing to mirror.
    console.log("  skip  presenceCore.js not present yet");
    return;
  }
  const m = fs.readFileSync(file, "utf8").match(/export const ONLINE_WINDOW_MS\s*=\s*([\d\s*]+)\n/);
  assert.ok(m, "ONLINE_WINDOW_MS not found in presenceCore.js");
  const value = m[1].split("*").map((n) => Number(n.trim())).reduce((a, b) => a * b, 1);
  assert.strictEqual(value, ONLINE_WINDOW_MS);
});

console.log(`duelLobbyCore: ${passed} tests passed`);
