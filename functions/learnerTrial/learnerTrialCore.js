"use strict";

/**
 * learnerTrialCore — pure decisions behind the learner free trial.
 *
 * The learner trial is OPT-IN (operator decision, 2026-12-20): nothing grants
 * it on signup. A learner taps "Start free trial", the activateLearnerTrial
 * callable re-checks eligibility here, and only then are two server-only
 * fields written:
 *
 *   learnerTrialStartedAt  — stamped once, never cleared; it is also the
 *                            "already used" marker (one trial per account).
 *   learnerTrialEndsAt     — the whole test for "is the trial live".
 *
 * It deliberately does NOT write the paid flags (premium / subscriptionExpiry
 * / subscriptionPlan). Those mean "this account has paid", and everything that
 * reads them would treat a trial as a lapsed subscription afterwards: the
 * 3-day grace ribbon, the plan-ending reminder emails and the renewal nags.
 * Access instead checks learnerTrialEndsAt beside the paid flags in the four
 * entitlement readers that must agree: firestore.rules hasValidEntitlement(),
 * functions/paperQuiz/paperQuizCore.js hasEntitlement(),
 * src/engines/payment-engine/subscriptionConfig.js hasPremiumAccess() and
 * src/services/entitlements/planState.js resolvePlanState().
 *
 * A learner whose grade has not opened yet is refused, or the one trial would
 * be spent on a waiting screen. A profile with no grade is not refused.
 *
 * No Firestore, no clock of its own (`now` is passed in), so the boundary
 * cases are testable under plain `node`.
 */

// Length of the learner trial (operator decision, 2026-12-20: "a day").
// Client mirror: src/services/entitlements/learnerTrial.js.
const LEARNER_TRIAL_DAYS = 1;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const {DAILY_QUIZ_GRADES} = require("../dailyQuiz/dailyQuizCore");

const LEARNER_ROLES = new Set(["learner", "student"]);

// The grades the product is written for. Mirrors GRADES in
// src/config/curriculum.js; DAILY_QUIZ_GRADES is the server's list of the ones
// open to learners (test:learner-grades). test:learner-trial-client holds the
// two answers together.
const CATALOGUE_GRADES = Object.freeze(["4", "5", "6", "7"]);

function isPendingGrade(grade) {
  const g = String(Number(grade));
  return CATALOGUE_GRADES.includes(g) && !DAILY_QUIZ_GRADES.includes(g);
}

function toMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/**
 * Has this account ever paid (or been granted a paid plan)? Any of these
 * means it already knows what the full product is, so the trial is not
 * offered. Same markers planState.js everSubscribed() reads.
 */
function everPaid(user) {
  return !!user.subscriptionPaymentId ||
    !!toMillis(user.subscriptionExpiry) ||
    !!user.premiumActivatedAt ||
    user.subscriptionLifetime === true ||
    (!!user.subscriptionPlan && user.subscriptionPlan !== "free");
}

/**
 * Is this learner eligible to START a trial right now?
 *
 * @param {object} user  users/{uid} as read from Firestore.
 * @return {{eligible: true}|{eligible: false, reason: string}}
 */
function resolveLearnerTrialEligibility(user) {
  if (!user || typeof user !== "object") return {eligible: false, reason: "no-profile"};
  if (!LEARNER_ROLES.has(user.role)) return {eligible: false, reason: "not-a-learner"};
  if (isPendingGrade(user.grade)) return {eligible: false, reason: "grade-not-open"};
  if (user.learnerTrialStartedAt) return {eligible: false, reason: "trial-already-used"};
  if (everPaid(user)) return {eligible: false, reason: "previously-paid"};
  return {eligible: true};
}

/**
 * The activation decision, given the user doc read INSIDE the transaction.
 * Idempotent: a second tap or a retried transaction sees the trial it just
 * started and returns the same end, never a second or longer one.
 *
 * @param {object} user
 * @param {Date} [now]
 * @return {{outcome: 'granted', learnerTrialEndsAtMs: number}
 *   |{outcome: 'already-active', learnerTrialEndsAtMs: number}
 *   |{outcome: 'ineligible', reason: string}}
 */
function resolveLearnerTrialActivation(user, now = new Date()) {
  if (!user || typeof user !== "object") return {outcome: "ineligible", reason: "no-profile"};
  const endsMs = toMillis(user.learnerTrialEndsAt);
  if (user.learnerTrialStartedAt && Number.isFinite(endsMs) && endsMs > now.getTime()) {
    return {outcome: "already-active", learnerTrialEndsAtMs: endsMs};
  }
  const eligibility = resolveLearnerTrialEligibility(user);
  if (!eligibility.eligible) return {outcome: "ineligible", reason: eligibility.reason};
  return {outcome: "granted", learnerTrialEndsAtMs: now.getTime() + LEARNER_TRIAL_DAYS * MS_PER_DAY};
}

/** Is a learner trial live on this profile? Used by the entitlement readers. */
function hasActiveLearnerTrial(user, nowMs = Date.now()) {
  if (!user || typeof user !== "object") return false;
  const endsMs = toMillis(user.learnerTrialEndsAt);
  return Number.isFinite(endsMs) && endsMs > nowMs;
}

module.exports = {
  LEARNER_TRIAL_DAYS,
  resolveLearnerTrialEligibility,
  resolveLearnerTrialActivation,
  hasActiveLearnerTrial,
};
