"use strict";

/**
 * npm run test:plan-ending-reminder
 *
 * The "your plan is ending" emails: which day sends which step, who is
 * skipped, who the email goes to, the wording, and — through the runner with
 * a fake Firestore and a fake mailer — that each step goes once and only
 * after a successful send. No real email is sent.
 */

const assert = require("node:assert");
const {
  STEP, planEndingStep, resolvePlanEndingReminders, buildPlanEndingEmail, reminderQueryWindow,
} = require("./planEndingReminderCore");
const {runPlanEndingReminderEmails} = require("./planEndingEmails");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

const H = 60 * 60 * 1000;
const D = 24 * H;
// 2026-12-14 08:00 in Lusaka (06:00 UTC).
const NOW = Date.UTC(2026, 11, 14, 6, 0);
// A plan ending at 10:00 Lusaka (08:00 UTC) on day N from now.
const endsOn = (days, hourUtc = 8) => Date.UTC(2026, 11, 14 + days, hourUtc, 0);
const ts = (ms) => ({toMillis: () => ms, toDate: () => new Date(ms)});

// ── planEndingStep ────────────────────────────────────────────────────────
ok("4 days out → nothing", planEndingStep(endsOn(4), NOW) === null);
ok("3 days out → d3", planEndingStep(endsOn(3), NOW).step === STEP.D3);
ok("2 days out → d3 (catch-up for a missed run)", planEndingStep(endsOn(2), NOW).step === STEP.D3);
ok("2 days out keeps the real day count", planEndingStep(endsOn(2), NOW).daysLeft === 2);
ok("tomorrow → d1", planEndingStep(endsOn(1), NOW).step === STEP.D1);
ok("later today → d0", planEndingStep(endsOn(0), NOW).step === STEP.D0);
ok("earlier today (already ended) → d0", planEndingStep(endsOn(0, 3), NOW).step === STEP.D0);
ok("yesterday → nothing", planEndingStep(endsOn(-1), NOW) === null);
// 23:30 Lusaka on day 1 is 21:30 UTC — still "tomorrow" on Zambia's calendar.
ok("late evening tomorrow, Lusaka calendar → d1",
    planEndingStep(Date.UTC(2026, 11, 15, 21, 30), NOW).step === STEP.D1);
// 00:30 Lusaka on day 2 is 22:30 UTC the day before — Zambia says 2 days.
ok("just after midnight Lusaka → counted on Zambia's day",
    planEndingStep(Date.UTC(2026, 11, 15, 22, 30), NOW).daysLeft === 2);

const win = reminderQueryWindow(NOW);
ok("window starts at Lusaka midnight today", win.fromMs === Date.UTC(2026, 11, 13, 22, 0));
ok("window ends at Lusaka midnight after day 3", win.toMs === Date.UTC(2026, 11, 17, 22, 0));

// ── resolvePlanEndingReminders ────────────────────────────────────────────
const learner = (extra = {}) => ({
  role: "learner", premium: true, subscriptionPlan: "monthly",
  subscriptionExpiry: ts(endsOn(3)), email: "learner@example.com", ...extra,
});
const teacher = (extra = {}) => ({
  role: "teacher", teacherPlan: "pro", teacherPlanExpiresAt: ts(endsOn(1)),
  email: "teacher@example.com", ...extra,
});

let r = resolvePlanEndingReminders({uid: "u1", data: learner(), nowMs: NOW});
ok("learner 3 days out → one d3 reminder", r.length === 1 && r[0].kind === "learner" && r[0].step === STEP.D3);
ok("learner reminder goes to the learner", r[0].recipientUid === "u1" && r[0].guardianRouted === false);
ok("key names kind, Lusaka end day and step", r[0].key === "learner_20261217_d3");

ok("already sent → skipped",
    resolvePlanEndingReminders({uid: "u1", data: learner({planEndingRemindersSent: {learner_20261217_d3: ts(NOW)}}), nowMs: NOW}).length === 0);
