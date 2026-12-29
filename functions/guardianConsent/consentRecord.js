"use strict";

/**
 * consentRecord — the shape a guardian consent decision writes, in one
 * place.
 *
 * FOUR routes now reach the same decision and they must not each carry
 * their own idea of what "approved" looks like on a user document:
 *
 *   1. the emailed approval link  (guardianConsent/index.js applyDecision)
 *   2. linking by family code     (familyPortal.js, once the child accepts)
 *   3. (the parent app's setGuardianConsent, retired 2026-10)
 *   4. a confirmed payment        (paymentConsent.js — a parent approving the
 *                                  mobile-money prompt for their child's plan)
 *
 * `/child-safety` — the published standards page named in the Play
 * Console declaration — promises that a guardian approves the account and
 * can later view, change and withdraw that approval. A second route that
 * created a link WITHOUT the consent record would mean a child whose
 * account is guarded, whose parent sees everything, and whose consent
 * evidence is absent from the only field a regulator would be shown. That
 * is the gap this module closes.
 *
 * Pure: no firebase-admin, no clock. Callers pass `now` (a server
 * timestamp sentinel in production, a number in tests) and the deletion
 * date, so the same functions test under plain node.
 */

/**
 * `suspendedBy` on a suspension this module wrote. It is what tells our
 * `status: "suspended"` apart from one an administrator set.
 */
const GUARDIAN_SUSPENDER = "guardian_consent";

/** The status fields a guardian's decline writes, unless one already stands. */
const HELD_STATUSES = ["suspended", "deleted"];

/** How long a withdrawn-consent account survives before deletion. */
const WITHDRAWN_DELETION_DAYS = 30;

/**
 * Approved. `evidence` is what we would show a regulator or Google on
 * appeal to demonstrate a real guardian really approved — so it records
 * HOW the approval arrived, not merely that it did. `via` is the field
 * that tells apart a click on an emailed link from a family code typed by
 * somebody standing next to the child.
 */
function grantedRecord({now, evidence = {}} = {}) {
  return {
    guardian: {
      consentStatus: "granted",
      decidedAt: now,
      evidence: {
        via: evidence.via || "link",
        ip: evidence.ip || "",
        userAgent: evidence.userAgent || "",
        ...(evidence.tokenId ? {tokenId: evidence.tokenId} : {}),
        // The adult was asked at the address the learner signs in with, because
        // the learner said it is the adult's.
        ...(evidence.sharedAddress === true ? {sharedAddress: true} : {}),
        ...(evidence.guardianUid ? {guardianUid: evidence.guardianUid} : {}),
        ...(evidence.guardianEmail ? {guardianEmail: evidence.guardianEmail} : {}),
        ...(evidence.code ? {code: evidence.code} : {}),
        // A payment-backed approval (`via: "payment"`): the transaction to look
        // up, and the last four digits of the number that approved it — never
        // the full number, which already lives on the payment document.
        ...(evidence.paymentId ? {paymentId: evidence.paymentId} : {}),
        ...(evidence.payerPhoneLast4 ? {payerPhoneLast4: evidence.payerPhoneLast4} : {}),
        ...(evidence.operator ? {operator: evidence.operator} : {}),
      },
    },
  };
}

/**
 * Declined or withdrawn. The account is suspended immediately and
 * scheduled for deletion, because that is what the guardian was told
 * would happen — a decline that only flipped a flag would leave a child
 * using an account their guardian refused.
 *
 * `reason` distinguishes the two ways to arrive here so the restore path
 * knows which suspensions it owns: `guardian_declined` (the emailed "this
 * wasn't me") and `guardian_withdrew` (the parent app).
 *
 * `status` is the field that actually stops the account: authGuard, the
 * Firestore rules and the app's own sign-out all read it and none of them
 * reads `suspended`. An account an administrator already suspended or
 * deleted (`previousStatus`) keeps that status and its reason.
 */
function deniedRecord({
  now, evidence = {}, reason = "guardian_declined", deletionAt, previousStatus,
} = {}) {
  const statusFields = HELD_STATUSES.includes(previousStatus) ? {} : {
    status: "suspended",
    suspendedAt: now,
    suspendedBy: GUARDIAN_SUSPENDER,
    suspendReason: reason === "guardian_withdrew" ?
      "A parent or guardian withdrew their approval." :
      "A parent or guardian declined this account.",
  };
  return {
    guardian: {
      consentStatus: "denied",
      decidedAt: now,
      evidence: {
        via: evidence.via || "link",
        ip: evidence.ip || "",
        userAgent: evidence.userAgent || "",
        ...(evidence.tokenId ? {tokenId: evidence.tokenId} : {}),
        ...(evidence.guardianUid ? {guardianUid: evidence.guardianUid} : {}),
      },
    },
    ...statusFields,
    suspended: true,
    suspendedReason: reason,
    scheduledDeletionAt: deletionAt,
  };
}

/**
 * Re-granting after a withdrawal: the consent record, plus the reversal
 * of the suspension the withdrawal caused.
 *
 * The caller must only apply this when the CURRENT suspension is one of
 * ours (`SUSPENSION_REASONS`). Clearing `suspended` unconditionally would
 * let a guardian re-approval reinstate an account an administrator
 * suspended for something else entirely — a consent decision must never
 * be a route around moderation. `user` is the current document: `status`
 * is only lifted when this module was the one that set it.
 */
function restoredRecord({now, evidence = {}, user = null} = {}) {
  return {
    ...grantedRecord({now, evidence}),
    ...liftedSuspension(),
    ...(user?.suspendedBy === GUARDIAN_SUSPENDER ? {
      status: "active",
      suspendedAt: null,
      suspendedBy: null,
      suspendReason: "",
    } : {}),
  };
}

/** The consent-side suspension fields, cleared. */
function liftedSuspension() {
  return {suspended: false, suspendedReason: null, scheduledDeletionAt: null};
}

/** Suspension reasons a guardian re-approval is allowed to lift. */
const SUSPENSION_REASONS = ["guardian_declined", "guardian_withdrew"];

/** True when this account's suspension is one a re-approval may clear. */
function isGuardianSuspension(user) {
  const u = user && typeof user === "object" ? user : {};
  if (u.suspended !== true) return false;
  return SUSPENSION_REASONS.includes(u.suspendedReason);
}

/**
 * Did a guardian say no to this account? Only ZedExams support undoes that:
 * a new approval link, or a second one already sent, must not.
 */
function isGuardianDenied(user) {
  const status = user && typeof user === "object" ? user.guardian?.consentStatus : null;
  return status === "denied" || isGuardianSuspension(user);
}

module.exports = {
  GUARDIAN_SUSPENDER,
  WITHDRAWN_DELETION_DAYS,
  SUSPENSION_REASONS,
  grantedRecord,
  deniedRecord,
  restoredRecord,
  liftedSuspension,
  isGuardianSuspension,
  isGuardianDenied,
};
