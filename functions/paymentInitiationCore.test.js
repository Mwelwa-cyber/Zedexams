/**
 * Node test for the payment-initiation safety helpers
 * (functions/paymentInitiationCore.js). This is duplicate-charge protection,
 * so the lock-decision rules (reuse the same reference for a repeated or
 * CONCURRENT attempt at the same purchase; already-paid short-circuit) and
 * the displayed-vs-charged amount check all get pinned — including the
 * Phase 7 concurrency scenarios (two tabs, repeated invocation, delayed
 * write, callback-before-poll).
 *
 * Pure module (requires ./lencoService for phone normalisation only) —
 * plain `node` script, repo convention.
 *
 * Run: node functions/paymentInitiationCore.test.js
 */

const assert = require("node:assert");
const {
  REUSE_WINDOW_MS,
  VERIFY_WINDOW_MS,
  isAmbiguousInitiationError,
  classifyStatusCheck,
  findPossibleDuplicateCharges,
  decideLockedInitiation,
  resolveCheckAgainMs,
  quoteMismatch,
  reuseInitiationMessage,
  statusLookupMessage,
} = require("./paymentInitiationCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

const NOW = Date.parse("2026-07-14T12:00:00Z");
const agoMs = (ms) => new Date(NOW - ms).toISOString();

function existing(overrides = {}) {
  return {
    id: "pay1",
    data: {
      status: "pending",
      lencoStatus: "pending",
      lencoCollectionId: "col_1",
      planId: "max_monthly",
      phoneNumber: "0977740465",
      createdAt: agoMs(30 * 1000),
      ...overrides,
    },
  };
}

const decide = (ex, over = {}) =>
  decideLockedInitiation({existing: ex, planId: "max_monthly", phone: "0977740465", nowMs: NOW, ...over});

console.log("paymentInitiationCore");

// ── decideLockedInitiation: reuse rules ────────────────────────────────────
ok("double-tap / second tab: fresh pending attempt is resumed",
    decide(existing()).action === "reuse-pending");
ok("reused attempt keeps the SAME reference (one Lenco initiation)",
    decide(existing()).payment.id === "pay1");
ok("matches across phone formats (+260 vs national)",
    decide(existing(), {phone: "+260 977 740 465"}).action === "reuse-pending");
ok("CONCURRENT loser: doc created but Lenco call still in flight (no collection id) is STILL reused",
    decide(existing({lencoCollectionId: null, lencoStatus: undefined})).action === "reuse-pending");
ok("otp-required collection is reusable (still awaiting the customer)",
    decide(existing({lencoStatus: "otp-required"})).action === "reuse-pending");

ok("pay-offline inside the reuse window is resumed, not charged again",
    decide(existing({lencoStatus: "pay-offline"})).action === "reuse-pending");
ok("Lenco already says successful but it is not activated yet → ask, never charge again",
    decide(existing({lencoStatus: "successful"})).action === "verify");
ok("a Lenco status this code does not know → ask, never charge again",
    decide(existing({lencoStatus: "processing"})).action === "verify");
ok("collected for the wrong amount → ask, never charge again",
    decide(existing({status: "amount_mismatch", lencoStatus: "successful"})).action === "verify");
ok("a failed Lenco status still allows a fresh attempt",
    decide(existing({lencoStatus: "failed"})).action === "create");

// ── already-paid protection (callback lands before the retry) ─────────────
ok("fresh SUCCESSFUL attempt → already paid, never charge twice",
    decide(existing({status: "successful", lencoStatus: "successful"})).action === "reuse-paid");
ok("successful + concurrent retry returns the same paid reference",
    decide(existing({status: "successful"})).payment.id === "pay1");

// ── create (a genuinely new attempt) ───────────────────────────────────────
ok("different phone is a NEW attempt",
    decide(existing(), {phone: "0966123456"}).action === "create");
ok("different plan is a NEW attempt",
    decide(existing({planId: "pro_monthly"})).action === "create");

// ── a guardian paying for TWO children ─────────────────────────────────────
//
// The lock is keyed by PAYER, so a parent buying the same plan for a second
// child from the same phone inside the reuse window has identical plan and
// phone — which is exactly what this comparison exists to tell apart. Without
// the beneficiary in it, they are handed the FIRST child's payment: told it
// worked, not charged again, and the second child never credited.
ok("second child, same plan and phone, is a NEW attempt",
    decide(existing({beneficiaryUid: "kid-a"}), {beneficiaryUid: "kid-b"}).action === "create");
ok("the SAME child double-tapping is still one attempt",
    decide(existing({beneficiaryUid: "kid-a"}), {beneficiaryUid: "kid-a"}).action === "reuse-pending");
ok("a guardian attempt is never reused by a payment for the parent themselves",
    decide(existing({beneficiaryUid: "kid-a"})).action === "create");
ok("an ordinary attempt is never reused by a guardian payment",
    decide(existing(), {beneficiaryUid: "kid-a"}).action === "create");
// A doc written before the field existed must compare equal to an ordinary
// payment, not to every guardian one.
ok("a pre-field payment doc still reuses for an ordinary payment",
    decide(existing({beneficiaryUid: undefined})).action === "reuse-pending");
// A pending attempt past the reuse window used to be replaced outright. Its
// prompt can still be approved after the window, so replacing it put a second
// prompt on the phone and two approvals meant two charges: Lenco is asked first.
ok("unsettled attempt past the reuse window → ask Lenco before a second collection",
    decide(existing({createdAt: agoMs(REUSE_WINDOW_MS + 1000)})).action === "verify");
ok("…and the lookup targets that same attempt",
    decide(existing({createdAt: agoMs(REUSE_WINDOW_MS + 1000)})).payment.id === "pay1");
ok("pay-offline attempt past the reuse window is checked too",
    decide(existing({lencoStatus: "pay-offline", createdAt: agoMs(10 * 60 * 1000)})).action === "verify");
ok("long-abandoned attempt (past the verify window) → new attempt, no lookup",
    decide(existing({createdAt: agoMs(VERIFY_WINDOW_MS + 1000)})).action === "create");
ok("settled-failed attempt past the reuse window → new attempt, no lookup",
    decide(existing({lencoStatus: "failed", createdAt: agoMs(REUSE_WINDOW_MS + 1000)})).action === "create");
ok("paid attempt past the reuse window → a new purchase (renewal)",
    decide(existing({status: "successful", createdAt: agoMs(REUSE_WINDOW_MS + 1000)})).action === "create");

// ── "Check again" after a start that gave no clear answer ──────────────────
// The buyer approved the prompt, waited, then tapped Check again. The first
// payment is found however long that took; it used to be charged a second time
// once it was three minutes old.
const MIN = 60 * 1000;
const paidAgo = (ms, over = {}) => existing({status: "successful", lencoStatus: "successful", createdAt: agoMs(ms), ...over});
ok("check again finds a payment that went through 5 minutes ago",
    decide(paidAgo(5 * MIN), {checkAgainMs: 5 * MIN}).action === "reuse-paid");
ok("…and one that went through 45 minutes ago",
    decide(paidAgo(45 * MIN), {checkAgainMs: 45 * MIN}).action === "reuse-paid");
ok("…and one an admin confirmed by hand",
    decide(paidAgo(5 * MIN, {status: "confirmed"}), {checkAgainMs: 5 * MIN}).action === "reuse-paid");
ok("…and one the first tap resumed, started earlier but paid since",
    decide(paidAgo(28 * MIN, {confirmedAt: agoMs(2 * MIN)}), {checkAgainMs: 6 * MIN}).action === "reuse-paid");
ok("an ordinary tap of Pay 5 minutes after a paid one is still a new purchase",
    decide(paidAgo(5 * MIN)).action === "create");
ok("check again never claims a purchase finished before this one began",
    decide(paidAgo(25 * MIN, {confirmedAt: agoMs(24 * MIN)}), {checkAgainMs: 2 * MIN}).action === "create");
ok("check again asks Lenco about an unsettled attempt however old it is",
    decide(existing({createdAt: agoMs(50 * MIN)}), {checkAgainMs: 50 * MIN}).action === "verify");
ok("check again after a failed attempt starts a new one",
    decide(existing({status: "failed", lencoStatus: "failed", createdAt: agoMs(5 * MIN)}), {checkAgainMs: 5 * MIN}).action === "create");
ok("only checkAgain: true looks back", resolveCheckAgainMs({startedAgoMs: 5}) === null && resolveCheckAgainMs(undefined) === null);
ok("the time sent by the app is used, and kept inside a day",
    resolveCheckAgainMs({checkAgain: true, startedAgoMs: 5 * MIN}) === 5 * MIN &&
    resolveCheckAgainMs({checkAgain: true, startedAgoMs: 1e12}) === 24 * 60 * MIN);
ok("a missing or silly time falls back to the 30 minute window",
    [undefined, null, "x", -1].every((v) => resolveCheckAgainMs({checkAgain: true, startedAgoMs: v}) === VERIFY_WINDOW_MS));
ok("start call ended unclear (lencoStatus unknown) → ask Lenco, even inside the window",
    decide(existing({lencoStatus: "unknown", createdAt: agoMs(20 * 1000)})).action === "verify");
ok("failed attempt → retry is a legitimate new attempt",
    decide(existing({status: "failed", lencoStatus: "failed"})).action === "create");
ok("pending doc whose collection already settled failed (status lag) → new attempt",
    decide(existing({lencoStatus: "failed"})).action === "create");
ok("delayed write: dangling lock (payment doc missing) → create",
    decide(null).action === "create");
ok("invalid requester phone → create (validation rejects upstream anyway)",
    decide(existing(), {phone: "abc"}).action === "create");
ok("future-dated createdAt (clock skew) → create",
    decide(existing({createdAt: new Date(NOW + 5 * 60 * 1000).toISOString()})).action === "create");
ok("Timestamp-like createdAt supported",
    decide(existing({createdAt: {toMillis: () => NOW - 10_000}})).action === "reuse-pending");

// ── isAmbiguousInitiationError ─────────────────────────────────────────────
ok("network error with no HTTP status is unclear", isAmbiguousInitiationError(new Error("socket hang up")));
ok("5xx is unclear", isAmbiguousInitiationError({status: 502}));
ok("408 and 429 are unclear",
    isAmbiguousInitiationError({status: 408}) && isAmbiguousInitiationError({status: 429}));
ok("400 is Lenco refusing: nothing started", isAmbiguousInitiationError({status: 400}) === false);
ok("401 is Lenco refusing: nothing started", isAmbiguousInitiationError({status: 401}) === false);

// ── classifyStatusCheck ────────────────────────────────────────────────────
ok("Lenco says successful → paid",
    classifyStatusCheck({response: {data: {status: "successful"}}}) === "paid");
ok("Lenco says failed → failed",
    classifyStatusCheck({response: {data: {status: "failed"}}}) === "failed");
ok("pending / otp-required / pay-offline → still pending",
    ["pending", "otp-required", "pay-offline"].every((st) =>
      classifyStatusCheck({response: {data: {status: st}}}) === "pending"));
ok("a status this code does not know → treated as pending (never a second charge)",
    classifyStatusCheck({response: {data: {status: "processing"}}}) === "pending");
ok("404 on lookup → Lenco never received it",
    classifyStatusCheck({error: {status: 404}}) === "not-found");
ok("lookup network error → unreachable (fail closed)",
    classifyStatusCheck({error: new Error("ETIMEDOUT")}) === "unreachable");
ok("lookup 503 → unreachable", classifyStatusCheck({error: {status: 503}}) === "unreachable");
ok("empty lookup body → unreachable", classifyStatusCheck({response: {}}) === "unreachable");

// ── findPossibleDuplicateCharges ───────────────────────────────────────────
const paid = (id, over = {}) => ({
  id,
  data: {status: "successful", provider: "lenco", planId: "max_monthly", amountZMW: 150,
    confirmedAt: agoMs(60 * 1000), ...over},
});
ok("same plan paid twice within a day → flagged",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b"), paid("a", {confirmedAt: agoMs(2 * 60 * 60 * 1000)})]}).map((p) => p.id).join() === "a");
ok("a payment is never its own duplicate",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW, recent: [paid("b")]}).length === 0);
ok("earlier payment over a day ago → not flagged",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b"), paid("a", {confirmedAt: agoMs(25 * 60 * 60 * 1000)})]}).length === 0);
ok("a failed or pending earlier attempt → not flagged",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b"), paid("a", {status: "failed"}), paid("c", {status: "pending"})]}).length === 0);
ok("a different plan (top-up beside a subscription) → not flagged",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b"), paid("a", {planId: "topup_25"})]}).length === 0);
ok("a guardian paying for two children → not flagged",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b", {beneficiaryUid: "kid-b"}), paid("a", {beneficiaryUid: "kid-a"})]}).length === 0);
ok("Google Play payments are left to the store",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b"), paid("a", {provider: "google_play"})]}).length === 0);
ok("falls back to createdAt when confirmedAt is missing",
    findPossibleDuplicateCharges({paymentId: "b", nowMs: NOW,
      recent: [paid("b"), paid("a", {confirmedAt: undefined, createdAt: agoMs(60 * 60 * 1000)})]}).length === 1);

// ── quoteMismatch ──────────────────────────────────────────────────────────
ok("matching amount → no mismatch", quoteMismatch(57, 57) === false);
ok("drifted amount → mismatch", quoteMismatch(57, 60) === true);
ok("string expected amount is coerced", quoteMismatch("57", 57) === false);
ok("no expected amount → check skipped (legacy clients)",
    quoteMismatch(undefined, 57) === false && quoteMismatch(null, 57) === false && quoteMismatch("", 57) === false);
ok("garbage expected amount → check skipped", quoteMismatch("abc", 57) === false);

// ── quote drift end-to-end (quoteUpgradeForUser × quoteMismatch) ───────────
// These pin the review's boundary cases: a quote displayed before midnight
// and paid after it recomputes to fewer prorated days, and the mismatch
// check must catch it (server rejects with 'quote-changed', charges nothing).
{
  const {quoteUpgradeForUser} = require("./subscriptionUpgrade");
  const user = {subscriptionPlan: "pro_monthly", teacherPlanExpiresAt: "2026-07-20T00:00:00Z"};
  const beforeMidnight = quoteUpgradeForUser(user, "max_monthly", new Date("2026-07-13T23:59:00Z"));
  const afterMidnight = quoteUpgradeForUser(user, "max_monthly", new Date("2026-07-14T00:01:00Z"));
  ok("day boundary changes the prorated days-remaining",
      beforeMidnight.daysRemaining === afterMidnight.daysRemaining + 1);
  ok("quote shown before midnight, paid after → mismatch caught",
      quoteMismatch(beforeMidnight.amountZMW, afterMidnight.amountZMW) === true);
  // Renewal-day boundary: quote displayed while Pro was live, paid after it
  // lapsed → the charge becomes full price and the stale prorated display
  // must be refused.
  const lapsed = quoteUpgradeForUser(user, "max_monthly", new Date("2026-07-21T00:01:00Z"));
  ok("paid after the sub lapsed → full price, not prorated", lapsed.isUpgrade === false);
  ok("stale prorated display vs full price → mismatch caught",
      quoteMismatch(beforeMidnight.amountZMW, 149) === true);
  // Already-upgraded teacher: quoted as Pro, but the account is on Max by
  // pay time (other tab / other device already upgraded).
  const alreadyMax = quoteUpgradeForUser({teacherPlan: "max"}, "max_monthly", new Date("2026-07-13T12:00:00Z"));
  ok("already-on-Max recomputes as not-an-upgrade", alreadyMax.isUpgrade === false);
  ok("stale Pro-era quote vs Max account → mismatch caught",
      quoteMismatch(beforeMidnight.amountZMW, alreadyMax.isUpgrade ? alreadyMax.amountZMW : 149) === true);
}

// ── reuseInitiationMessage ─────────────────────────────────────────────────
// A duplicate initiation (double-tap, second tab, reopened checkout) must
// never tell a pay-offline buyer to "approve the prompt" — nothing was
// pushed to approve.
ok("pay-offline reuse surfaces the real persisted instructions",
    reuseInitiationMessage("pay-offline", "Dial *115# and choose Pay Bill.") === "Dial *115# and choose Pay Bill.");
ok("pay-offline reuse with no persisted message → null, not a fabricated one",
    reuseInitiationMessage("pay-offline", null) === null);
ok("an ordinary pending reuse keeps the generic prompt-approval line",
    reuseInitiationMessage("pending", "Dial *115# and choose Pay Bill.")
      === "Your payment request is already in progress — approve the prompt on your phone.");
ok("otp-required reuse also keeps the generic line (a prompt path, not offline)",
    reuseInitiationMessage("otp-required", null)
      === "Your payment request is already in progress — approve the prompt on your phone.");

// ── statusLookupMessage ─────────────────────────────────────────────────────
// The regression this guards: `initiateLencoPayment` persists a message
// alongside EVERY status write, including a generic one for plain "pending".
// A later status lookup that transitions to pay-offline with no fresh
// message of its own must not resurface that unrelated earlier text as if
// it were pay-offline completion instructions.
ok("a fresh message always wins, whatever the persisted state",
    statusLookupMessage({
      freshMessage: "Dial *115# and choose Pay Bill.", currentStatus: "pay-offline",
      persistedStatus: "pending", persistedMessage: "Collection initiated.",
    }) === "Dial *115# and choose Pay Bill.");
ok("no fresh message, and the persisted status was NOT pay-offline → null (the regression)",
    statusLookupMessage({
      freshMessage: null, currentStatus: "pay-offline",
      persistedStatus: "pending", persistedMessage: "Collection initiated.",
    }) === null);
ok("no fresh message, but the persisted status WAS already pay-offline → reuse it",
    statusLookupMessage({
      freshMessage: null, currentStatus: "pay-offline",
      persistedStatus: "pay-offline", persistedMessage: "Dial *115# and choose Pay Bill.",
    }) === "Dial *115# and choose Pay Bill.");
ok("current status isn't pay-offline → null regardless of what's persisted",
    statusLookupMessage({
      freshMessage: null, currentStatus: "pending",
      persistedStatus: "pay-offline", persistedMessage: "Dial *115# and choose Pay Bill.",
    }) === null);
ok("persisted pay-offline with no message on file → null, not a crash",
    statusLookupMessage({
      freshMessage: null, currentStatus: "pay-offline",
      persistedStatus: "pay-offline", persistedMessage: null,
    }) === null);

console.log(`\n✓ paymentInitiationCore: ${passed} assertions passed`);
