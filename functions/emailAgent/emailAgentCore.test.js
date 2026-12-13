/**
 * Posta (email agent) — the pure decisions.
 *
 *   node functions/emailAgent/emailAgentCore.test.js
 */

const assert = require("node:assert/strict");
const core = require("./emailAgentCore");
const {unsubscribePage} = require("./unsubscribePage");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = new Date("2026-12-13T08:00:00Z");
const DAY = 86400000;
const daysAgo = (d) => new Date(NOW.getTime() - d * DAY);

const adultLearner = {role: "learner", email: "chanda@example.com", isMinor: false, displayName: "Chanda Mwale"};
const teacher = {role: "teacher", email: "t@example.com", displayName: "Mrs Banda"};

console.log("emailAgentCore");

test("an adult learner and a teacher with an address may be emailed", () => {
  assert.equal(core.checkRecipient(adultLearner, {kind: "welcome"}).ok, true);
  assert.equal(core.checkRecipient(teacher, {kind: "reminder"}).ok, true);
});

test("a minor needs a guardian's GRANTED consent", () => {
  const minor = {...adultLearner, isMinor: true};
  assert.equal(core.checkRecipient(minor, {kind: "welcome"}).reason, "minor-without-guardian-consent");
  for (const consentStatus of ["pending", "expired", "denied", "", undefined]) {
    assert.equal(core.checkRecipient({...minor, guardian: {consentStatus}}, {kind: "welcome"}).ok, false, String(consentStatus));
  }
  assert.equal(core.checkRecipient({...minor, guardian: {consentStatus: " granted"}}, {kind: "welcome"}).ok, true);
});

test("a learner with no isMinor flag is treated as a minor", () => {
  const {isMinor: _drop, ...noFlag} = adultLearner;
  assert.equal(core.checkRecipient(noFlag, {kind: "welcome"}).ok, false);
});

test("the user's own email switches are respected", () => {
  const off = {...teacher, notificationPrefs: {channels: {email: false}}};
  assert.equal(core.checkRecipient(off, {kind: "welcome"}).reason, "opted-out");
  const master = {...teacher, notificationPrefs: {master: false}};
  assert.equal(core.checkRecipient(master, {kind: "welcome"}).reason, "opted-out");
  const noLearning = {...adultLearner, notificationPrefs: {categories: {learning: false}}};
  assert.equal(core.checkRecipient(noLearning, {kind: "reminder"}).reason, "opted-out");
  assert.equal(core.checkRecipient(noLearning, {kind: "welcome"}).ok, true, "welcome is an announcement, not learning");
});

test("suspended, deleted, admins, and bad addresses are never emailed", () => {
  assert.equal(core.checkRecipient({...teacher, suspended: true}, {kind: "welcome"}).ok, false);
  assert.equal(core.checkRecipient({...teacher, status: "deleted"}, {kind: "welcome"}).ok, false);
  assert.equal(core.checkRecipient({...teacher, role: "admin"}, {kind: "welcome"}).ok, false);
  assert.equal(core.checkRecipient({...teacher, email: "not-an-email"}, {kind: "welcome"}).reason, "no-email");
  assert.equal(core.checkRecipient({...teacher, email: "a@b.com\nBcc: x@y.com"}, {kind: "welcome"}).reason, "no-email");
  assert.equal(core.checkRecipient(null, {kind: "welcome"}).ok, false);
});

test("welcome only in the first week; teacher reminder only 14–45 days in", () => {
  assert.equal(core.isWelcomeDue({createdAt: daysAgo(1)}, NOW), true);
  assert.equal(core.isWelcomeDue({createdAt: daysAgo(8)}, NOW), false);
  assert.equal(core.isWelcomeDue({}, NOW), false);
  assert.equal(core.isTeacherReminderDue({role: "teacher", createdAt: daysAgo(13)}, NOW), false);
  assert.equal(core.isTeacherReminderDue({role: "teacher", createdAt: daysAgo(20)}, NOW), true);
  assert.equal(core.isTeacherReminderDue({role: "teacher", createdAt: daysAgo(46)}, NOW), false);
  assert.equal(core.isTeacherReminderDue({role: "learner", createdAt: daysAgo(20)}, NOW), false);
});