ok("a renewed plan (new end day) is reminded again",
    resolvePlanEndingReminders({uid: "u1", data: learner({
      subscriptionExpiry: ts(endsOn(3)),
      planEndingRemindersSent: {learner_20261117_d3: ts(NOW - 30 * D)},
    }), nowMs: NOW}).length === 1);
ok("not premium → nothing",
    resolvePlanEndingReminders({uid: "u1", data: learner({premium: false}), nowMs: NOW}).length === 0);
ok("day pass → nothing",
    resolvePlanEndingReminders({uid: "u1", data: learner({subscriptionPlan: "day_pass"}), nowMs: NOW}).length === 0);
ok("cancelled at period end → nothing",
    resolvePlanEndingReminders({uid: "u1", data: learner({cancelAtPeriodEnd: true}), nowMs: NOW}).length === 0);
ok("Google Play auto-renewing → nothing",
    resolvePlanEndingReminders({uid: "u1", data: learner({googlePlayAutoRenewing: true}), nowMs: NOW}).length === 0);
ok("Google Play with auto-renew OFF → reminded",
    resolvePlanEndingReminders({uid: "u1", data: learner({googlePlayAutoRenewing: false}), nowMs: NOW}).length === 1);
ok("admin → nothing",
    resolvePlanEndingReminders({uid: "u1", data: learner({role: "admin"}), nowMs: NOW}).length === 0);

r = resolvePlanEndingReminders({uid: "kid", data: learner({subscriptionGrantedByGuardian: "mum"}), nowMs: NOW});
ok("guardian-funded plan → reminder routed to the guardian",
    r.length === 1 && r[0].recipientUid === "mum" && r[0].guardianRouted === true);

r = resolvePlanEndingReminders({uid: "t1", data: teacher(), nowMs: NOW});
ok("teacher Pro ending tomorrow → d1", r.length === 1 && r[0].kind === "teacher" && r[0].step === STEP.D1);
ok("teacher trial → nothing (it has its own email)",
    resolvePlanEndingReminders({uid: "t1", data: teacher({teacherPlan: "trial"}), nowMs: NOW}).length === 0);
ok("teacher on Free → nothing",
    resolvePlanEndingReminders({uid: "t1", data: teacher({teacherPlan: "free"}), nowMs: NOW}).length === 0);

// ── buildPlanEndingEmail ──────────────────────────────────────────────────
let e = buildPlanEndingEmail({kind: "teacher", step: STEP.D3, daysLeft: 3, expiryMs: endsOn(3),
  nowMs: NOW, recipientName: "Mary Banda", teacherTier: "pro"});
ok("teacher d3 subject", e.subject === "Your ZedExams Pro plan ends in 3 days");
ok("greets by first name", e.text.startsWith("Hi Mary,"));
ok("gives the end date and time in Lusaka", e.text.includes("It ends on Thursday 17 December at 10:00."));
ok("teacher benefit line", e.text.includes("schemes of work, lesson plans and tests"));
ok("teacher renew link", e.text.split("\n").includes("Renew now: https://zedexams.com/teacher/subscription"));

e = buildPlanEndingEmail({kind: "learner", step: STEP.D1, daysLeft: 1, expiryMs: endsOn(1), nowMs: NOW});
ok("learner d1 subject", e.subject === "Your ZedExams Pro plan ends tomorrow");
ok("no name → Hi there", e.text.startsWith("Hi there,"));
ok("learner renew link", e.text.split("\n").includes("Renew now: https://zedexams.com/my-subscription"));

e = buildPlanEndingEmail({kind: "learner", step: STEP.D0, daysLeft: 0, expiryMs: endsOn(0, 3), nowMs: NOW});
ok("d0 after the hour → ended today", e.subject === "Your ZedExams Pro plan ended today" &&
    e.text.includes("It ended today"));
e = buildPlanEndingEmail({kind: "learner", step: STEP.D0, daysLeft: 0, expiryMs: endsOn(0), nowMs: NOW});
ok("d0 before the hour → ends today", e.subject === "Your ZedExams Pro plan ends today");

e = buildPlanEndingEmail({kind: "learner", guardianRouted: true, step: STEP.D1, daysLeft: 1,
  expiryMs: endsOn(1), nowMs: NOW, recipientName: "Ruth", childName: "Chanda Mwale"});
