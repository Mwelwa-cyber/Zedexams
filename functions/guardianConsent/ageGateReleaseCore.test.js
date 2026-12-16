"use strict";

/**
 * npm run test:age-gate-release
 *
 * A device's age-screen cooldown may be released only by an account made in
 * the last hour (shared school-lab computers).
 */

const assert = require("node:assert");
const {mayReleaseAgeGate, RELEASE_WINDOW_MS} = require("./ageGateReleaseCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

const now = Date.parse("2026-12-16T10:00:00Z");
ok("an account made a minute ago may release",
    mayReleaseAgeGate({creationTimeMs: now - 60 * 1000, nowMs: now}) === true);
ok("an account made exactly at the window edge may release",
    mayReleaseAgeGate({creationTimeMs: now - RELEASE_WINDOW_MS, nowMs: now}) === true);
ok("an old account may not release",
    mayReleaseAgeGate({creationTimeMs: now - RELEASE_WINDOW_MS - 1, nowMs: now}) === false);
ok("a missing creation time may not release",
    mayReleaseAgeGate({creationTimeMs: undefined, nowMs: now}) === false);
ok("a creation time far in the future may not release",
    mayReleaseAgeGate({creationTimeMs: now + 60 * 60 * 1000, nowMs: now}) === false);

console.log(`ageGateReleaseCore: ${passed} passed`);