test("draft ids make drafting idempotent", () => {
  assert.equal(core.draftIdFor({kind: "welcome", role: "learner", uid: "abc"}), "welcome_abc");
  assert.equal(core.draftIdFor({kind: "reminder", role: "teacher", uid: "abc"}), "reminder_teacher_abc");
  assert.equal(core.draftIdFor({kind: "reminder", role: "learner", uid: "abc", lastActivityDate: "2026-11-20"}),
      "reminder_learner_abc_2026-11-20");
  assert.throws(() => core.draftIdFor({kind: "welcome", role: "learner", uid: ""}));
});

test("every kind Posta writes, and every role, has a draft, greeted by first name", () => {
  // "custom" is written by an admin, so it has no template.
  for (const kind of core.KINDS.filter((k) => k !== "custom")) {
    for (const role of core.ROLES) {
      const d = core.buildDraft({kind, role, displayName: "Chanda Mwale",
        details: {examsCompleted: 7, bestPercentage: 82}});
      assert.ok(d.subject && d.subject.length <= core.SUBJECT_MAX);
      assert.ok(d.text.startsWith("Hi Chanda,"), d.text);
      assert.ok(!/[\r\n]/.test(d.subject));
    }
  }
  assert.ok(core.buildDraft({kind: "reminder", role: "learner", details: {examsCompleted: 7, bestPercentage: 82}})
      .text.includes("7 quizzes and exams, with a best score of 82%"));
  assert.ok(core.buildDraft({kind: "welcome", role: "teacher"}).text.startsWith("Hi there,"));
});