ok("guardian subject names the child", e.subject === "Chanda's ZedExams plan ends tomorrow");
ok("guardian body speaks of their child", e.text.includes("keep their full quizzes"));

e = buildPlanEndingEmail({kind: "learner", step: STEP.D1, daysLeft: 1, expiryMs: endsOn(1),
  nowMs: NOW, recipientName: "<b>Bo</b>"});
ok("html escapes the name", e.html.includes("&lt;b&gt;Bo&lt;/b&gt;") && !e.html.includes("<b>Bo"));

// ── runner, with a fake Firestore and a fake mailer ───────────────────────
function fakeDb(users) {
  const updates = [];
  const tsCls = {fromMillis: (ms) => ({ms})};
  function query(field, filters = [], startAfterId = null) {
    return {
      where: (f, op, v) => query(field || f, [...filters, {f, op, v}], startAfterId),
      orderBy: () => query(field, filters, startAfterId),
      limit: () => query(field, filters, startAfterId),
      startAfter: (doc) => query(field, filters, doc.id),
      get: async () => {
        let docs = Object.entries(users).filter(([, d]) => filters.every(({f, op, v}) => {
          const val = d[f] && d[f].toMillis ? d[f].toMillis() : null;
          if (val == null) return false;
          return op === ">=" ? val >= v.ms : op === "<" ? val < v.ms : false;
        }));
        if (startAfterId) docs = [];
        const snaps = docs.map(([id, d]) => ({
          id, data: () => d,
          ref: {update: async (patch) => {
            updates.push({id, patch});
          }},
        }));
        return {empty: snaps.length === 0, size: snaps.length, docs: snaps};
      },
    };
  }
  return {
    updates,
    Timestamp: tsCls,
    FieldValue: {serverTimestamp: () => "SERVER_TS"},
    collection: () => ({
      where: (f, op, v) => query(f, [{f, op, v}]),
      doc: (id) => ({get: async () => ({exists: Boolean(users[id]), data: () => users[id]})}),
    }),
  };
}

(async () => {
  const users = {
    l1: learner(),
    l2: learner({notificationPrefs: {channels: {email: false}}}),
    kid: learner({subscriptionGrantedByGuardian: "mum", firstName: "Chanda", email: "kid@example.com"}),
    mum: {role: "guardian", email: "mum@example.com", displayName: "Ruth"},
    t1: teacher(),
    far: learner({subscriptionExpiry: ts(endsOn(10))}),
  };
  const db = fakeDb(users);
  const sent = [];
  const transporter = {sendMail: async (m) => {
    sent.push(m);
  }};

  const summary = await runPlanEndingReminderEmails({
    now: new Date(NOW), db, Timestamp: db.Timestamp, FieldValue: db.FieldValue, transporter,
    senderEmail: "support@zedexams.com",
  });
  const to = sent.map((m) => m.to).sort();
  ok("emails go to learner, guardian and teacher only",
      JSON.stringify(to) === JSON.stringify(["learner@example.com", "mum@example.com", "teacher@example.com"]));
  ok("email turned off in settings → skipped", summary.skipped === 1);
  ok("the child is not emailed", !to.includes("kid@example.com"));
  ok("summary counts sends", summary.sent === 3 && summary.failed === 0);
  ok("each send is stamped on the expiring account",
      db.updates.length === 3 &&
      db.updates.some((u) => u.id === "kid" && u.patch["planEndingRemindersSent.learner_20261217_d3"] === "SERVER_TS"));

  // A failed send is not stamped, so the next run tries again.
  const db2 = fakeDb({l1: learner()});
  const s2 = await runPlanEndingReminderEmails({
    now: new Date(NOW), db: db2, Timestamp: db2.Timestamp, FieldValue: db2.FieldValue,
    transporter: {sendMail: async () => {
      throw new Error("smtp down");
    }},
  });
  ok("failed send → counted, not stamped", s2.failed === 1 && db2.updates.length === 0);

  console.log(`planEndingReminderCore: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
