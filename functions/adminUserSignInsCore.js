/**
 * Pure helpers for adminGetUserSignIns — no firebase-functions or
 * firebase-admin import, so the plain-node suite (run from the repo root,
 * where neither resolves) can load and test them.
 *
 * The admin Users page wants "when did this person last sign in" for every
 * row. Firebase Auth already keeps it on every account (UserRecord.metadata),
 * for everyone who ever signed in, so nothing new is written anywhere: the
 * callable only reads it, a page at a time.
 *
 *   lastSignInAt  metadata.lastSignInTime  — the last time the person typed a
 *                 password / picked Google. Someone who stays signed in on
 *                 their phone keeps an old date here.
 *   lastActiveAt  metadata.lastRefreshTime — the last time their app renewed
 *                 its sign-in token, which happens about hourly while the app
 *                 is open. This is the honest "last used" for people who
 *                 never sign out.
 */

"use strict";

// Firebase Auth's getUsers() takes at most 100 identifiers per call.
const MAX_UIDS = 100;

/** ms for an Auth metadata time string ('Fri, 12 Dec 2026 08:00:00 GMT'); null when absent or unreadable. */
function metadataMillis(value) {
  if (value == null || value === "") return null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * The uids the caller may ask about: strings of a sane length, de-duplicated,
 * at most MAX_UIDS. Returns null when the input is not an array at all.
 */
function normalizeUids(input) {
  if (!Array.isArray(input)) return null;
  const out = [];
  const seen = new Set();
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const uid = raw.trim();
    if (!uid || uid.length > 128 || seen.has(uid)) continue;
    seen.add(uid);
    out.push(uid);
  }
  return out;
}

/** The two times for one UserRecord-shaped object. */
function signInFromRecord(record) {
  const meta = record && record.metadata ? record.metadata : {};
  return {
    lastSignInAt: metadataMillis(meta.lastSignInTime),
    lastActiveAt: metadataMillis(meta.lastRefreshTime),
  };
}

/**
 * The callable's reply from a getUsers() result. `missing` lists the uids
 * Auth has no account for (a Firestore profile left after the Auth account
 * was removed), so the page can say so instead of guessing.
 */
function buildSignInReply(result) {
  const signIns = {};
  for (const record of (result && result.users) || []) {
    if (record && record.uid) signIns[record.uid] = signInFromRecord(record);
  }
  const missing = [];
  for (const id of (result && result.notFound) || []) {
    if (id && typeof id.uid === "string") missing.push(id.uid);
  }
  return {signIns, missing};
}

module.exports = {MAX_UIDS, metadataMillis, normalizeUids, signInFromRecord, buildSignInReply};