test("the sent email always carries an unsubscribe link the editor cannot remove", () => {
  const token = "a".repeat(48);
  const text = core.renderText("Hi Chanda,\n\nHello.", token);
  assert.ok(text.includes(`/api/email/unsubscribe?t=${token}`));
  const html = core.renderHtml("Hi Chanda,\n\nHello.", token);
  assert.ok(html.includes("Stop these emails"));
  assert.ok(html.includes(`/api/email/unsubscribe?t=${token}`));
  const h = core.unsubscribeHeaders(token);
  assert.equal(h["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
});

test("HTML is escaped and only zedexams.com links become clickable", () => {
  const html = core.renderHtml("<script>x</script>\nSee https://zedexams.com/dashboard.\nhttps://evil.example/x", "t");
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("<a href=\"https://zedexams.com/dashboard\">https://zedexams.com/dashboard</a>."));
  assert.ok(!html.includes("href=\"https://evil.example"));
});

test("decisions: only pending drafts (or failed, to retry) can be approved", () => {
  const draft = {status: "pending", subject: "S", text: "T"};
  assert.deepEqual(core.validateDecision(draft, {action: "approve"}), {ok: true, action: "approve", subject: "S", text: "T"});
  assert.equal(core.validateDecision(draft, {action: "approve", subject: "New", text: "Body"}).subject, "New");
  assert.equal(core.validateDecision({...draft, status: "sent"}, {action: "approve"}).reason, "already-sent");
  assert.equal(core.validateDecision({...draft, status: "sending"}, {action: "approve"}).reason, "already-sending");
  assert.equal(core.validateDecision({...draft, status: "failed"}, {action: "approve"}).ok, true);
  assert.equal(core.validateDecision({...draft, status: "failed"}, {action: "reject"}).ok, false);
  assert.equal(core.validateDecision(draft, {action: "approve", subject: " "}).reason, "empty-subject");
  assert.equal(core.validateDecision(draft, {action: "approve", subject: "a\nb"}).reason, "subject-has-newline");
  assert.equal(core.validateDecision(draft, {action: "approve", text: "x".repeat(core.BODY_MAX + 1)}).reason, "text-too-long");
  assert.equal(core.validateDecision(draft, {action: "send"}).reason, "bad-action");
  assert.equal(core.validateDecision(null, {action: "approve"}).reason, "not-found");
});

test("Auto is on only when an admin set autoSend to exactly true and the agent is not paused", () => {
  assert.equal(core.isAutoSendOn(undefined), false);
  assert.equal(core.isAutoSendOn({}), false);
  assert.equal(core.isAutoSendOn({autoSend: "true"}), false);
  assert.equal(core.isAutoSendOn({autoSend: true}), true);
  assert.equal(core.isAutoSendOn({autoSend: true, paused: true}), false);
});

test("an admin-written email follows the same opt-out and consent rules", () => {
  assert.equal(core.checkRecipient(teacher, {kind: "custom"}).ok, true);
  assert.equal(core.checkRecipient(adultLearner, {kind: "custom"}).ok, true);
  assert.equal(core.checkRecipient({...adultLearner, isMinor: true}, {kind: "custom"}).reason,
      "minor-without-guardian-consent");
  assert.equal(core.checkRecipient({...teacher, notificationPrefs: {channels: {email: false}}}, {kind: "custom"}).reason,
      "opted-out");
  assert.equal(core.categoryFor("custom", "learner"), "announcements");
});

test("who an admin-written email is for", () => {
  assert.deepEqual(core.normalizeAudience({type: "user", uid: "abc_1"}), {ok: true, audience: {type: "user", uid: "abc_1"}});
  assert.equal(core.normalizeAudience({type: "user", uid: "a/b"}).ok, false);
  assert.deepEqual(core.normalizeAudience({type: "group", group: "teachers", grade: "7"}).audience,
      {type: "group", group: "teachers", role: "teacher", grade: null}, "a grade never narrows teachers");
  assert.deepEqual(core.normalizeAudience({type: "group", group: "learners", grade: 7}).audience,
      {type: "group", group: "learners", role: "learner", grade: "7"});
  assert.equal(core.normalizeAudience({type: "group", group: "learners", grade: "07"}).audience.grade, "7");
  assert.equal(core.normalizeAudience({type: "group", group: "learners", grade: ""}).audience.grade, null);
  assert.equal(core.normalizeAudience({type: "group", group: "learners", grade: "seven"}).ok, false);
  assert.equal(core.normalizeAudience({type: "group", group: "admins"}).ok, false);
  assert.equal(core.normalizeAudience(null).ok, false);

  const g7 = core.normalizeAudience({type: "group", group: "learners", grade: "7"}).audience;
  assert.equal(core.audienceLabel(g7), "All Grade 7 learners");
  assert.equal(core.audienceLabel(core.normalizeAudience({type: "group", group: "teachers"}).audience), "All teachers");
  assert.equal(core.inGroup({role: "learner", grade: 7}, g7), true);
  assert.equal(core.inGroup({role: "learner", grade: "7"}, g7), true);
  assert.equal(core.inGroup({role: "learner", grade: 6}, g7), false);
  assert.equal(core.inGroup({role: "teacher", grade: 7}, g7), false);
});

test("subject and text rules, and a part-sent group email cannot be edited or rejected", () => {
  assert.equal(core.checkSubjectText("", "x").reason, "empty-subject");
  assert.equal(core.checkSubjectText("a\nb", "x").reason, "subject-has-newline");
  assert.equal(core.checkSubjectText("x".repeat(core.SUBJECT_MAX + 1), "x").reason, "subject-too-long");
  assert.deepEqual(core.checkSubjectText(" Hi ", "a\r\nb "), {ok: true, subject: "Hi", text: "a\nb"});

  const partial = {status: "partial", subject: "Holiday notice", text: "School opens on Monday."};
  const again = core.validateDecision(partial, {action: "approve", subject: "Changed", text: "Changed"});
  assert.equal(again.ok, true);
  assert.equal(again.subject, "Holiday notice", "the rest get the same email the first batch got");
  assert.equal(again.text, "School opens on Monday.");
  assert.equal(core.validateDecision(partial, {action: "reject"}).reason, "already-partial");
});

test("the unsubscribe page asks first and escapes the token", () => {
  const html = unsubscribePage("confirm", {token: "\"><script>"});
  assert.ok(html.includes("method=\"POST\""));
  assert.ok(!html.includes("<script>"));
  assert.ok(unsubscribePage("done").includes("Done"));
  assert.ok(unsubscribePage("whatever").includes("not valid"));
});

console.log(`\n${passed} passed`);
