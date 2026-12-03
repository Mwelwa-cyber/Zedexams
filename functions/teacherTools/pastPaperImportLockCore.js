"use strict";

/**
 * One past-paper import per paper at a time — the decisions, pure.
 *
 * A full import (`importPastPaperQuestions`) is the most expensive AI call in
 * the product: many sequential Claude vision passes over the whole paper,
 * running 2–9 minutes. Two things started a second, fully paid run while the
 * first was still going, and both wrote the same quiz at once:
 *
 *   • a double-click — the Studio's button checked its `importing` flag only
 *     after an `await`, so two quick clicks both got through;
 *   • a refresh or a second tab during a long import — the page forgot the
 *     run, the button came back, and the admin pressed it again.
 *
 * So a full import claims a short lease on its paper first, and a second one
 * for the same paper is refused until the first finishes, fails, or the lease
 * expires. This is a mutual-exclusion lock on the TARGET, not request
 * de-duplication: it needs no request id from the client, so every client —
 * including the Android build, which bundles its own copy of the web app —
 * keeps working unchanged. An import that runs AFTER the first finished is
 * not a duplicate (it is a deliberate re-import and overwrites cleanly), and
 * the lease never stands in its way.
 *
 * The cover-only read is deliberately outside the lease: one small call that
 * writes only `printedSpec`, never the questions.
 */

/**
 * How long a lease holds if nothing releases it — the function's own 540 s
 * timeout plus a minute of slack. A run cannot outlive its function, so a
 * crashed or killed import (OOM, timeout) frees its paper by itself; nothing
 * can stay locked longer than this. `pastPaperImportLock.test.js` reads the
 * timeout out of pastPaperImport.js and fails if this stops covering it.
 */
const IMPORT_LEASE_MS = 10 * 60 * 1000;

/** The Firestore collection that holds the leases (server-only both ways). */
const IMPORT_LOCK_COLLECTION = "pastPaperImportLocks";

/** Error code the callable returns when a paper already has a running import. */
const IMPORT_ALREADY_RUNNING = "IMPORT_ALREADY_RUNNING";

/** A real millisecond time, or null. `Number(null)` is 0 — 1970 — so a
 *  missing field must not be coerced. */
function msOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Should a new import claim the paper?
 *
 * @param {{existing: Object|null, now: number}} args
 * @returns {{action: 'claim'} | {action: 'refuse', startedAtMs: number|null}}
 */
function decideImportLease({existing, now}) {
  const expiresAtMs = msOrNull(existing && existing.expiresAtMs);
  if (expiresAtMs !== null && expiresAtMs > now) {
    return {action: "refuse", startedAtMs: msOrNull(existing.startedAtMs)};
  }
  // No lease, an expired one, or an unreadable one: a malformed record must
  // never be able to lock a paper for good.
  return {action: "claim"};
}

/**
 * The lease document a claim writes. It names no user: nothing needs to know
 * WHO is importing, and a lease without a uid holds no personal data, so
 * account deletion has nothing to purge here.
 */
function buildLease({leaseId, now}) {
  return {
    leaseId,
    startedAtMs: now,
    expiresAtMs: now + IMPORT_LEASE_MS,
  };
}

/**
 * May this run delete the lease? Only the run that holds it. A run whose own
 * lease expired and was taken over must not free the paper out from under
 * the import now holding it.
 */
function mayRelease({existing, leaseId}) {
  return Boolean(existing && leaseId && existing.leaseId === leaseId);
}

/** What the admin reads when an import is refused. */
function alreadyRunningMessage({startedAtMs, now}) {
  const started = msOrNull(startedAtMs);
  if (started === null) {
    return "An import is already running for this paper. Wait for it to " +
      "finish, then refresh the page to see the questions.";
  }
  const minutes = Math.max(0, Math.floor((now - started) / 60000));
  const when = minutes < 1 ? "less than a minute ago" :
    minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  return `An import is already running for this paper (started ${when}). ` +
    "Wait for it to finish, then refresh the page to see the questions.";
}

module.exports = {
  IMPORT_LEASE_MS,
  IMPORT_LOCK_COLLECTION,
  IMPORT_ALREADY_RUNNING,
  decideImportLease,
  buildLease,
  mayRelease,
  alreadyRunningMessage,
};
