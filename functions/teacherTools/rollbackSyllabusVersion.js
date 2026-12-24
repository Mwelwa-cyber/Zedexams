/**
 * rollbackSyllabusVersion — admin-only HTTPS callable.
 *
 * Phase D one-click rollback. Reverses the most recent
 * activateSyllabusVersion by flipping the active-version pointer back
 * to whatever was previously active. No data movement — `topics/*` for
 * the previous version was left in place by the activate flow, so the
 * pointer flip is sufficient.
 *
 * Behaviour:
 *  1. Reads cbcKnowledgeBase/_meta. Refuses if there's no
 *     previousVersion (nothing to roll back to).
 *  2. Optional `expectedCurrentVersion` race guard: refuses if a second
 *     admin has activated something else in the meantime.
 *  3. Atomically writes:
 *       _meta = {
 *         version: previousVersion,            // swap
 *         previousVersion: current,            // so we can ping-pong
 *         usePrivateCurriculum: previousUsePrivateCurriculum, // swapped too
 *         cacheBust: increment(1),             // propagate to warm
 *         rolledBackBy, rolledBackAt, updatedAt
 *       }
 *  4. Locally invalidates the in-process caches and reads back the new
 *     cacheBust for the client.
 *
 * Returns { ok, version, previousVersion, cacheBust }.
 *
 * The books setting is swapped with the version, so going back and then forward
 * again leaves each syllabus as it was (syllabusSwitch.js). A pointer that never
 * recorded one predates it, when the RAG path was on: that reads as true.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("../authGuard");
const {assertAdminSecondFactor} = require("../security/requireAdminMfa");

const {
  getUserRole,
} = require("../aiService");
const {
  invalidateKbCache,
  getActiveKbState,
} = require("./cbcKnowledge");
const {carryOverrides, booksAfterRollback} = require("./syllabusSwitch");

exports.rollbackSyllabusVersion = onCall(
  {maxInstances: 2, region: "us-central1", timeoutSeconds: 60, memory: "256MiB"},
  async (request) => {
    const uid = await assertVerifiedAuth(request, "Please sign in.");
    const role = await getUserRole(uid);
    if (role !== "admin" && role !== "superAdmin") {
      throw new HttpsError("permission-denied", "Admin only.");
    }
    // Rolling back the platform-wide curriculum is privileged — require MFA.
    await assertAdminSecondFactor(request, {actorRole: role});

    const expectedCurrent =
      request.data && typeof request.data.expectedCurrentVersion === "string" ?
        request.data.expectedCurrentVersion : null;

    const activeBefore = await getActiveKbState();
    if (expectedCurrent !== null && activeBefore.version !== expectedCurrent) {
      throw new HttpsError(
        "failed-precondition",
        `Active version is now "${activeBefore.version}", not the ` +
        `"${expectedCurrent}" the rollback request was based on. ` +
        "Reload the page and try again.",
      );
    }

    const db = getFirestore();
    const metaRef = db.doc("cbcKnowledgeBase/_meta");
    const metaSnap = await metaRef.get();
    if (!metaSnap.exists) {
      throw new HttpsError(
        "failed-precondition",
        "No active-version pointer exists yet — nothing to roll back to.",
      );
    }
    const metaData = metaSnap.data() || {};
    const previousVersion =
      typeof metaData.previousVersion === "string" && metaData.previousVersion ?
        metaData.previousVersion : null;
    if (!previousVersion) {
      throw new HttpsError(
        "failed-precondition",
        "No previousVersion recorded — nothing to roll back to.",
      );
    }
    if (previousVersion === activeBefore.version) {
      // Defensive: shouldn't happen, but if it does, refuse rather than
      // create a corrupt pointer.
      throw new HttpsError(
        "failed-precondition",
        "previousVersion equals current version — pointer is corrupt. " +
        "Set _meta manually in the Firestore Console.",
      );
    }

    await carryOverrides(db, activeBefore.version, previousVersion);
    const now = FieldValue.serverTimestamp();
    await metaRef.set({
      version: previousVersion,
      previousVersion: activeBefore.version,
      ...booksAfterRollback(metaData),
      cacheBust: FieldValue.increment(1),
      rolledBackBy: uid,
      rolledBackAt: now,
      updatedAt: now,
    }, {merge: true});

    try {
      invalidateKbCache();
    } catch {
      // Best effort.
    }

    let cacheBust = null;
    try {
      const after = await metaRef.get();
      cacheBust = after.exists ? (Number(after.data()?.cacheBust) || 0) : 0;
    } catch {
      // Best effort.
    }

    return {
      ok: true,
      version: previousVersion,
      previousVersion: activeBefore.version,
      cacheBust,
    };
  },
);
