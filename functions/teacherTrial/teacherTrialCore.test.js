"use strict";

/**
 * teacherTrialCore — pins the two decisions the free teacher trial rests on:
 * who gets granted one (once, on signup) and who gets the one "ends soon"
 * reminder email.
 *
 * Run: node functions/teacherTrial/teacherTrialCore.test.js
 */

const assert = require("node:assert");
const {
  REMINDER_WINDOW_HOURS,
  resolveTeacherTrialGrant,
  schoolTrialKey,
  isTrialLastDayReminderDue,
  buildTrialLastDayEmail,
  isTrialReminderDue,
  trialReminderQueryWindow,
  daysRemaining,
  buildTrialReminderEmail,
  EXISTING_TEACHER_OFFER_SOURCE,
  TEACHER_TRIAL_OFFER_STATUS,
  resolveExistingTeacherTrialEligibility,
  resolveExistingTeacherTrialActivation,
  resolveTeacherTrialOfferBackfillDecision,
  buildStarterEmail,
  isDatedTrialRunning,
  isStarterRunning,
} = require("./teacherTrialCore");
const {STARTER_KIND, STARTER_DOWNLOAD_DAYS} = require("../teacherTools/teacherPlans");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

console.log("teacherTrialCore");

const NOW = new Date("2026-09-03T09:00:00Z");
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;

// ── resolveTeacherTrialGrant ────────────────────────────────────────────
test("a brand-new teacher with no plan is offered the Free starter, with no end date", () => {
  const grant = resolveTeacherTrialGrant({role: "teacher"}, NOW);
  assert.ok(grant);
  assert.strictEqual(grant.teacherPlan, "trial");
  assert.strictEqual(grant.teacherTrialKind, STARTER_KIND);
  assert.ok(!("teacherTrialEndsAtMs" in grant));
});

