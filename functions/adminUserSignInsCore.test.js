/**
 * functions/adminUserSignInsCore.test.js
 *
 * The admin Users page's "Last signed in" column reads Firebase Auth metadata
 * through adminGetUserSignIns. These pin the pure half: which uids may be
 * asked about, how Auth's time strings become millis, and the reply shape.
 * A source scan also pins the gate (admin role check) — the onCall handler
 * itself needs firebase-functions, which a plain-node script cannot load.
 *
 * Plain-node test (throws on failure). Run: npm run test:admin-user-sign-ins
 */

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {resolve} = require("node:path");
const {
  MAX_UIDS, metadataMillis, normalizeUids, signInFromRecord, buildSignInReply,
} = require("./adminUserSignInsCore");

// Auth's own format (UTC string) and an ISO string both read.
assert.equal(metadataMillis("Fri, 11 Dec 2026 08:00:00 GMT"), Date.UTC(2026, 11, 11, 8));
assert.equal(metadataMillis("2026-12-11T08:00:00.000Z"), Date.UTC(2026, 11, 11, 8));
assert.equal(metadataMillis(null), null);
assert.equal(metadataMillis(undefined), null);
assert.equal(metadataMillis(""), null);
assert.equal(metadataMillis("not a date"), null);

// uids: list only, strings only, trimmed, de-duplicated, sane length.
assert.equal(normalizeUids("abc"), null);
assert.equal(normalizeUids(undefined), null);
assert.deepEqual(normalizeUids([" a ", "a", "b", 5, null, "", "x".repeat(129)]), ["a", "b"]);
assert.equal(MAX_UIDS, 100);
assert.equal(normalizeUids(Array.from({length: 150}, (_, i) => `u${i}`)).length, 150,
  "normalizeUids does not silently drop the tail; the callable refuses >MAX_UIDS instead");

// A record that never signed in (created by an admin) has no times.
assert.deepEqual(signInFromRecord({uid: "x", metadata: {lastSignInTime: null, lastRefreshTime: null}}),
  {lastSignInAt: null, lastActiveAt: null});
assert.deepEqual(signInFromRecord({uid: "x"}), {lastSignInAt: null, lastActiveAt: null});
assert.deepEqual(signInFromRecord({
  uid: "x",
  metadata: {lastSignInTime: "Mon, 07 Dec 2026 10:00:00 GMT", lastRefreshTime: "Sun, 13 Dec 2026 18:30:00 GMT"},
}), {lastSignInAt: Date.UTC(2026, 11, 7, 10), lastActiveAt: Date.UTC(2026, 11, 13, 18, 30)});

// Reply: one entry per found account, missing ones named.
assert.deepEqual(buildSignInReply({
  users: [{uid: "a", metadata: {lastSignInTime: "Mon, 07 Dec 2026 10:00:00 GMT"}}],
  notFound: [{uid: "gone"}, {email: "ignored@example.com"}],
}), {signIns: {a: {lastSignInAt: Date.UTC(2026, 11, 7, 10), lastActiveAt: null}}, missing: ["gone"]});
assert.deepEqual(buildSignInReply(undefined), {signIns: {}, missing: []});

// Wiring: admins only, a cap on the batch, and nothing written.
const src = readFileSync(resolve(__dirname, "adminUserSignIns.js"), "utf8");
assert.match(src, /assertVerifiedAuth\(request\)/);
assert.match(src, /isAdminRole\(role\)[\s\S]*permission-denied/);
assert.match(src, /uids\.length > MAX_UIDS/);
assert.doesNotMatch(src, /\.(set|update|delete|add)\(|getFirestore/, "the callable must only read");

console.log("adminUserSignInsCore: all checks passed");
