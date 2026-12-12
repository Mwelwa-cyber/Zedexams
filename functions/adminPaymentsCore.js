/**
 * functions/adminPaymentsCore.js
 *
 * Pure, Firebase-free helpers for the admin payment/subscription
 * callables (functions/adminPayments.js). Splitting the deterministic
 * math out here — the *Core.js convention used across this codebase —
 * lets the field-shape rules that revenue depends on be unit-tested
 * under plain `node`, with no firebase-admin dependency.
 *
 * These builders mirror, field for field, the client-side writes they
 * replace (confirmPayment / grantPremium / revokePremium in
 * src/hooks/useFirestore.js) so every existing dashboard query keeps
 * working unchanged. The callable layer adds the Firestore-typed fields
 * (serverTimestamp / Timestamp) around these plain values.
 */

/**
 * Map a plan id onto the teacher studio tier the usage meter reads
 * (users.teacherPlan — a SEPARATE axis from subscriptionPlan/premium).
 * Mirrors functions/subscriptionActivation.js so an admin-granted
 * Pro/Max teacher gets studio quotas, not just premium content access.
 * Returns null for learner plans.
 */
function teacherTierForPlan(planId) {
  if (planId === "pro_monthly" || planId === "pro_yearly") return "pro";
  if (planId === "max_monthly" || planId === "max_yearly") return "max";
  return null;
}

/**
 * Resolve the grant length in days. A 0/NaN/negative request falls back
 * to the plan's own duration, then to 30 — the same guard the admin UI
 * applies so an emptied "days" field can't mint a subscription that
 * expires the same instant.
 *
 * `durationDays === 0` is meaningful ONLY for a lifetime/comp grant and
 * must be requested explicitly via `allowLifetime`; otherwise it is
 * treated as "unset" and coerced to the fallback.
 */
function resolveDurationDays(plan, requested, {allowLifetime = false} = {}) {
  const n = Number(requested);
  if (allowLifetime && n === 0) return 0;
  if (Number.isFinite(n) && n > 0) return n;
  return Number(plan && plan.durationDays) || 30;
}

/**
 * expiry = now + durationDays. Returns a fresh Date; never mutates the
 * input. A lifetime grant (durationDays === 0) has no expiry → null.
 */
function computeExpiry(now, durationDays) {
  if (!durationDays) return null;
  const d = new Date(now);
  d.setDate(d.getDate() + durationDays);
  return d;
}

/**
 * Deterministic user-doc fields for a manual grant / confirm. The
 * callable spreads this, then overlays the Firestore-typed timestamps
 * (premiumActivatedAt, subscriptionActivatedAt) and converts
 * `subscriptionExpiry` (a Date|null here) to a Timestamp.
 *
 * @param {object} args
 * @param {string} args.planId
 * @param {Date|null} args.expiry           computed expiry (null = lifetime)
 * @param {string} args.adminId            actor uid, stored as subscriptionActivatedBy
 * @param {string} args.provider           'manual_override' (confirm) | 'manual_grant' (grant)
 * @param {string|null} [args.paymentId]   payments/{id} this grant is tied to
 * @param {boolean} [args.lifetime]        true when durationDays was 0
 */
function buildActivationFields({planId, expiry, adminId, provider, paymentId = null, lifetime = false}) {
  const fields = {
    plan: "premium",
    premium: true,
    isPremium: true,
    paymentStatus: "active",
    subscriptionStatus: "active",
    subscriptionPlan: planId,
    subscriptionExpiry: expiry, // Date|null — callable converts to Timestamp
    subscriptionActivatedBy: adminId,
    subscriptionProvider: provider,
  };
  if (paymentId) fields.subscriptionPaymentId = paymentId;
  if (lifetime) fields.subscriptionLifetime = true;
  const tier = teacherTierForPlan(planId);
  if (tier) {
    fields.teacherPlan = tier;
    fields.teacherPlanExpiresAt = expiry; // Date|null — callable converts
  }
  return fields;
}

/**
 * Deterministic user-doc fields for a revoke — drops the account back to
 * the free tier. Mirrors revokePremium in src/hooks/firestore/adminData.js
 * exactly.
 *
 * It must clear every field that GRANTS access, not only the learner flags,
 * because each reader trusts a different one:
 *  - `subscriptionLifetime` — the app's plan state (planState.js) treats it as
 *    permanently active BEFORE it looks at any paid flag, so a revoked
 *    lifetime grant stayed fully unlocked;
 *  - `teacherPlan` / `teacherPlanExpiresAt` — the studio usage meter
 *    (teacherTools/usageMeter.js) reads only these, so a revoked Pro/Max
 *    teacher kept their quotas until the original expiry.
 */
function buildRevokeFields() {
  return {
    subscriptionLifetime: false,
    teacherPlan: null,
    teacherPlanExpiresAt: null,
    // teacherPlanActivatedAt is deliberately KEPT. It grants nothing — it is
    // the "has paid before" marker resolveExistingTeacherTrialEligibility
    // (teacherTrial/teacherTrialCore.js) refuses a trial on. Clearing it here
    // would hand every revoked Pro/Max teacher a fresh Pro trial.
    plan: "free",
    premium: false,
    isPremium: false,
    paymentStatus: "inactive",
    subscriptionStatus: "inactive",
    premiumActivatedAt: null,
    subscriptionPlan: "free",
    subscriptionExpiry: null,
    subscriptionActivatedBy: null,
    subscriptionActivatedAt: null,
    subscriptionProvider: null,
    subscriptionPaymentId: null,
  };
}

/**
 * May an admin confirm / reject a payment that is currently in `status`?
 *
 * A payment that already granted access ("successful" from Lenco/Play, or
 * "confirmed" by an earlier admin action) is settled:
 *  - confirming it again would re-run the activation, resetting the buyer's
 *    expiry from NOW (shortening or stretching what they paid for) and
 *    double-counting the sale — the double-click / two-admins case;
 *  - rejecting it would stamp "rejected" on a payment whose access stays
 *    granted, so the record would lie. Taking access away is Revoke.
 * Everything else (pending, failed, error, amount_mismatch, rejected) may be
 * confirmed: a manual override exists for exactly the payment the provider
 * path did not settle. A rejected payment may be confirmed (reversing a
 * mistaken rejection); rejecting one twice is a harmless no-op.
 *
 * @returns {{allowed: boolean, alreadyDone: boolean, reason: string|null}}
 */
const SETTLED_PAYMENT_STATUSES = new Set(["successful", "confirmed"]);
function decideAdminPaymentAction(status, action) {
  const settled = SETTLED_PAYMENT_STATUSES.has(status);
  if (action === "confirm") {
    if (settled) return {allowed: false, alreadyDone: true, reason: "This payment is already confirmed."};
    return {allowed: true, alreadyDone: false, reason: null};
  }
  if (action === "reject") {
    if (settled) {
      return {allowed: false, alreadyDone: false,
        reason: "This payment already activated the subscription. Use Revoke to remove access."};
    }
    if (status === "rejected") return {allowed: false, alreadyDone: true, reason: "This payment is already rejected."};
    return {allowed: true, alreadyDone: false, reason: null};
  }
  throw new Error(`unknown admin payment action: ${action}`);
}

module.exports = {
  decideAdminPaymentAction,
  SETTLED_PAYMENT_STATUSES,
  teacherTierForPlan,
  resolveDurationDays,
  computeExpiry,
  buildActivationFields,
  buildRevokeFields,
};
