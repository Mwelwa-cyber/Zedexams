"use strict";

/**
 * npm run test:practice-day
 *
 * Pure decision tests for practiceDayCore.js: a finished quiz, note or game
 * must stamp users/{uid}.lastAttemptDate so the learner reminder jobs find
 * the learner again.
 */

const assert = require("node:assert");
const {recordedNewLearningDay, practiceDayPatch} = require("./practiceDayCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

// ── recordedNewLearningDay ──────────────────────────────────────────────
ok("first ever learning day counts",
    recordedNewLearningDay(null, {lastActivityDate: "2026-12-16"}) === true);
ok("a new day after an old one counts",
    recordedNewLearningDay({lastActivityDate: "2026-12-15"}, {lastActivityDate: "2026-12-16"}) === true);
ok("same day again (more XP today) does not count",
    recordedNewLearningDay({lastActivityDate: "2026-12-16"}, {lastActivityDate: "2026-12-16"}) === false);
ok("deleted stats doc does not count", recordedNewLearningDay({lastActivityDate: "2026-12-16"}, null) === false);
ok("missing day does not count", recordedNewLearningDay(null, {xp: 10}) === false);
ok("malformed day does not count",
    recordedNewLearningDay(null, {lastActivityDate: "16/12/2026"}) === false);
ok("non-string day does not count", recordedNewLearningDay(null, {lastActivityDate: 20261216}) === false);

// ── practiceDayPatch ───────────────────────────────────────────────────
const today = "2026-12-16";
const p1 = practiceDayPatch({lastAttemptDate: ""}, today);
ok("sign-up value '' is replaced with today",
    p1 && p1.lastAttemptDate === today && p1.dailyAttempts === 0);
const p2 = practiceDayPatch({}, today);
ok("missing field is written", p2 && p2.lastAttemptDate === today);
const p3 = practiceDayPatch({lastAttemptDate: "2026-12-09", dailyAttempts: 3}, today);
ok("an older day moves to today and the day's count resets",
    p3 && p3.lastAttemptDate === today && p3.dailyAttempts === 0);
ok("already today: no write", practiceDayPatch({lastAttemptDate: today, dailyAttempts: 2}, today) === null);
ok("a later day is never moved back", practiceDayPatch({lastAttemptDate: "2026-12-17"}, today) === null);
ok("no user doc: no write", practiceDayPatch(null, today) === null);
ok("bad server day: no write", practiceDayPatch({lastAttemptDate: ""}, "") === null);

console.log(`practiceDayCore: ${passed} passed`);
