/**
 * Posta (email agent) — the pure decisions.
 *
 *   node functions/emailAgent/emailAgentCore.test.js
 */

const assert = require("node:assert/strict");
const core = require("./emailAgentCore");
const {unsubscribePage} = require("./unsubscribePage");
const holidays = require("./holidays");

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

test("a minor is never emailed: the email goes to the parent's address", () => {
  const minor = {...adultLearner, isMinor: true};
  // No parent address anywhere: nothing is sent, not even to the child.
  assert.equal(core.checkRecipient(minor, {kind: "welcome"}).reason, "no-parent-email");
  // A WhatsApp contact is not an address.
  const wa = {...minor, guardian: {consentStatus: "pending", channel: "whatsapp", contact: "+260971234567"}};
  assert.equal(core.checkRecipient(wa, {kind: "welcome"}).reason, "no-parent-email");
  // The consent contact, when it was an email, whatever the consent status
  // (except a parent who declined the account).
  for (const consentStatus of ["pending", "expired", "granted", undefined]) {
    const r = core.checkRecipient({...minor, guardian: {consentStatus, channel: "email", contact: " Parent@Example.com "}}, {kind: "welcome"});
    assert.equal(r.ok, true, String(consentStatus));
    assert.equal(r.email, "parent@example.com");
    assert.equal(r.sendTo, "parent");
  }
  // The legacy `method` field counts as the channel too.
  assert.equal(core.checkRecipient({...minor, guardian: {method: "email", contact: "p@example.com"}}, {kind: "welcome"}).email, "p@example.com");
  // A linked parent account is the fallback.
  const linked = core.checkRecipient(wa, {kind: "reminder", parentEmails: ["linked@example.com"]});
  assert.equal(linked.email, "linked@example.com");
  assert.equal(linked.sendTo, "parent");
});

test("the parent route refuses the child's own address, a declined account and a parent who opted out", () => {
  const minor = {...adultLearner, isMinor: true, email: "kid@example.com"};
  const selfNamed = {...minor, guardian: {channel: "email", contact: "KID@example.com"}};
  assert.equal(core.checkRecipient(selfNamed, {kind: "welcome"}).reason, "no-parent-email");
  const denied = {...minor, guardian: {consentStatus: "denied", channel: "email", contact: "p@example.com"}};
  assert.equal(core.checkRecipient(denied, {kind: "welcome"}).reason, "parent-declined-account");
  const out = {...minor, guardian: {channel: "email", contact: "p@example.com", emailOptOut: true}};
  assert.equal(core.checkRecipient(out, {kind: "welcome"}).reason, "parent-opted-out");
  // The child's own email switch is about the child's inbox, not the parent's.
  const childOff = {...minor, guardian: {channel: "email", contact: "p@example.com"}, notificationPrefs: {channels: {email: false}}};
  assert.equal(core.checkRecipient(childOff, {kind: "welcome"}).ok, true);
});

test("an email an admin writes is never redirected: to a child only with a parent's yes", () => {
  const minor = {...adultLearner, isMinor: true, email: "kid@example.com",
    guardian: {consentStatus: "pending", channel: "email", contact: "p@example.com"}};
  assert.equal(core.checkRecipient(minor, {kind: "custom"}).reason, "minor-without-guardian-consent");
  const ok = core.checkRecipient({...minor, guardian: {...minor.guardian, consentStatus: "granted"}}, {kind: "custom"});
  assert.equal(ok.email, "kid@example.com");
  assert.equal(ok.sendTo, "self");
});

test("a learner with no isMinor flag is treated as a minor (parent route)", () => {
  const {isMinor: _drop, ...noFlag} = adultLearner;
  assert.equal(core.checkRecipient(noFlag, {kind: "welcome"}).reason, "no-parent-email");
  assert.equal(core.isParentAudience(noFlag), true);
  assert.equal(core.isParentAudience(adultLearner), false);
  assert.equal(core.checkRecipient(adultLearner, {kind: "welcome"}).sendTo, "self");
});

