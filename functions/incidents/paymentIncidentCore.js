"use strict";

/**
 * paymentIncidentCore — the pure decisions behind payment problem spotting.
 *
 * A payment can fail because of the payer (not enough money, a wrong PIN,
 * they cancelled the prompt, the prompt timed out) or because of us or the
 * payment company (a bad key, an account not enabled, the provider down, our
 * own code throwing). Only the second kind is a problem worth an alert and a
 * "sorry, it is fixed now" email; the first kind happens every day and is the
 * payer's to retry.
 *
 * So:
 *   • classifyFailure sorts one failed payment into "user" or "system". It
 *     is deliberately one-sided: only reasons we RECOGNISE as the payer's are
 *     "user"; anything else — including no reason at all — is "system",
 *     because a new kind of outage arrives with a message nobody has seen yet.
 *     The admin sees every person's reason before any email is approved, so a
 *     wrong guess here costs a look, never an email.
 *   • decideOpening says whether the failures in the look-back window add up
 *     to a problem: at least MIN_FAILURES system failures from at least
 *     MIN_PEOPLE different people (one person failing twice is not an
 *     outage), or — the net for an outage that looks like payer failures —
 *     nothing at all going through while ALL_FAIL_MIN_FAILURES payments from
 *     ALL_FAIL_MIN_PEOPLE people fail.
 *   • Failures before `ignoreBeforeMs` (the moment the last problem was
 *     closed) are never counted again, so closing a problem cannot reopen it
 *     from the same failures on the next run.
 *
 * No firebase-admin, no clock: `nowMs` is always passed in.
 */

const MS_PER_MIN = 60 * 1000;

// How far back each run looks at payments (by when they were created).
const LOOKBACK_MS = 120 * MS_PER_MIN;
// A problem is opened when the window holds at least this many system
// failures, from at least this many different people.
const MIN_FAILURES = 3;
const MIN_PEOPLE = 2;
// ...or when EVERY payment in the window failed, whatever the reasons say:
// at least this many failures, from at least this many people, and not one
// payment went through. An outage can look like ordinary payer failures (every
// prompt "timed out" because the provider never sent it), and this is the net
// for that. The failures it adds are marked "unclear", not "system".
const ALL_FAIL_MIN_FAILURES = 6;
const ALL_FAIL_MIN_PEOPLE = 3;
// The most people one problem records (a sanity cap; the read is capped too).
const MAX_AFFECTED = 500;
// The most payments one run reads.
const SCAN_LIMIT = 1000;

const FAILED_STATUSES = ["failed"];
const PAID_STATUSES = ["successful", "confirmed"];

// Reasons that are the payer's, not ours. Matched case-insensitively against
// the provider's reason / our recorded failureReason.
const USER_REASON_RES = [
  /insufficient/,
  /not enough (money|funds|balance)/,
  /low balance/,
  /\bpin\b/,
  /wrong (code|otp)/,
  /invalid[- ](otp|code)/,
  /\botp\b/,
  /cancel/,
  /declined by (the )?(user|customer|payer|subscriber)/,
  /(user|customer|payer|subscriber) declined/,
  /rejected by (the )?(user|customer|payer|subscriber)/,
  /(prompt|request|transaction|session|otp|code) (has )?expired/,
  /(transaction|prompt|request) timed? ?out/,
  /did not (approve|respond|confirm)/,
  /not approved by/,
  /no response from (the )?(user|customer|payer|subscriber)/,
  /invalid (phone|mobile|msisdn|wallet)/,
  /(daily|transaction|wallet) limit/,
  /wallet (is )?(locked|suspended|blocked|inactive)/,
];
function toMillis(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : null;
}

/** The reason text recorded on a payment, one line, at most 160 characters. */
function failureReasonOf(payment) {
  const p = payment && typeof payment === "object" ? payment : {};
  const raw = p.failureReason || p.reasonForFailure || p.lencoMessage || "";
  return String(raw).replace(/\s+/g, " ").trim().slice(0, 160);
}

/**
 * Whose failure was this?
 * @param {object} payment payments/{id}
 * @return {'user'|'system'}
 */
function classifyFailure(payment) {
  const reason = failureReasonOf(payment).toLowerCase();
  if (reason && USER_REASON_RES.some((re) => re.test(reason))) return "user";
  return "system";
}

