/**
 * Posta — activityCore: which of a person's own activity an email talks about.
 *
 * What this pins:
 *   • learners: an unfinished note comes first, then the most-missed topic,
 *     then a best run of days; nothing useful → no hook (the general email);
 *   • a note's title comes from the PUBLISHED note, never the learner's own
 *     progress record, and an unpublished or very old note is not mentioned;
 *   • teachers: lesson plans with no test → suggest a test, and the reverse;
 *     both → the register, then the library; nothing made → no hook;
 *   • text that reaches an email is one short line and never a link or an
 *     address, whoever typed it;
 *   • the drafted emails read right for each hook and audience.
 *
 *   node functions/emailAgent/activityCore.test.js
 */

const assert = require("node:assert/strict");
const a = require("./activityCore");
const core = require("./emailAgentCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = new Date("2026-12-14T08:00:00Z");
const DAY = 86400000;
const ago = (d) => NOW.getTime() - d * DAY;

const lesson = (title, subject = "Science") => ({title, subject, isPublished: true});

console.log("emailAgent activityCore");

test("cleanLabel keeps short plain text and refuses links, addresses and odd characters", () => {
  assert.equal(a.cleanLabel("  Separating   substances "), "Separating substances");
  assert.equal(a.cleanLabel("See https://evil.example"), "");
  assert.equal(a.cleanLabel("pay at www.example"), "");
  assert.equal(a.cleanLabel("mail me@x.com"), "");
  assert.equal(a.cleanLabel("visit evil.com now"), "");
  assert.equal(a.cleanLabel("<b>bold</b>"), "");
  assert.equal(a.cleanLabel("line one\nline two"), "line one line two");
  assert.equal(a.cleanLabel("x".repeat(200), 60), "", "far too long is refused, not cut");
  const cut = a.cleanLabel("The water cycle and how water moves around the earth every day", 40);
  assert.ok(cut.length <= 41 && cut.endsWith("…"), cut);
  assert.equal(a.cleanLabel(null), "");
});

test("gradeLabel and cleanId", () => {
  assert.equal(a.gradeLabel(5), "Grade 5");
  assert.equal(a.gradeLabel("7"), "Grade 7");
  assert.equal(a.gradeLabel("Form 2"), "Form 2");
  assert.equal(a.gradeLabel("anything at all here"), "");
  assert.equal(a.cleanId("g7-sci-3_1"), "g7-sci-3_1");
  assert.equal(a.cleanId("../etc"), "");
});

test("learner: an unfinished published note is the hook, newest first, title from the note", () => {
  const s = a.summarizeLearner({
    now: NOW,
    stats: {examsCompleted: 6, bestPercentage: 80, longestStreak: 4},
    notes: [
      {noteId: "old", status: "in-progress", step: 1, maxStep: 4, lastOpenedAt: ago(10), lesson: lesson("Plants")},
      {noteId: "new", status: "in-progress", step: 3, maxStep: 5, lastOpenedAt: ago(2),
        title: "TYPED BY LEARNER visit evil.com", lesson: lesson("Separating substances")},
      {noteId: "done", status: "completed", lesson: lesson("Digestion")},
    ],
    topics: [{topic: "Fractions", subject: "Mathematics", seen: 10, wrong: 7}],
  });
  assert.equal(s.unfinishedNote.noteId, "new");
  assert.equal(s.unfinishedNote.title, "Separating substances");
  assert.equal(s.unfinishedNote.percent, 60);
  assert.equal(s.notesCompleted, 1);
  const hook = a.pickLearnerHook(s);
  assert.deepEqual(hook, {type: "note", noteId: "new", title: "Separating substances", subject: "Science", percent: 60});
  const why = a.learnerBasedOn(s).join(" | ");
  assert.match(why, /Unfinished note: Separating substances \(Science\), 60% read/);
  assert.match(why, /Most missed topic: Fractions \(Mathematics\), 7 of 10 wrong/);
});

test("learner: unpublished, missing, slide-lesson and very old notes are never mentioned", () => {
  const s = a.summarizeLearner({
    now: NOW,
    notes: [
      {noteId: "draft", status: "in-progress", percent: 40, lesson: {title: "Secret draft", isPublished: false}},
      {noteId: "gone", status: "in-progress", percent: 40, lesson: null},
      {noteId: "slides", status: "in-progress", percent: 40, resourceType: "lesson", lesson: lesson("Slides")},
      {noteId: "ancient", status: "in-progress", percent: 40, lastOpenedAt: ago(400), lesson: lesson("Ancient")},
    ],
  });
  assert.equal(s.unfinishedNote, null);
  assert.equal(a.pickLearnerHook(s), null, "no useful activity → the general email");
});

test("learner: most-missed topic needs enough questions; then best run; else nothing", () => {
  const few = a.summarizeLearner({now: NOW, topics: [{topic: "Fractions", seen: 3, wrong: 3}]});
  assert.equal(few.weakTopic, null, "three questions are not enough to judge");
  const s = a.summarizeLearner({
    now: NOW,
    topics: [
      {topic: "Fractions", subject: "Mathematics", seen: 10, wrong: 5},
      {topic: "Decimals", subject: "Mathematics", seen: 8, wrong: 6},
      {topic: "Plants", subject: "Science", seen: 10, wrong: 1},
    ],
  });
  assert.deepEqual(a.pickLearnerHook(s), {type: "topic", topic: "Decimals", subject: "Mathematics"});
  assert.deepEqual(a.pickLearnerHook(a.summarizeLearner({stats: {longestStreak: 6}})), {type: "streak", days: 6});
  assert.equal(a.pickLearnerHook(a.summarizeLearner({stats: {longestStreak: 2}})), null);
});

const gen = (tool, inputs, daysAgo, status = "complete") => ({tool, inputs, status, createdAt: ago(daysAgo)});

test("teacher: lesson plans and no test → suggest a test on the same work", () => {
  const s = a.summarizeTeacher({generations: [
    gen("lesson_plan", {grade: "5", subject: "Science", topic: "Photosynthesis"}, 2),
    gen("diagram", {}, 1),
    gen("lesson_plan", {grade: "5", subject: "Science", topic: "Old"}, 9, "failed"),
  ]});
  assert.equal(s.count, 1, "helper calls and failed runs are not documents");
  assert.deepEqual(a.pickTeacherHook(s), {type: "plan-to-test", label: "lesson plan",
    work: "Grade 5 Science: Photosynthesis"});
  assert.match(a.teacherBasedOn(s).join(" | "), /Last made: lesson plan, Grade 5 Science: Photosynthesis/);
});

test("teacher: tests and no lesson plan → suggest planning; both → register, then library", () => {
  const onlyTest = a.summarizeTeacher({generations: [gen("assessment", {grade: 7, subject: "Mathematics"}, 3)]});
  assert.deepEqual(a.pickTeacherHook(onlyTest), {type: "test-to-plan", label: "test paper", work: "Grade 7 Mathematics"});

  const both = [gen("sba_task", {subject: "English"}, 1), gen("lesson_plan", {subject: "English"}, 4)];
  assert.deepEqual(a.pickTeacherHook(a.summarizeTeacher({generations: both})),
      {type: "register", count: 2, label: "SBA task", work: "English"});
  assert.equal(a.pickTeacherHook(a.summarizeTeacher({generations: both, registers: [{id: "r1"}]})).type, "library");
});

test("teacher: nothing made → no hook; a full page of rows is not an exact count", () => {
  assert.equal(a.pickTeacherHook(a.summarizeTeacher({generations: [], registers: [{id: "r"}]})), null);
  assert.match(a.teacherBasedOn(a.summarizeTeacher({})).join(), /Nothing made in the studios yet/);
  const many = Array.from({length: a.GENERATION_LIMIT}, (_, i) => gen("worksheet", {}, i));
  const hook = a.pickTeacherHook(a.summarizeTeacher({generations: many, registers: [{id: "r"}]}));
  assert.equal(hook.count, null);
});

test("a topic a teacher typed as a link never reaches the email", () => {
  const s = a.summarizeTeacher({generations: [
    gen("lesson_plan", {grade: "4", subject: "Science", topic: "click https://bad.example"}, 1)]});
  assert.equal(a.pickTeacherHook(s).work, "Grade 4 Science");
});

// ── The emails themselves ──────────────────────────────────────────────────

/** The link sits alone on its own line, exactly (an exact match, not a pattern). */
const hasLink = (text, url) => text.split("\n").includes(url);

const noteHook = {type: "note", noteId: "g7-sci-3-1", title: "Separating substances", subject: "Science", percent: 60};

test("learner reminder about an unfinished note links straight to the note", () => {
  const d = core.buildDraft({kind: "reminder", role: "learner", displayName: "Bwalya Mulenga",
    details: {examsCompleted: 9, bestPercentage: 74}, activity: noteHook});
  assert.equal(d.subject, "Finish your note: Separating substances");
  assert.match(d.text, /^Hi Bwalya,/);
  assert.match(d.text, /60% of the way through the Science note "Separating substances"/);
  assert.ok(hasLink(d.text, "https://zedexams.com/notes/g7-sci-3-1"));
  assert.match(d.text, /9 quizzes and exams, with a best score of 74%/);
  assert.ok(core.checkSubjectText(d.subject, d.text).ok);
});

test("parent emails talk about the child, never to the child", () => {
  const d = core.buildDraft({kind: "reminder", role: "learner", sendTo: "parent", displayName: "Natasha Zulu",
    details: {examsCompleted: 4}, activity: {type: "topic", topic: "Fractions", subject: "Mathematics"}});
  assert.equal(d.subject, "Natasha's next topic to practise: Fractions");
  assert.match(d.text, /^Hello,/);
  assert.match(d.text, /Natasha's past paper quizzes show that Fractions in Mathematics/);
  assert.ok(hasLink(d.text, "https://zedexams.com/topics"));
  assert.doesNotMatch(d.text, /\byou are\b|\byour quizzes\b/i);
  const w = core.buildDraft({kind: "welcome", role: "learner", sendTo: "parent", displayName: "Natasha",
    activity: noteHook});
  assert.equal(w.subject, "Natasha has joined ZedExams");
  assert.match(w.text, /Natasha is 60% of the way through the Science note/);
});

test("teacher emails suggest the next studio with its own link", () => {
  const d = core.buildDraft({kind: "reminder", role: "teacher", displayName: "Mrs Banda",
    activity: {type: "plan-to-test", label: "lesson plan", work: "Grade 5 Science: Photosynthesis"}});
  assert.equal(d.subject, "A test to go with your lesson plan");
  assert.match(d.text, /You made a lesson plan for Grade 5 Science: Photosynthesis on ZedExams/);
  assert.ok(hasLink(d.text, "https://zedexams.com/teacher/assessment-papers/new"));
  const sba = core.buildDraft({kind: "reminder", role: "teacher",
    activity: {type: "test-to-plan", label: "SBA task", work: "English"}});
  assert.match(sba.text, /You made an SBA task for English/);
  const reg = core.buildDraft({kind: "welcome", role: "teacher",
    activity: {type: "register", count: 1, label: "worksheet", work: ""}});
  assert.match(reg.text, /made 1 document on ZedExams so far, most recently a worksheet\./);
  assert.ok(hasLink(reg.text, "https://zedexams.com/teacher/register"));
});

test("a title alone is not used as the name", () => {
  const d = core.buildDraft({kind: "reminder", role: "teacher", displayName: "Mrs Banda"});
  assert.match(d.text, /^Hi Mrs Banda,/);
  const e = core.buildDraft({kind: "reminder", role: "teacher", displayName: "Dr. Phiri Lungu"});
  assert.match(e.text, /^Hi Dr\. Phiri,/);
  const f = core.buildDraft({kind: "reminder", role: "teacher", displayName: "Mutale Phiri"});
  assert.match(f.text, /^Hi Mutale,/);
});

test("no hook, or a broken one, gives exactly the general email as before", () => {
  for (const [kind, role, sendTo] of [["welcome", "learner", "self"], ["reminder", "learner", "self"],
    ["welcome", "teacher", "self"], ["reminder", "teacher", "self"], ["welcome", "learner", "parent"],
    ["reminder", "learner", "parent"]]) {
    const plain = core.buildDraft({kind, role, sendTo, displayName: "Ann", details: {examsCompleted: 3}});
    const broken = core.buildDraft({kind, role, sendTo, displayName: "Ann", details: {examsCompleted: 3},
      activity: {type: "note"}});
    assert.deepEqual(broken, plain, `${kind}/${role}/${sendTo}`);
  }
});

test("every link in a drafted email is to our own site", () => {
  const hooks = [noteHook, {type: "topic", topic: "Fractions", subject: "Maths"}, {type: "streak", days: 5},
    {type: "plan-to-test", label: "lesson plan", work: "Grade 5 Science"},
    {type: "library", count: 12, label: "scheme of work", work: "Grade 6 English"}];
  for (const h of hooks) {
    for (const role of ["learner", "teacher"]) {
      const d = core.buildDraft({kind: "reminder", role, activity: h});
      for (const url of d.text.match(/https?:\/\/\S+/g) || []) assert.match(url, /^https:\/\/zedexams\.com\//);
    }
  }
});

console.log(`\n${passed} passed`);