test("parent emails are written to the parent, about the child", () => {
  const w = core.buildDraft({kind: "welcome", role: "learner", displayName: "Chanda Mwale", sendTo: "parent"});
  assert.match(w.subject, /Chanda has joined ZedExams/);
  assert.match(w.text, /^Hello,/);
  assert.ok(!/Hi Chanda/.test(w.text), "never addressed to the child");
  assert.match(w.text, /parent or guardian/);
  const r = core.buildDraft({kind: "reminder", role: "learner", displayName: "Chanda", sendTo: "parent",
    details: {examsCompleted: 7, bestPercentage: 81}});
  assert.match(r.text, /Chanda has already finished 7 quizzes and exams on ZedExams, with a best score of 81%/);
  assert.match(core.buildDraft({kind: "welcome", role: "learner", sendTo: "parent"}).subject, /^Your child/);
  assert.match(core.renderText("x", "t", "parent"), /your child has a ZedExams account/);
  assert.match(core.renderHtml("x", "t", "parent"), /your child has a ZedExams account/);
  assert.match(core.renderText("x", "t"), /because you have a ZedExams account/);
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
  // "custom" is written by an admin, so it has no template. A newsletter
  // welcome is written to a subscriber, not an account (its own test below).
  for (const kind of core.KINDS.filter((k) => !["custom", "newsletterwelcome", "holiday"].includes(k))) {
    for (const role of core.ROLES) {
      // Feedback and "we miss you" have teacher templates only.
      if (core.TEACHER_ONLY_KINDS.includes(kind) && role !== "teacher") continue;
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

test("newsletter: subscribers are checked against the list, and their welcome never goes by Auto", () => {
  assert.deepEqual(core.checkSubscriber({email: "A@Example.com", unsubscribedAt: null}),
      {ok: true, reason: "ok", email: "a@example.com", role: "subscriber", sendTo: "subscriber"});
  assert.equal(core.checkSubscriber(null).reason, "not-subscribed");
  assert.equal(core.checkSubscriber({email: "a@example.com", unsubscribedAt: new Date()}).reason, "unsubscribed");
  assert.equal(core.checkSubscriber({email: "not an email"}).reason, "no-email");
  const now = new Date("2026-12-15T08:00:00Z");
  const daysAgo = (n) => new Date(now.getTime() - n * 86400000);
  assert.equal(core.isNewsletterWelcomeDue({email: "a@example.com", createdAt: daysAgo(2)}, now), true);
  assert.equal(core.isNewsletterWelcomeDue({email: "a@example.com", createdAt: daysAgo(30)}, now), false);
  assert.equal(core.isNewsletterWelcomeDue({email: "a@example.com", createdAt: daysAgo(1), unsubscribedAt: daysAgo(0)}, now), false);
  assert.equal(core.autoSendAllowed("newsletterwelcome"), false);
  assert.equal(core.newsletterWelcomeDraftId("A@example.com"), core.newsletterWelcomeDraftId("a@example.com"));
  assert.match(core.newsletterWelcomeDraftId("a@example.com"), /^newsletterwelcome_[a-f0-9]{32}$/);
  const w = core.buildNewsletterWelcome();
  assert.ok(w.subject && w.subject.length <= core.SUBJECT_MAX && !/[\r\n]/.test(w.subject));
  assert.ok(w.text.startsWith("Hi there,"));
  assert.ok(core.checkSubjectText(w.subject, w.text).ok);
  const a = core.normalizeAudience({type: "group", group: "newsletter", grade: "7"});
  assert.deepEqual(a.audience, {type: "group", group: "newsletter", role: "subscriber", grade: null});
  assert.equal(core.audienceLabel(a.audience), "Newsletter subscribers");
  assert.match(core.renderText("Hello.", "b".repeat(48), "subscriber"), /signed up for ZedExams news/);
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

test("a link keeps its & and stops at a quotation mark", () => {
  const html = core.renderHtml(
      "Go to https://zedexams.com/papers?grade=7&subject=maths.\nOpen \"https://zedexams.com/topics\" & 'https://zedexams.com/daily' <now>", "t");
  assert.ok(html.includes("<a href=\"https://zedexams.com/papers?grade=7&amp;subject=maths\">" +
    "https://zedexams.com/papers?grade=7&amp;subject=maths</a>.<br>"));
  assert.ok(html.includes("&quot;<a href=\"https://zedexams.com/topics\">https://zedexams.com/topics</a>&quot; &amp; " +
    "&#39;<a href=\"https://zedexams.com/daily\">https://zedexams.com/daily</a>&#39; &lt;now&gt;"));
});

test("a draft stuck on sending can be approved again, unedited, once no send can still be running", () => {
  const now = Date.parse("2026-12-20T08:00:00Z");
  const at = (msAgo) => ({status: "sending", subject: "S", text: "T", approvedAt: new Date(now - msAgo)});
  assert.equal(core.validateDecision(at(60 * 1000), {action: "approve"}, now).reason, "already-sending");
  const old = at(core.STALE_SENDING_MS + 1);
  assert.deepEqual(core.validateDecision(old, {action: "approve", text: "changed"}, now),
      {ok: true, action: "approve", subject: "S", text: "T"});
  assert.equal(core.validateDecision(old, {action: "reject"}, now).ok, false);
  assert.ok(core.STALE_SENDING_MS > 300 * 1000, "longer than manageEmailDrafts may run");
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

test("feedback and we-miss-you go to teachers only, never to a learner or a parent", () => {
  for (const kind of ["feedback", "missyou"]) {
    assert.equal(core.checkRecipient(teacher, {kind}).ok, true);
    assert.equal(core.checkRecipient(teacher, {kind}).sendTo, "self");
    assert.equal(core.checkRecipient(adultLearner, {kind}).reason, "teachers-only");
    const minor = {...adultLearner, isMinor: true,
      guardian: {consentStatus: "granted", channel: "email", contact: "parent@example.com"}};
    assert.equal(core.checkRecipient(minor, {kind}).reason, "teachers-only");
    assert.equal(core.checkRecipient({role: "admin", email: "a@example.com"}, {kind}).ok, false);
    // A teacher who switched email off is left alone.
    assert.equal(core.checkRecipient({...teacher, notificationPrefs: {channels: {email: false}}}, {kind}).reason, "opted-out");
    assert.throws(() => core.buildDraft({kind, role: "learner", displayName: "Chanda"}), /teachers only/);
  }
});

test("feedback is due 7 to 13 days after a teacher signs up", () => {
  const t = (d) => ({...teacher, createdAt: daysAgo(d)});
  assert.equal(core.isFeedbackDue(t(6), NOW), false);
  assert.equal(core.isFeedbackDue(t(7), NOW), true);
  assert.equal(core.isFeedbackDue(t(13), NOW), true);
  assert.equal(core.isFeedbackDue(t(14), NOW), false);
  assert.equal(core.isFeedbackDue({...adultLearner, createdAt: daysAgo(8)}, NOW), false);
});

test("we miss you: idle 14 to 180 days, account 30+ days, at most once in 60 days", () => {
  const t = {...teacher, createdAt: daysAgo(100)};
  const idle = (d) => NOW.getTime() - d * DAY;
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), now: NOW}).ok, true);
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), now: NOW}).idleDays, 20);
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(13), now: NOW}).reason, "still-active");
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(181), now: NOW}).reason, "inactive-too-long");
  assert.equal(core.checkMissYou(t, {lastActiveMs: null, now: NOW}).reason, "no-activity-record");
  assert.equal(core.checkMissYou({...t, createdAt: daysAgo(25)}, {lastActiveMs: idle(20), now: NOW}).reason, "account-too-new");
  assert.equal(core.checkMissYou({...adultLearner, createdAt: daysAgo(100)}, {lastActiveMs: idle(20), now: NOW}).reason, "teachers-only");
  // One 40 days ago: not again yet. One 61 days ago: may go again.
  const sent = (kind, d, status = "sent") => ({kind, status, createdAt: daysAgo(d), sentAt: daysAgo(d)});
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), drafts: [sent("missyou", 40)], now: NOW}).reason,
      "missyou-sent-recently");
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), drafts: [sent("missyou", 61)], now: NOW}).ok, true);
  // Any other Posta email in the last 14 days holds it back.
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), drafts: [sent("reminder", 5)], now: NOW}).reason,
      "emailed-recently");
  // A pending one counts (it may go out today); a rejected one never reached them.
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), drafts: [sent("reminder", 5, "pending")], now: NOW}).ok, false);
  assert.equal(core.checkMissYou(t, {lastActiveMs: idle(20), drafts: [sent("missyou", 10, "rejected")], now: NOW}).ok, true);
});

