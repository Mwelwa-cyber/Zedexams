/**
 * functions/paymentInitiationCore.js
 *
 * Pure decision helpers for initiateLencoPayment — duplicate-initiation
 * protection and the displayed-vs-charged amount check. Dependency-light on
 * purpose (requires ./lencoService only for phone normalisation, which is
 * itself dependency-free) so the repo-root node test suite can exercise the
 * payment-safety rules without firebase-admin.
 *
 * Why this exists: initiation used to unconditionally create a new pending
 * payments doc per call, so a double-tap on Pay (or two tabs, or a retry
 * after a lost response) could push a second mobile-money prompt — two
 * approvals meant two charges. Activation was always idempotent per
 * reference; THIS layer makes the reference itself stable for repeated
 * attempts at the same purchase.
 *
 * The atomicity comes from the caller (functions/index.js): a Firestore
 * transaction reads the per-user lock doc `paymentLocks/{uid}` (which points
 * at the latest payment attempt) plus that payment doc, feeds them through
 * decideLockedInitiation below, and either returns the existing attempt or
 * creates the new payment doc AND updates the lock in the same transaction.
 * Two concurrent requests — two tabs, two devices, a repeated function
 * invocation — serialize on the lock doc: exactly one creates, the other
 * reuses the same reference. Lenco therefore never receives two initiation
 * requests for one purchase attempt.
 */

const {normalizePhone} = require("./lencoService");
const {teacherTierForPlan} = require("./adminPaymentsCore");

// A payment attempt younger than this is treated as the SAME purchase
// attempt and reused instead of creating a second charge. Mobile-money
// prompts expire well within this window; after it, a fresh attempt is
// legitimate (the old doc stays pending until the webhook/Till settles it).
const REUSE_WINDOW_MS = 3 * 60 * 1000;

// A pending attempt OLDER than the reuse window but younger than this is not
// simply replaced: Lenco is asked about it first. A mobile-money prompt can
// still be approved after the reuse window, and a second collection started
// meanwhile means two prompts on the buyer's phone and, if both are approved,
// two charges. Past this age the prompt has certainly lapsed (the Till sweep
// settles the doc), so a new attempt needs no lookup.
const VERIFY_WINDOW_MS = 30 * 60 * 1000;

// The longest a "Check again" tap may look back for a payment already made.
const CHECK_AGAIN_MAX_MS = 24 * 60 * 60 * 1000;

// lencoStatus stamped when the call that starts a collection failed in a way
// that does not tell us whether Lenco received it (network error, timeout,
// 5xx, 429). The doc stays `pending`, so the webhook, the client's poll and
// the Till sweep can still settle it, and the next attempt asks Lenco before
// starting another collection.
const UNKNOWN_LENCO_STATUS = "unknown";

// Lenco statuses under which a pending collection can still complete. A
// missing lencoStatus means the winning request is still mid-initiation
// (doc created in the lock transaction, Lenco call in flight) — the
// concurrent loser must reuse it and poll, NOT start a second collection.
// "pay-offline" belongs here too: the buyer approves it themselves from their
// mobile-money menu, so it is exactly as live as a pushed prompt.
const REUSABLE_LENCO_STATUSES = new Set(["pending", "otp-required", "pay-offline"]);