/**
 * Sort the payments one run read into what matters here.
 *
 * @param {Array<{id: string, data: object}>} payments
 * @param {object} opts
 * @param {number} opts.nowMs
 * @param {number} [opts.ignoreBeforeMs] failures created before this are not counted
 * @return {{systemFailures: object[], userFailures: object[], paid: number}}
 *   each failure: {paymentId, uid, createdAtMs, reason, planName, amountZMW, cause}
 *   cause is "system" for systemFailures and "unclear" for userFailures
 */
function sortPayments(payments, {nowMs, ignoreBeforeMs = 0} = {}) {
  const since = Math.max(nowMs - LOOKBACK_MS, Number(ignoreBeforeMs) || 0);
  const systemFailures = [];
  const userFailures = [];
  let paid = 0;
  for (const row of Array.isArray(payments) ? payments : []) {
    const p = row && row.data && typeof row.data === "object" ? row.data : null;
    if (!p) continue;
    const createdAtMs = toMillis(p.createdAt);
    if (createdAtMs === null || createdAtMs < since || createdAtMs > nowMs + 5 * MS_PER_MIN) continue;
    const status = String(p.status || "");
    if (PAID_STATUSES.includes(status)) {
      // Access an admin gave by hand did not go through the payment company,
      // so it says nothing about whether payments are working.
      if (p.provider !== "manual_grant") paid += 1;
      continue;
    }
    if (!FAILED_STATUSES.includes(status)) continue;
    // Play Billing and other providers have their own failure shapes; this
    // first version watches Lenco (mobile money and card) only.
    if (p.provider && p.provider !== "lenco") continue;
    const uid = typeof p.userId === "string" && p.userId ? p.userId : null;
    if (!uid) continue;
    const failure = {
      paymentId: String(row.id),
      uid,
      createdAtMs,
      reason: failureReasonOf(p),
      planName: typeof p.planName === "string" ? p.planName.slice(0, 60) : "",
      amountZMW: Number.isFinite(Number(p.amountZMW)) ? Number(p.amountZMW) : null,
    };
    if (classifyFailure(p) === "user") userFailures.push({...failure, cause: "unclear"});
    else systemFailures.push({...failure, cause: "system"});
  }
  const byTime = (a, b) => a.createdAtMs - b.createdAtMs;
  systemFailures.sort(byTime);
  userFailures.sort(byTime);
  return {systemFailures, userFailures, paid};
}

/** Different people in a list of failures. */
function peopleIn(failures) {
  return new Set((failures || []).map((f) => f.uid)).size;
}

/**
 * Do the failures in the window add up to a problem, and which of them
 * belong to it?
 *
 * @param {{systemFailures: object[], userFailures: object[], paid: number}} sorted from sortPayments
 * @return {{open: boolean, rule: string|null, failures: object[], people: number}}
 *   failures: the ones to record on the problem (empty when open is false)
 */
function decideOpening(sorted) {
  const sys = (sorted && sorted.systemFailures) || [];
  const usr = (sorted && sorted.userFailures) || [];
  const paid = Number((sorted && sorted.paid) || 0);
  if (sys.length >= MIN_FAILURES && peopleIn(sys) >= MIN_PEOPLE) {
    return {open: true, rule: "system-failures", failures: sys, people: peopleIn(sys)};
  }
  const all = [...sys, ...usr].sort((a, b) => a.createdAtMs - b.createdAtMs);
  if (paid === 0 && all.length >= ALL_FAIL_MIN_FAILURES && peopleIn(all) >= ALL_FAIL_MIN_PEOPLE) {
    return {open: true, rule: "nothing-went-through", failures: all, people: peopleIn(all)};
  }
  return {open: false, rule: null, failures: [], people: 0};
}

/**
 * While a problem is open, which new failures join it? System failures
 * always; the "unclear" ones only while nothing at all is going through
 * (the same test that can open a problem).
 */
function failuresToAttach(sorted) {
  const sys = (sorted && sorted.systemFailures) || [];
  const usr = (sorted && sorted.userFailures) || [];
  const paid = Number((sorted && sorted.paid) || 0);
  if (paid === 0 && sys.length + usr.length >= ALL_FAIL_MIN_FAILURES &&
      peopleIn([...sys, ...usr]) >= ALL_FAIL_MIN_PEOPLE) {
    return [...sys, ...usr].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }
  return sys;
}

