"use strict";

/**
 * Claim and release the one-import-per-paper lease (rules in
 * pastPaperImportLockCore.js). The database is a parameter so the test can
 * hand in a fake; production omits it and gets the admin SDK's.
 *
 * Neither function throws an HttpsError: this module stays loadable without
 * firebase-functions, and the callable turns a refusal into the error the
 * Studio shows.
 */

const {randomUUID} = require("node:crypto");
const {
  IMPORT_LOCK_COLLECTION,
  decideImportLease,
  buildLease,
  mayRelease,
} = require("./pastPaperImportLockCore");

function defaultDb() {
  return require("firebase-admin/firestore").getFirestore();
}

/**
 * Claim the paper for one import, atomically.
 *
 * @returns {Promise<{ok: true, leaseId: string} | {ok: false, startedAtMs: number|null}>}
 */
async function claimImportLease({paperId, db = defaultDb(), now = Date.now, newId = randomUUID}) {
  const ref = db.collection(IMPORT_LOCK_COLLECTION).doc(paperId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const at = now();
    const decision = decideImportLease({existing: snap.exists ? snap.data() : null, now: at});
    if (decision.action === "refuse") return {ok: false, startedAtMs: decision.startedAtMs};
    const leaseId = newId();
    tx.set(ref, buildLease({leaseId, now: at}));
    return {ok: true, leaseId};
  });
}

/**
 * Free the paper. Best-effort: a failure here only means the lease runs to its
 * expiry, which is the same state a crashed import leaves, so it is logged and
 * never allowed to replace the import's own result or error.
 */
async function releaseImportLease({paperId, leaseId, db = defaultDb()}) {
  try {
    const ref = db.collection(IMPORT_LOCK_COLLECTION).doc(paperId);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (mayRelease({existing: snap.exists ? snap.data() : null, leaseId})) tx.delete(ref);
    });
  } catch (err) {
    console.warn("[pastPaperImport] could not release the import lease; it will expire on its own",
        (err && err.message) || err);
  }
}

module.exports = {claimImportLease, releaseImportLease};