function toMillis(value) {
  if (!value) return null;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * True when a failed call to start a collection leaves it UNKNOWN whether
 * Lenco received it: no HTTP status at all (network error, timeout), a 5xx,
 * a 408 or a 429. A plain 4xx is Lenco refusing the request, so nothing was
 * started and a retry is a fresh attempt.
 *
 * @param {{status?: number}|null|undefined} err
 * @returns {boolean}
 */
function isAmbiguousInitiationError(err) {
  const status = Number(err?.status);
  if (!Number.isFinite(status) || status <= 0) return true;
  if (status >= 500) return true;
  return status === 408 || status === 429;
}

/**
 * Read a Lenco status lookup for an earlier attempt into one of four answers:
 *   "paid"        — Lenco collected it; activate it, never start another.
 *   "pending"     — the prompt can still be approved; resume it.
 *   "failed"      — it ended without payment; a new attempt is fine.
 *   "not-found"   — Lenco refused the lookup with a 4xx, so it never received
 *                   the collection; a new attempt is fine.
 *   "unreachable" — we could not tell. Fail closed: start nothing.
 *
 * @param {{response?: object, error?: {status?: number}}} args
 * @returns {"paid"|"pending"|"failed"|"not-found"|"unreachable"}
 */
function classifyStatusCheck({response, error} = {}) {
  if (error) {
    return isAmbiguousInitiationError(error) ? "unreachable" : "not-found";
  }
  const data = response?.data;
  if (!data || typeof data !== "object") return "unreachable";
  const status = String(data.status || "").toLowerCase();
  if (status === "successful") return "paid";
  if (status === "failed") return "failed";
  // pending / otp-required / pay-offline, and any status this code does not
  // know yet: the collection may still complete, so never start a second one.
  return "pending";
}

/**
 * Decide what a new initiation request should do, given the payment doc the
 * per-user lock currently points at (read inside the same transaction).
 *
 * @param {object} args
 * @param {{id: string, data: object}|null} args.existing
 *   The payment doc referenced by paymentLocks/{uid}, or null when the lock
 *   is absent or dangling (doc deleted / never written — e.g. a delayed
 *   write from a crashed invocation).
 * @param {string} args.planId  plan requested NOW
 * @param {string} args.phone   raw phone requested NOW (normalised here)
 * @param {string|null} [args.beneficiaryUid]
 *   The account the purchase CREDITS, when that is not the payer — a
 *   guardian buying for a child. Absent/null on every ordinary payment.
 * @param {number|null} [args.checkAgainMs]
 *   Set when the buyer tapped "Check again" after a payment whose start gave
 *   no clear answer: how long ago they first tapped Pay (see
 *   resolveCheckAgainMs). They are asking about THAT payment, so a paid one is
 *   found however long the prompt took, and an unsettled one is always looked
 *   up. null on an ordinary tap of Pay, where an older paid attempt is a
 *   finished purchase and a new one is a renewal.
 * @param {number} [args.nowMs]
 * @param {number} [args.reuseWindowMs]
 * @param {number} [args.verifyWindowMs]
 * @returns {{action: 'create'} |
 *           {action: 'reuse-pending', payment: {id, data}} |
 *           {action: 'reuse-paid',    payment: {id, data}} |
 *           {action: 'verify',        payment: {id, data}}}
 *   `verify` means: ask Lenco about this attempt before deciding (see
 *   classifyStatusCheck), because starting another collection now could put
 *   a second prompt on the buyer's phone.
 */
function decideLockedInitiation({
  existing, planId, phone, beneficiaryUid = null, checkAgainMs = null,
  nowMs = Date.now(), reuseWindowMs = REUSE_WINDOW_MS,
  verifyWindowMs = VERIFY_WINDOW_MS,
} = {}) {
  const CREATE = {action: "create"};
  const normalized = normalizePhone(phone);
  if (!normalized || !existing?.data) return CREATE;
  const d = existing.data;

  // A different plan or a different destination phone is a NEW purchase,
  // not a duplicate of the locked attempt.
  if (d.planId !== planId) return CREATE;
  if (normalizePhone(d.phoneNumber) !== normalized) return CREATE;

  // …and so is a different BENEFICIARY. The lock is keyed by payer, so
  // without this a guardian buying the same plan for a second child from
  // the same phone inside the reuse window gets the FIRST child's payment
  // handed back: they are told it worked, they are not charged again, and
  // the second child is never credited. Plan and phone are identical in
  // exactly that case, which is the one this whole comparison exists to
  // tell apart. `|| null` so a doc predating the field compares equal to
  // an ordinary payment rather than to every guardian one.
  if ((d.beneficiaryUid || null) !== (beneficiaryUid || null)) return CREATE;

  // (Guard against clock skew: a createdAt more than a minute in the future
  // is treated as invalid.)
  const created = toMillis(d.createdAt);
  if (created == null || nowMs < created - 60 * 1000) return CREATE;
  const ageMs = nowMs - created;
  const lencoStatus = String(d.lencoStatus || "pending");

  if (checkAgainMs != null) {
    // A payment that was made, or that settled, since the buyer first tapped
    // Pay is the one they are asking about. The reuse window is added because
    // that first tap may itself have resumed an attempt that much older.
    const lastMoved = Math.max(created, toMillis(d.confirmedAt) || 0);
    const isThisPurchase = nowMs - lastMoved <= checkAgainMs + reuseWindowMs;
    if (isThisPurchase) {
      if (d.status === "successful" || d.status === "confirmed") {
        return {action: "reuse-paid", payment: existing};
      }
      if (d.status === "amount_mismatch" || (d.status === "pending" && lencoStatus !== "failed")) {
        return {action: "verify", payment: existing};
      }
    }
  }

  // Collected, but for the wrong amount, so the access was withheld. The money
  // IS gone: ask Lenco again (which re-checks it) rather than charge twice.
  if (d.status === "amount_mismatch" && ageMs <= verifyWindowMs) {
    return {action: "verify", payment: existing};
  }

  // Long past → the prompt has certainly lapsed; a fresh attempt is fine.
  if (ageMs > verifyWindowMs) return CREATE;

  // Past the reuse window but the attempt never settled → its prompt may
  // still be live on the buyer's phone. Ask Lenco before starting another.
  if (ageMs > reuseWindowMs) {
    if (d.status === "pending" && lencoStatus !== "failed") {
      return {action: "verify", payment: existing};
    }
    return CREATE;
  }

  // The FIRST attempt already completed (webhook landed before the retry's
  // poll, or the response was lost) → already paid, never charge twice.
  if (d.status === "successful") return {action: "reuse-paid", payment: existing};

  // The call that started it failed without saying whether Lenco got it →
  // ask Lenco rather than resume a reference that may not exist there, or
  // start a second collection beside one that does.
  if (d.status === "pending" && lencoStatus === UNKNOWN_LENCO_STATUS) {
    return {action: "verify", payment: existing};
  }

  // Still awaiting the customer (including mid-initiation, before Lenco has
  // confirmed the collection) → resume the same reference.
  if (d.status === "pending" && REUSABLE_LENCO_STATUSES.has(lencoStatus)) {
    return {action: "reuse-pending", payment: existing};
  }

  // Still pending under a Lenco status this code does not know (or one Lenco
  // already calls successful that has not been activated yet) → the money may
  // be moving. Ask Lenco; never start a second collection beside it.
  if (d.status === "pending" && lencoStatus !== "failed") {
    return {action: "verify", payment: existing};
  }

  // Failed / declined → a retry is a legitimate new attempt.
  return CREATE;
}

/**
 * How far back a "Check again" tap looks, in milliseconds, or null when the
 * request is an ordinary tap of Pay. The app sends how long ago the buyer first
 * tapped Pay (a length of time, so a wrong phone clock does not matter). It can
 * only ever find the caller's own earlier payment, never start one.
 *
 * @param {{checkAgain?: boolean, startedAgoMs?: number}|null|undefined} data
 * @returns {number|null}
 */
function resolveCheckAgainMs(data) {
  if (data?.checkAgain !== true) return null;
  const ago = Number(data.startedAgoMs);
  if (data.startedAgoMs == null || !Number.isFinite(ago) || ago < 0) return VERIFY_WINDOW_MS;
  return Math.min(ago, CHECK_AGAIN_MAX_MS);
}

/**
 * True when the client showed a price that no longer matches what the server
 * would charge — the caller must refuse to initiate and tell the client to
 * refresh its quote. A missing/invalid expected amount skips the check
 * (older clients that don't send one keep working; the server amount is
 * charged regardless — this check only protects the DISPLAY promise).
 */
function quoteMismatch(expectedAmountZMW, actualAmountZMW) {
  const expected = Number(expectedAmountZMW);
  if (!Number.isFinite(expected) || expectedAmountZMW == null || expectedAmountZMW === "") return false;
  return Math.round(expected) !== Math.round(Number(actualAmountZMW));
}

// Lenco collection status meaning the network never pushes an automatic PIN
// prompt for this collection — the buyer has to complete it themselves.
// Mirrors functions/lencoService.js's STATUS.PAY_OFFLINE.
const PAY_OFFLINE_STATUS = "pay-offline";

/**
 * The message to report alongside a REUSED pending payment — a duplicate
 * initiation (double-tap, second tab, reopened checkout) resuming the same
 * attempt rather than starting a new one. A pay-offline collection never had
 * a prompt pushed, so the generic "approve the prompt on your phone" line
 * would be exactly the false instruction the pay-offline screen exists to
 * stop showing; use the real persisted instructions (or none, so the
 * client's self-service fallback renders) instead.
 */
function reuseInitiationMessage(existingStatus, persistedMessage) {
  if (existingStatus === PAY_OFFLINE_STATUS) return persistedMessage || null;
  return "Your payment request is already in progress — approve the prompt on your phone.";
}

/**
 * The message to report for a status LOOKUP — a fresh poll response, or a
 * transient-failure fallback to the last known state.
 *
 * `persistedMessage` is stamped alongside every status write (initiate
 * included, whatever the status), so it does not necessarily describe
 * pay-offline completion at all. A fresh message always wins; failing that,
 * the persisted one is trusted only when the persisted STATUS was itself
 * already pay-offline — otherwise a stale, unrelated message (e.g. a
 * generic "collection initiated") could resurface as if it were real
 * completion instructions once Lenco stops repeating them on later polls.
 */
function statusLookupMessage({freshMessage, currentStatus, persistedStatus, persistedMessage}) {
  if (freshMessage) return freshMessage;
  if (currentStatus === PAY_OFFLINE_STATUS && persistedStatus === PAY_OFFLINE_STATUS) {
    return persistedMessage || null;
  }
  return null;
}

// What a buyer reads when Lenco has their money but the access is not on. Both
// say not to pay again, because that is the mistake this moment invites.
const PAID_NOT_ACTIVE_MESSAGE =
  "We received your payment and are turning on your access. This can take a few minutes. " +
  "You do not need to pay again.";
const PAID_NEEDS_SUPPORT_MESSAGE =
  "We received your payment, but the amount did not match the price, so your access is not on yet. " +
  "Please contact support. Do not pay again.";

const DUPLICATE_CHARGE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Pick out, from a user's recent payments, the OTHER successful Lenco
 * payments made close to the one that just succeeded. Two in a short span is
 * the shape of a double charge (two prompts both approved), which only a
 * person can sort out, so the caller alerts the admins.
 *
 * Google Play payments are left out: the store owns renewals and refunds.
 *
 * @param {object} args
 * @param {string} args.paymentId   the payment that just succeeded
 * @param {Array<{id: string, data: object}>} args.recent  the user's recent payments
 * @param {number} [args.windowMs]
 * @param {number} [args.nowMs]
 * @returns {Array<{id: string, data: object}>}
 */
function findPossibleDuplicateCharges({
  paymentId, recent = [], windowMs = DUPLICATE_CHARGE_WINDOW_MS, nowMs = Date.now(),
} = {}) {
  const current = recent.find((p) => p?.id === paymentId);
  const beneficiary = current?.data?.beneficiaryUid || null;
  const planId = current?.data?.planId || null;
  return recent.filter((p) => {
    if (!p || p.id === paymentId) return false;
    const d = p.data || {};
    if (d.status !== "successful" && d.status !== "confirmed") return false;
    if ((d.provider || "lenco") !== "lenco") return false;
    // A different plan (a top-up beside a subscription) is a second purchase.
    if ((d.planId || null) !== planId) return false;
    // A guardian paying for two children is two purchases, not a duplicate.
    if ((d.beneficiaryUid || null) !== beneficiary) return false;
    const at = toMillis(d.confirmedAt) ?? toMillis(d.createdAt);
    return at != null && nowMs - at <= windowMs && at <= nowMs + 60 * 1000;
  });
}

const LEARNER_PLAN_ON_TEACHER_MESSAGE =
  "This is a teacher account, and this plan is for learners. It would not open your teacher tools. " +
  "Choose a teacher plan, Pro or Max.";

/**
 * A learner plan opens nothing on a teacher account: the studios read only
 * `teacherPlan`, which only a Pro or Max plan writes. `receiverRole` is the
 * role of the account the plan is FOR, so a teacher or guardian paying for a
 * linked child is not refused.
 *
 * @param {{plan: {id: string, kind?: string}, receiverRole?: string}} args
 * @returns {string|null} what to tell the buyer, or null when it is fine
 */
function planReceiverProblem({plan, receiverRole}) {
  if (receiverRole !== "teacher" || plan.kind === "topup" || teacherTierForPlan(plan.id)) return null;
  return LEARNER_PLAN_ON_TEACHER_MESSAGE;
}

module.exports = {
  planReceiverProblem,
  REUSE_WINDOW_MS,
  VERIFY_WINDOW_MS,
  UNKNOWN_LENCO_STATUS,
  DUPLICATE_CHARGE_WINDOW_MS,
  PAY_OFFLINE_STATUS,
  PAID_NOT_ACTIVE_MESSAGE,
  PAID_NEEDS_SUPPORT_MESSAGE,
  isAmbiguousInitiationError,
  classifyStatusCheck,
  findPossibleDuplicateCharges,
  decideLockedInitiation,
  resolveCheckAgainMs,
  quoteMismatch,
  reuseInitiationMessage,
  statusLookupMessage,
};
