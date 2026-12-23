"use strict";

/**
 * activateLearnerTrial — the callable behind "Start my free trial" on the
 * learner trial card and the unlock sheet. All deciding happens in
 * learnerTrialCore.js; this file wires it to a transaction on the caller's
 * own users/{uid} document.
 *
 * Never trusts the client for anything but "which uid is calling": the
 * eligibility, start and end are all derived here from the stored document
 * and this function's own clock.
 *
 * Under-18 accounts: the trial starts on the learner's own tap, with no
 * separate grown-up step, but only on an account a grown-up has already
 * approved — the same "purchase" capability a payment needs once approval is
 * in place (consentGuard.js). An account still waiting for approval is told
 * so and the trial stays unused.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, Timestamp, getFirestore} = require("firebase-admin/firestore");

const {resolveLearnerTrialActivation} = require("./learnerTrialCore");

const INELIGIBLE_MESSAGES = {
  "no-profile": "We couldn't find your account. Please refresh and try again.",
  "not-a-learner": "The free trial is for learner accounts.",
  "grade-not-open": "ZedExams is not open for your grade yet.",
  "trial-already-used": "You've already used your free trial on this account.",
  "previously-paid": "The free trial is for learners who haven't had a ZedExams plan before.",
};

// The HANDLER only; the onCall builder and its options stay in
// functions/index.js (Phase 5 manifest guard: test:functions-manifest).
exports.activateLearnerTrialHandler = async (request) => {
  const {assertVerifiedAuth} = require("../authGuard");
  const uid = await assertVerifiedAuth(request, "Please sign in first.");

  const {assertLearnerCapability} = require("../consentGuard");
  await assertLearnerCapability(uid, "purchase");

  const db = getFirestore();
  const userRef = db.collection("users").doc(uid);

  const decision = await db.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    const result = resolveLearnerTrialActivation(snap.exists ? snap.data() : null, new Date());
    if (result.outcome !== "granted") return result;
    tx.update(userRef, {
      learnerTrialStartedAt: FieldValue.serverTimestamp(),
      learnerTrialEndsAt: Timestamp.fromMillis(result.learnerTrialEndsAtMs),
    });
    return result;
  });

  if (decision.outcome === "ineligible") {
    throw new HttpsError(
        "failed-precondition",
        INELIGIBLE_MESSAGES[decision.reason] || "You can't start a free trial right now.",
        {reason: decision.reason},
    );
  }

  try {
    const {writeAuditLog} = require("../auditLog");
    await writeAuditLog({
      actorUid: uid,
      action: decision.outcome === "already-active" ?
        "learner_trial_reactivation_noop" : "learner_trial_activated",
      targetType: "user",
      targetId: uid,
      after: {learnerTrialEndsAtMs: decision.learnerTrialEndsAtMs},
    });
  } catch (err) {
    console.warn("[activateLearnerTrial] audit log failed", err);
  }

  return {
    ok: true,
    alreadyActive: decision.outcome === "already-active",
    learnerTrialEndsAtMs: decision.learnerTrialEndsAtMs,
  };
};