test("feedback and we-miss-you drafts: ids, wording, no claims they cannot back", () => {
  assert.equal(core.draftIdFor({kind: "feedback", role: "teacher", uid: "u1"}), "feedback_teacher_u1");
  assert.equal(core.draftIdFor({kind: "missyou", role: "teacher", uid: "u1", lastActivityDate: "2026-11-20"}),
      "missyou_teacher_u1_2026-11-20");
  const f = core.buildDraft({kind: "feedback", role: "teacher", displayName: "Mrs Banda"});
  assert.equal(f.subject, "How is ZedExams going for you?");
  assert.ok(f.text.startsWith("Hi Mrs Banda,"), "a title keeps the name after it");
  assert.equal(core.firstName("Mr. Phiri John"), "Mr. Phiri");
  assert.equal(core.firstName("Chanda Mwale"), "Chanda");
  assert.equal(core.firstName("Mrs"), "Mrs");
  assert.ok(f.text.includes("reply to this email"));
  const workspaceLine = "Open your workspace: https://zedexams.com/teacher";
  assert.ok(f.text.split("\n").includes(workspaceLine));
  const m = core.buildDraft({kind: "missyou", role: "teacher", displayName: ""});
  assert.equal(m.subject, "We miss you on ZedExams");
  assert.ok(m.text.startsWith("Hi there,"));
  assert.ok(m.text.split("\n").includes(workspaceLine));
  for (const d of [f, m]) assert.equal(core.checkSubjectText(d.subject, d.text).ok, true);
  assert.equal(core.categoryFor("feedback", "teacher"), "announcements");
  assert.equal(core.categoryFor("missyou", "teacher"), "announcements");
});