/**
 * Group failures by person, oldest failure first, for the problem's record.
 * @param {object[]} systemFailures
 * @return {Map<string, {uid, paymentIds: string[], firstFailedAtMs, lastFailedAtMs, reason, planName, cause}>}
 */
function groupByPerson(systemFailures) {
  const out = new Map();
  for (const f of systemFailures || []) {
    const cur = out.get(f.uid);
    if (!cur) {
      out.set(f.uid, {uid: f.uid, paymentIds: [f.paymentId], firstFailedAtMs: f.createdAtMs,
        lastFailedAtMs: f.createdAtMs, reason: f.reason, planName: f.planName, cause: f.cause || "system"});
      continue;
    }
    if (f.cause === "system") cur.cause = "system";
    if (!cur.paymentIds.includes(f.paymentId)) cur.paymentIds.push(f.paymentId);
    cur.firstFailedAtMs = Math.min(cur.firstFailedAtMs, f.createdAtMs);
    if (f.createdAtMs >= cur.lastFailedAtMs) {
      cur.lastFailedAtMs = f.createdAtMs;
      if (f.reason) cur.reason = f.reason;
      if (f.planName) cur.planName = f.planName;
    }
  }
  return out;
}

/** The incident's id: payments_YYYYMMDD-HHMM (UTC) of when it was opened. */
function incidentIdFor(nowMs) {
  const iso = new Date(nowMs).toISOString();
  return `payments_${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 16).replace(":", "")}`;
}

/** The few different reasons seen, most common first, for the alert. */
function topReasons(systemFailures, max = 3) {
  const counts = new Map();
  for (const f of systemFailures || []) {
    const r = f.reason || "(no reason given)";
    counts.set(r, (counts.get(r) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([reason, count]) => ({reason, count}));
}

/** "14 December 2026" in Lusaka time (UTC+2, no DST). */
function lusakaDayLabel(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 2 * 60 * 60 * 1000);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Who gets a "sorry, it is fixed now" email. Someone who has paid
 * successfully since their failure got through already, so they are left
 * out rather than told to try again.
 *
 * @param {object[]} affected rows of opsIncidents/{id}/affected
 * @param {Map<string, number>} lastPaidAtMs uid -> newest successful payment's createdAt ms
 * @return {{toEmail: object[], paidSince: string[]}}
 */
function whoToEmail(affected, lastPaidAtMs = new Map()) {
  const toEmail = [];
  const paidSince = [];
  for (const a of affected || []) {
    if (!a || !a.uid) continue;
    const paidAt = lastPaidAtMs.get(a.uid);
    const failedAt = toMillis(a.lastFailedAt) ?? a.lastFailedAtMs ?? null;
    if (Number.isFinite(paidAt) && Number.isFinite(failedAt) && paidAt >= failedAt) {
      paidSince.push(a.uid);
      continue;
    }
    toEmail.push({uid: a.uid, failedOn: lusakaDayLabel(failedAt), planName: a.planName || ""});
  }
  return {toEmail, paidSince};
}

/**
 * The opsIncidents statuses and which moves an admin may make.
 *   open      → fixed | dismissed
 *   fixed     → (final)
 *   dismissed → (final)
 */
const STATUSES = ["open", "fixed", "dismissed"];

function canClose(incident, action) {
  if (!incident || typeof incident !== "object") return {ok: false, reason: "not-found"};
  if (action !== "fixed" && action !== "dismissed") return {ok: false, reason: "bad-action"};
  if (incident.status !== "open") return {ok: false, reason: `already-${incident.status || "closed"}`};
  return {ok: true};
}

module.exports = {
  LOOKBACK_MS,
  MIN_FAILURES,
  MIN_PEOPLE,
  ALL_FAIL_MIN_FAILURES,
  ALL_FAIL_MIN_PEOPLE,
  MAX_AFFECTED,
  SCAN_LIMIT,
  STATUSES,
  toMillis,
  failureReasonOf,
  classifyFailure,
  sortPayments,
  peopleIn,
  decideOpening,
  failuresToAttach,
  groupByPerson,
  incidentIdFor,
  topReasons,
  lusakaDayLabel,
  whoToEmail,
  canClose,
};