test("learners, parents and admins are never granted a teacher trial", () => {
  assert.strictEqual(resolveTeacherTrialGrant({role: "learner"}, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant({role: "parent"}, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant({role: "admin"}, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant({role: "superAdmin"}, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant({}, NOW), null);
});

test("a teacher document that already carries a teacherPlan is never re-granted", () => {
  // The idempotency guard — a repair/retry must never overwrite a plan a
  // payment (or an earlier grant) already set.
  assert.strictEqual(resolveTeacherTrialGrant({role: "teacher", teacherPlan: "pro"}, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant({role: "teacher", teacherPlan: "free"}, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant({role: "teacher", teacherPlan: "trial"}, NOW), null);
});

test("malformed input never throws", () => {
  assert.strictEqual(resolveTeacherTrialGrant(null, NOW), null);
  assert.strictEqual(resolveTeacherTrialGrant(undefined, NOW), null);
});

// ── isTrialReminderDue ──────────────────────────────────────────────────
test("due when the end falls inside the reminder window and nothing sent yet", () => {
  const endsAtMs = NOW.getTime() + 10 * MS_PER_HOUR; // well inside 48h
  assert.strictEqual(
      isTrialReminderDue({teacherPlan: "trial", teacherTrialEndsAtMs: endsAtMs}, NOW),
      true,
  );
});

test("not due yet when the end is beyond the reminder window", () => {
  const endsAtMs = NOW.getTime() + (REMINDER_WINDOW_HOURS + 1) * MS_PER_HOUR;
  assert.strictEqual(
      isTrialReminderDue({teacherPlan: "trial", teacherTrialEndsAtMs: endsAtMs}, NOW),
      false,
  );
});

test("not due once already ended — a missed window is not backfilled", () => {
  const endsAtMs = NOW.getTime() - MS_PER_HOUR;
  assert.strictEqual(
      isTrialReminderDue({teacherPlan: "trial", teacherTrialEndsAtMs: endsAtMs}, NOW),
      false,
  );
});

test("not due once a reminder has already been sent", () => {
  const endsAtMs = NOW.getTime() + 10 * MS_PER_HOUR;
  assert.strictEqual(
      isTrialReminderDue({
        teacherPlan: "trial",
        teacherTrialEndsAtMs: endsAtMs,
        teacherTrialReminderSentAtMs: NOW.getTime() - MS_PER_DAY,
      }, NOW),
      false,
  );
});

test("not due for a converted or lapsed-to-free account (teacherPlan no longer 'trial')", () => {
  const endsAtMs = NOW.getTime() + 10 * MS_PER_HOUR;
  assert.strictEqual(isTrialReminderDue({teacherPlan: "pro", teacherTrialEndsAtMs: endsAtMs}, NOW), false);
  assert.strictEqual(isTrialReminderDue({teacherPlan: "free", teacherTrialEndsAtMs: endsAtMs}, NOW), false);
});

test("not due with no recorded end at all", () => {
  assert.strictEqual(isTrialReminderDue({teacherPlan: "trial"}, NOW), false);
});

test("malformed input never throws", () => {
  assert.strictEqual(isTrialReminderDue(null, NOW), false);
  assert.strictEqual(isTrialReminderDue(undefined, NOW), false);
});

// ── daysRemaining / buildTrialReminderEmail ─────────────────────────────
test("daysRemaining floors at 1 and rounds up", () => {
  assert.strictEqual(daysRemaining(NOW.getTime() + 1 * MS_PER_HOUR, NOW), 1);
  assert.strictEqual(daysRemaining(NOW.getTime() + 25 * MS_PER_HOUR, NOW), 2);
  assert.strictEqual(daysRemaining(NOW.getTime() - MS_PER_HOUR, NOW), 1); // never 0 or negative
});

test("the reminder email says 'tomorrow' at 1 day and names the number otherwise", () => {
  const soon = buildTrialReminderEmail({displayName: "Mwansa", endsAtMs: NOW.getTime() + 10 * MS_PER_HOUR, now: NOW});
  assert.match(soon.subject, /tomorrow/i);
  assert.match(soon.text, /tomorrow/);
  assert.match(soon.html, /tomorrow/);

  const twoDays = buildTrialReminderEmail({displayName: "Mwansa", endsAtMs: NOW.getTime() + 40 * MS_PER_HOUR, now: NOW});
  assert.match(twoDays.subject, /2 days/);
});

test("a blank display name falls back to a friendly greeting, never 'Hi ,'", () => {
  const email = buildTrialReminderEmail({displayName: "", endsAtMs: NOW.getTime() + 10 * MS_PER_HOUR, now: NOW});
  assert.doesNotMatch(email.text, /Hi ,/);
  assert.match(email.text, /Hi there,/);
});

test("the email HTML escapes the display name (never raw markup from a user-chosen name)", () => {
  const email = buildTrialReminderEmail({
    displayName: '<script>alert(1)</script>',
    endsAtMs: NOW.getTime() + 10 * MS_PER_HOUR,
    now: NOW,
  });
  assert.ok(!email.html.includes("<script>"));
});

// ── resolveExistingTeacherTrialEligibility ─────────────────────────────
console.log("\nresolveExistingTeacherTrialEligibility");

test("a free-plan teacher who never had a trial or paid plan is eligible", () => {
  assert.deepStrictEqual(
      resolveExistingTeacherTrialEligibility({role: "teacher"}, NOW),
      {eligible: true},
  );
  assert.deepStrictEqual(
      resolveExistingTeacherTrialEligibility({role: "teacher", teacherPlan: "free"}, NOW),
      {eligible: true},
  );
});

test("learners, parents and admins are never eligible", () => {
  assert.strictEqual(resolveExistingTeacherTrialEligibility({role: "learner"}, NOW).eligible, false);
  assert.strictEqual(resolveExistingTeacherTrialEligibility({role: "parent"}, NOW).eligible, false);
  assert.strictEqual(resolveExistingTeacherTrialEligibility({role: "admin"}, NOW).eligible, false);
});

test("a teacher who has had the Free starter never gets a second one", () => {
  const used = {
    role: "teacher", teacherPlan: "trial", teacherTrialKind: STARTER_KIND,
    teacherTrialStartedAt: {toDate: () => new Date(NOW.getTime() - 90 * MS_PER_DAY)},
    teacherTrialEndsAt: {toDate: () => new Date(NOW.getTime() - 60 * MS_PER_DAY)},
  };
  for (const user of [used, {...used, teacherPlan: "free"}, {...used, teacherPlan: null}]) {
    const res = resolveExistingTeacherTrialEligibility(user, NOW);
    assert.strictEqual(res.eligible, false);
    assert.strictEqual(res.reason, "trial-already-used");
  }
});

test("a teacher whose old 3-day trial is over may take the starter once", () => {
  const past = {
    role: "teacher", teacherPlan: "trial",
    teacherTrialStartedAt: {toDate: () => new Date(NOW.getTime() - 10 * MS_PER_DAY)},
    teacherTrialEndsAt: {toDate: () => new Date(NOW.getTime() - 7 * MS_PER_DAY)},
  };
  assert.deepStrictEqual(resolveExistingTeacherTrialEligibility(past, NOW), {eligible: true});
  assert.strictEqual(resolveExistingTeacherTrialActivation(past, NOW).outcome, "granted");
});

test("an old 3-day trial still inside its dates is left to run", () => {
  const live = {
    role: "teacher", teacherPlan: "trial",
    teacherTrialEndsAt: {toDate: () => new Date(NOW.getTime() + MS_PER_DAY)},
  };
  assert.strictEqual(isDatedTrialRunning(live, NOW), true);
  assert.strictEqual(isStarterRunning(live, NOW), false);
  assert.strictEqual(resolveExistingTeacherTrialEligibility(live, NOW).reason, "trial-running");
  const res = resolveExistingTeacherTrialActivation(live, NOW);
  assert.strictEqual(res.outcome, "already-active");
  assert.strictEqual(res.teacherTrialKind, null);
});

test("a starter runs with no end date, then until its downloads close", () => {
  const open = {role: "teacher", teacherPlan: "trial", teacherTrialKind: STARTER_KIND, teacherTrialEndsAt: null};
  const at = (days) => ({...open, teacherTrialEndsAt: {toDate: () => new Date(NOW.getTime() + days * MS_PER_DAY)}});
  assert.strictEqual(isStarterRunning(open, NOW), true);
  assert.strictEqual(isStarterRunning(at(3), NOW), true);
  assert.strictEqual(isStarterRunning(at(-1), NOW), false);
  assert.strictEqual(isStarterRunning({...open, teacherPlan: "pro"}, NOW), false);
});

test("a teacher who has ever paid (teacherPlanActivatedAt set) is ineligible, even if lapsed to free", () => {
  const lapsedPaid = {
    role: "teacher",
    teacherPlan: "free",
    teacherPlanActivatedAt: {toDate: () => new Date(NOW.getTime() - 90 * MS_PER_DAY)},
  };
  const res = resolveExistingTeacherTrialEligibility(lapsedPaid, NOW);
  assert.strictEqual(res.eligible, false);
  assert.strictEqual(res.reason, "previously-paid");
});

test("a teacher on an active paid plan is ineligible", () => {
  const activePaid = {
    role: "teacher",
    teacherPlan: "pro",
    teacherPlanExpiresAt: {toDate: () => new Date(NOW.getTime() + 10 * MS_PER_DAY)},
  };
  const res = resolveExistingTeacherTrialEligibility(activePaid, NOW);
  assert.strictEqual(res.eligible, false);
  assert.strictEqual(res.reason, "active-paid-plan");
});

test("malformed input never throws", () => {
  assert.strictEqual(resolveExistingTeacherTrialEligibility(null, NOW).eligible, false);
  assert.strictEqual(resolveExistingTeacherTrialEligibility(undefined, NOW).eligible, false);
});

// ── resolveExistingTeacherTrialActivation ──────────────────────────────
console.log("\nresolveExistingTeacherTrialActivation");

test("grants an eligible teacher the Free starter, with no end date", () => {
  const res = resolveExistingTeacherTrialActivation({role: "teacher"}, NOW);
  assert.strictEqual(res.outcome, "granted");
  assert.strictEqual(res.teacherTrialKind, STARTER_KIND);
  assert.strictEqual(res.teacherTrialEndsAtMs, null);
  assert.strictEqual(res.preserveOfferedAt, null);
});

test("preserves a prior offer's offeredAt rather than restamping it", () => {
  const offeredAt = {toDate: () => new Date(NOW.getTime() - 5 * MS_PER_DAY)};
  const res = resolveExistingTeacherTrialActivation({
    role: "teacher",
    teacherTrialOffer: {status: TEACHER_TRIAL_OFFER_STATUS.AVAILABLE, offeredAt, source: EXISTING_TEACHER_OFFER_SOURCE},
  }, NOW);
  assert.strictEqual(res.outcome, "granted");
  assert.strictEqual(res.preserveOfferedAt, offeredAt);
});

test("an ineligible teacher is refused, never silently granted", () => {
  const res = resolveExistingTeacherTrialActivation({role: "learner"}, NOW);
  assert.strictEqual(res.outcome, "ineligible");
  assert.strictEqual(res.reason, "not-a-teacher");
});

test("idempotent: a doc already granted by THIS offer returns 'already-active' with the same expiry, never re-deciding", () => {
  const endsAt = {toMillis: () => NOW.getTime() + 3 * MS_PER_DAY};
  const alreadyGranted = {
    role: "teacher",
    teacherPlan: "trial",
    teacherTrialEndsAt: endsAt,
    teacherTrialStartedAt: {toDate: () => new Date(NOW.getTime() - 4 * MS_PER_DAY)},
    teacherTrialOffer: {status: TEACHER_TRIAL_OFFER_STATUS.ACTIVE, source: EXISTING_TEACHER_OFFER_SOURCE},
  };
  const res = resolveExistingTeacherTrialActivation(alreadyGranted, NOW);
  assert.strictEqual(res.outcome, "already-active");
  assert.strictEqual(res.teacherTrialEndsAtMs, NOW.getTime() + 3 * MS_PER_DAY);
});

test("repeated calls on the SAME starting doc always agree (concurrency safety at the decision level)", () => {
  const fresh = {role: "teacher"};
  const first = resolveExistingTeacherTrialActivation(fresh, NOW);
  const second = resolveExistingTeacherTrialActivation(fresh, NOW);
  assert.strictEqual(first.outcome, "granted");
  assert.strictEqual(second.outcome, "granted");
  assert.strictEqual(first.teacherTrialEndsAtMs, second.teacherTrialEndsAtMs);
});

// ── resolveTeacherTrialOfferBackfillDecision ───────────────────────────
console.log("\nresolveTeacherTrialOfferBackfillDecision");

test("an eligible existing teacher is marked eligible", () => {
  assert.deepStrictEqual(
      resolveTeacherTrialOfferBackfillDecision({role: "teacher"}, NOW),
      {decision: "eligible"},
  );
});

test("a teacher already carrying a teacherTrialOffer is skipped, never re-marked", () => {
  const res = resolveTeacherTrialOfferBackfillDecision({
    role: "teacher",
    teacherTrialOffer: {status: TEACHER_TRIAL_OFFER_STATUS.ACTIVE},
  }, NOW);
  assert.deepStrictEqual(res, {decision: "skip", reason: "already-marked"});
});

test("a non-teacher is skipped", () => {
  assert.strictEqual(resolveTeacherTrialOfferBackfillDecision({role: "learner"}, NOW).decision, "skip");
});

test("a teacher who already used the starter is marked ineligible, not skipped", () => {
  const res = resolveTeacherTrialOfferBackfillDecision({
    role: "teacher",
    teacherTrialKind: STARTER_KIND,
    teacherTrialStartedAt: {toDate: () => new Date(NOW.getTime() - MS_PER_DAY)},
  }, NOW);
  assert.strictEqual(res.decision, "ineligible");
  assert.strictEqual(res.reason, "trial-already-used");
});

test("an unrecognised teacherPlan value is reported ambiguous, never silently eligible", () => {
  const res = resolveTeacherTrialOfferBackfillDecision({role: "teacher", teacherPlan: "some-legacy-garbage"}, NOW);
  assert.strictEqual(res.decision, "ambiguous");
});

test("malformed input never throws", () => {
  assert.strictEqual(resolveTeacherTrialOfferBackfillDecision(null, NOW).decision, "skip");
});

test("trialReminderQueryWindow reads only trials ending inside the reminder window", () => {
  // The cron queries this range on teacherTrialEndsAt. It replaced
  // `teacherPlan == "trial"` + limit(500), which every EXPIRED trial also
  // matched (teacherPlan is never reset), so past 500 trial teachers the
  // newest ones stopped being reminded.
  const now = new Date(Date.UTC(2026, 10, 22, 8));
  const {fromMs, toMs} = trialReminderQueryWindow(now);
  assert.strictEqual(fromMs, now.getTime());
  assert.strictEqual(toMs - fromMs, STARTER_DOWNLOAD_DAYS * MS_PER_DAY);
  assert.ok(toMs - fromMs >= REMINDER_WINDOW_HOURS * MS_PER_HOUR);
  // A finished starter is due anywhere in the window; the edges match.
  const starter = {teacherPlan: "trial", teacherTrialKind: STARTER_KIND};
  const inside = {...starter, teacherTrialEndsAtMs: fromMs + 60 * 60 * 1000};
  const atEnd = {...starter, teacherTrialEndsAtMs: toMs};
  const past = {...starter, teacherTrialEndsAtMs: fromMs - 1};
  const beyond = {...starter, teacherTrialEndsAtMs: toMs + 1};
  // An old 3-day trial keeps its own, narrower window.
  assert.strictEqual(isTrialReminderDue({teacherPlan: "trial", teacherTrialEndsAtMs: toMs}, now), false);
  // Papers left: no end date, so no email.
  assert.strictEqual(isTrialReminderDue({...starter, teacherTrialEndsAtMs: null}, now), false);
  assert.strictEqual(isTrialReminderDue(inside, now), true);
  assert.strictEqual(isTrialReminderDue(atEnd, now), true);
  assert.strictEqual(isTrialReminderDue(past, now), false);
  assert.strictEqual(isTrialReminderDue(beyond, now), false);
});

// ── one trial per school ─────────────────────────────────────────────
test("schoolTrialKey matches the same school written different ways", () => {
  const k = schoolTrialKey("SANGA SECONDARY");
  assert.strictEqual(k, "sanga secondary");
  assert.strictEqual(schoolTrialKey("Sanga Secondary School."), k);
  assert.strictEqual(schoolTrialKey("  sanga   secondary  "), k);
  assert.notStrictEqual(schoolTrialKey("Sanga Primary School"), k);
});

test("schoolTrialKey gives no key for an empty or too-short school", () => {
  for (const v of ["", "  ", "School", "ab", null, undefined, 7]) {
    assert.strictEqual(schoolTrialKey(v), null, `input=${v}`);
  }
});

// ── the last-day email ───────────────────────────────────────────────
test("last-day email is due in the final 24h, once, after the first email", () => {
  const now = new Date("2026-12-16T08:00:00Z");
  const H = 60 * 60 * 1000;
  const base = {teacherPlan: "trial", teacherTrialEndsAtMs: now.getTime() + 2 * H,
    teacherTrialReminderSentAtMs: now.getTime() - 24 * H};
  assert.strictEqual(isTrialLastDayReminderDue(base, now), true);
  assert.strictEqual(isTrialLastDayReminderDue({...base, teacherTrialLastDayReminderSentAtMs: now.getTime() - H}, now), false);
  assert.strictEqual(isTrialLastDayReminderDue({...base, teacherTrialReminderSentAtMs: null}, now), false);
  assert.strictEqual(isTrialLastDayReminderDue({...base, teacherTrialReminderSentAtMs: now.getTime() - H}, now), false);
  assert.strictEqual(isTrialLastDayReminderDue({...base, teacherTrialEndsAtMs: now.getTime() + 30 * H}, now), false);
  assert.strictEqual(isTrialLastDayReminderDue({...base, teacherTrialEndsAtMs: now.getTime() - H}, now), false);
  assert.strictEqual(isTrialLastDayReminderDue({...base, teacherPlan: "pro"}, now), false);
});

test("last-day email names the end time in Zambia and the Pro price", () => {
  const {subject, text, html} = buildTrialLastDayEmail({displayName: "Ruth",
    endsAtMs: Date.parse("2026-12-16T09:05:00Z")});
  assert.strictEqual(subject, "Last day of your ZedExams trial");
  assert.ok(text.includes("11:05 on Wednesday 16 December"), text);
  assert.ok(/K59 a month/.test(text));
  assert.ok(html.includes("Hi Ruth"));
});

test("the starter's emails name the papers, the download date and what Pro gives", () => {
  const facts = {displayName: "Ruth <b>", endsAtMs: Date.parse("2026-12-16T09:05:00Z")};
  const first = buildStarterEmail(facts);
  assert.strictEqual(first.subject, "You've made all your free ZedExams papers");
  assert.ok(first.text.includes("the 2 lesson plans, 1 scheme of work and 1 test paper in your Free starter"), first.text);
  assert.ok(first.text.includes("until 11:05 on Wednesday 16 December (Zambia time)"), first.text);
  assert.ok(first.text.includes("stay in My Library"));
  assert.ok(first.text.includes("40 lesson plans, 6 schemes of work and 3 full test papers a month, for K59 a month"), first.text);
  assert.ok(!first.html.includes("<b>"));
  const last = buildStarterEmail({...facts, lastDay: true});
  assert.strictEqual(last.subject, "Last day to download your free ZedExams papers");
  for (const mail of [first, last]) assert.doesNotMatch(mail.text, /3-day|trial|month(ly)? allowance|Free allowance/i);
});

console.log(`\nteacherTrialCore: ${passed} tests passed`);