test("the unsubscribe page asks first and escapes the token", () => {
  const html = unsubscribePage("confirm", {token: "\"><script>"});
  assert.ok(html.includes("method=\"POST\""));
  assert.ok(!html.includes("<script>"));
  assert.ok(unsubscribePage("done").includes("Done"));
  assert.ok(unsubscribePage("whatever").includes("not valid"));
});

test("a sorry email after a payment problem: plain, to the parent for a child, never sent by Auto", () => {
  const d = core.buildIncidentDraft({role: "learner", displayName: "Mutale Banda", sendTo: "self",
    details: {failedOn: "14 December 2026", planName: "Pro Monthly"}});
  assert.equal(d.subject, "Payments on ZedExams are working again");
  assert.ok(d.text.split("\n").includes("Hi Mutale,"));
  assert.ok(d.text.includes("On 14 December 2026, you tried to pay for the Pro Monthly plan"));
  assert.ok(d.text.includes("not by anything you did"));
  assert.equal(core.checkSubjectText(d.subject, d.text).ok, true);
  const p = core.buildIncidentDraft({role: "learner", displayName: "Natasha", sendTo: "parent",
    details: {failedOn: "14 December 2026", planName: ""}});
  assert.ok(p.text.split("\n").includes("Hello,"));
  assert.ok(p.text.includes("Natasha's ZedExams account"));
  assert.equal(core.incidentDraftId({incidentId: "payments_20261214-0800", uid: "u1"}),
      "incident_payments_20261214-0800_u1");
  assert.equal(core.categoryFor("incident", "learner"), "payments");
  assert.equal(core.autoSendAllowed("incident"), false);
  assert.equal(core.autoSendAllowed("custom"), false);
  assert.equal(core.autoSendAllowed("reminder"), true);
});

test("holiday greetings: twelve a year, on the right days", () => {
  const days = (year) => Object.fromEntries(holidays.holidaysIn(year).map((h) => [h.key, `${h.draftOn} ${h.from} ${h.to}`]));
  assert.deepEqual(days(2027), {
    newyear: "2026-12-29 2027-01-01 2027-01-01",
    womensday: "2027-03-05 2027-03-08 2027-03-08",
    youthday: "2027-03-09 2027-03-12 2027-03-12",
    easter: "2027-03-23 2027-03-26 2027-03-29",
    kaundaday: "2027-04-25 2027-04-28 2027-04-28",
    labourday: "2027-04-28 2027-05-01 2027-05-01",
    africaday: "2027-05-22 2027-05-25 2027-05-25",
    heroesunity: "2027-07-02 2027-07-05 2027-07-06",
    farmersday: "2027-07-30 2027-08-02 2027-08-02",
    independence: "2027-10-21 2027-10-24 2027-10-24",
    christmas: "2027-12-22 2027-12-25 2027-12-25",
    prayerday: "2027-12-26 2027-12-29 2027-12-29",
  });
  const easter = (y) => holidays.easterSunday(y).toISOString().slice(0, 10);
  assert.deepEqual([2024, 2025, 2026, 2028, 2038].map(easter),
      ["2024-03-31", "2025-04-20", "2026-04-05", "2028-04-16", "2038-04-25"]);
});

test("a greeting is due from three days before until the last day, by the Lusaka calendar", () => {
  const due = (at) => holidays.holidaysDue(new Date(at)).map((h) => h.key);
  assert.deepEqual(due("2027-10-20T21:59:00Z"), []); // 20 Oct, 23:59 in Lusaka
  assert.deepEqual(due("2027-10-20T22:00:00Z"), ["independence"]); // 21 Oct, 00:00
  assert.deepEqual(due("2027-10-24T21:59:00Z"), ["independence"]);
  assert.deepEqual(due("2027-10-24T22:00:00Z"), []);
  assert.deepEqual(due("2027-07-06T06:00:00Z"), ["heroesunity"]);
  // Across the year end: next year's New Year's Day is found in December.
  assert.deepEqual(due("2027-12-29T06:00:00Z").sort(), ["newyear", "prayerday"]);
  assert.equal(holidays.isHolidayOver("2027-10-24", new Date("2027-10-24T21:59:00Z")), false);
  assert.equal(holidays.isHolidayOver("2027-10-24", new Date("2027-10-24T22:00:00Z")), true);
  assert.equal(holidays.isHolidayOver(undefined, new Date("2027-10-24T22:00:00Z")), true);
});

test("holiday greetings are short, sell nothing, and read well on any day up to the holiday", () => {
  for (const h of holidays.holidaysIn(2027)) {
    const texts = holidays.GROUPS.map((g) => holidays.buildHolidayDraft(h, g));
    assert.notEqual(texts[0].text, texts[1].text, h.key);
    assert.ok(texts[0].text.startsWith("Dear teacher,\n\n") && texts[1].text.startsWith("Dear learner,\n\n"));
    for (const d of texts) {
      assert.equal(core.checkSubjectText(d.subject, d.text).ok, true);
      assert.ok(d.text.includes(holidays.spoken(h.from)) && d.text.includes(holidays.spoken(h.to)), h.key);
      assert.ok(d.text.length < 500, `${h.key} is short`);
      assert.doesNotMatch(d.text, /https?:|\bplan\b|\bpay|\bsubscri|\bK\d|undefined/i);
      assert.doesNotMatch(d.text, /\btoday\b|\btomorrow\b|this weekend|last year|[\u2013\u2014]/i);
    }
  }
  assert.equal(holidays.spoken("2027-10-24"), "Sunday 24 October");
  assert.throws(() => holidays.buildHolidayDraft({key: "nope"}, "teachers"));
  assert.equal(core.autoSendAllowed("holiday"), false);
});

console.log(`\n${passed} passed`);
