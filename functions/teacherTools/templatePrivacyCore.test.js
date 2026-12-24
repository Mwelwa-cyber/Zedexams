/**
 * What a shared lesson plan template may carry. Run: npm run test:template-privacy
 */
const assert = require("node:assert/strict");
const {
  anonymizeLessonPlan, buildPlanIdentity, cleanCoordSource, makeTextCleaner,
} = require("./templatePrivacyCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const identity = buildPlanIdentity({
  profile: {displayName: "Grace Tembo", school: "Chipata Day Primary School"},
  schoolProfile: {schoolName: "Mchini Combined School"},
  meta: {teacherName: "Mrs G. Tembo", school: "Chipata Day Primary School"},
});
const cleaner = makeTextCleaner(identity);
const gone = (s) => assert.equal(cleaner.text(s), "", `should be left out: ${s}`);
const kept = (s) => assert.equal(cleaner.text(s), s, `should be kept: ${s}`);

test("the identity comes from the account, the school profile and the plan", () => {
  assert.deepEqual(identity.teacherNames, ["Grace Tembo", "Mrs G. Tembo"]);
  assert.deepEqual(identity.schoolNames, ["Chipata Day Primary School", "Mchini Combined School"]);
  assert.deepEqual(
    buildPlanIdentity({plan: {header: {teacherName: "Mr Banda", school: "Twalumba Primary"}}}),
    {teacherNames: ["Mr Banda"], schoolNames: ["Twalumba Primary"]});
  assert.deepEqual(buildPlanIdentity(), {teacherNames: [], schoolNames: []});
});

test("the teacher's name goes, in every way it is usually written", () => {
  for (const s of [
    "Prepared by Grace Tembo.", "prepared by grace tembo", "TEMBO GRACE", "Ask Mrs Tembo for the chart.",
    "ask madam tembo", "Tembo, G. will lead.", "Mrs G. Tembo's class", "Give the books to Grace.",
  ]) gone(s);
});

test("the school's name goes; the town it is named after stays", () => {
  for (const s of [
    "Walk round Chipata Day Primary School.", "chipata day primary", "Visit Chipata Primary School.",
    "The Mchini river bank", "MCHINI COMBINED", "Our school, CDPS, has a borehole.",
  ]) gone(s);
  kept("Chipata is the main town of Eastern Province.");
});

test("emails, phone numbers and identity numbers go", () => {
  for (const s of [
    "Send work to grace.t@gmail.com", "write to gt (at) yahoo.co.uk", "Call 0977 110 375", "0977110375",
    "Call +260 977 110375.", "260-966-123-456", "WhatsApp 977110375", "Office: 0211 234567",
    "Call +27 82 123 4567", "NRC 123456/10/1", "TS/20376", "chat.whatsapp.com/AbC", "Man No. 45210",
  ]) gone(s);
});

test("ordinary numbers in a lesson are not phone numbers", () => {
  for (const s of [
    "Count: 0 1 2 3 4 5 6 7 8 9", "Number line 0 10 20 30 40 50 60 70 80 90 100", "4 500 000 people",
    "Add 970 980 and 990.", "2 books @ K5.50 each", "0.9712345678", "Work out 9 712 345 + 6 543 210.",
    "Independence was on 24/10/1964.", "#sum: 4 567 + 2 345 = 6 912",
  ]) kept(s);
});

test("only the sentence that gives somebody away is left out", () => {
  assert.equal(
    cleaner.text("Show the chart. Mrs. Tembo keeps it in the office. Ask two questions."),
    "Show the chart. Ask two questions.");
  assert.equal(cleaner.text("1. Name three rivers.\n2. Phone 0977110375.\n3. Draw a map."),
    "1. Name three rivers.\n3. Draw a map.");
  assert.equal(cleaner.text("Do page 4. Bring it to Mchini Combined."), "Do page 4.");
  // A line with nothing to hide is handed back exactly as typed.
  kept("Put learners in groups of six.  Give each group a task.\n\n  - one\n  - two");
});

test("private notes typed inside a teaching box go", () => {
  for (const s of [
    "Evaluation: most of them got it wrong", "Lesson evaluation - Taught well", "Remedial work: help Chanda",
    "Register: 42", "Class: 5B", "Boys present: 18", "Homework marks: Chanda 7, Mutale 4", "Attendance: 38",
    "3 pupils were absent.", "15 out of 40 pupils passed.", "The lesson was successful.",
    "Learners understood the topic.", "Chanda and Mutale need extra help.", "Boys 18, girls 20, present 38",
  ]) gone(s);
  for (const s of [
    "Class: Mammals", "Register: formal and informal", "Boys: trousers, girls: dresses", "Absent-minded people forget.",
    "There are 12 boys and 18 girls. Write the ratio.", "Mary scored 15 out of 20. What percentage is this?",
    "Learners need extra help from the chart.", "Contact: a force by touching", "Learners evaluate each other's work.",
  ]) kept(s);
});

// ── The whole plan, in both stored shapes ────────────────────────────────

const studioPlan = {
  header: {school: "Chipata Day Primary School", teacherName: "Grace Tembo", class: "5B", subject: "Mathematics",
    topic: "Fractions", subtopic: "Equivalent fractions", grade: "5B", boysPresent: 18, registerNumber: 42,
    secretNote: "x", durationMinutes: 40},
  lessonGoal: "Learners name equivalent fractions.",
  materials: ["Paper strips", "Mrs Tembo's fraction chart"],
  references: ["Mathematics Syllabus, Page 21"],
  learningEnvironment: {natural: "The school garden", artificial: "Classroom at Chipata Day Primary School", other: "x"},
  stages: [
    {name: "INTRODUCTION", duration: "5 min", durationMinutes: 5,
      teacher: "Fold a strip.\nCall 0977110375 for help.", teacherActivities: ["Fold a strip.", "Call 0977110375 for help."],
      pupils: "Copy it.", learnerActivities: ["Copy it."], assessment: "Oral questions.", assessmentCriteria: ["Oral questions."],
      marks: "Chanda 7/10", privateNote: "Chanda is unwell"},
    {name: "LESSON EVALUATION", teacher: "Chanda struggled."},
    {name: "EXERCISE / ASSESSMENT", teacher: "Set the exercise.", pupils: "Answer it."},
  ],
  remedialWork: "Chanda and Mutale stay behind.", extensionActivity: "Give Bupe the hard sums.",
  differentiation: "Chanda sits in front.", evaluation: "Half the class failed.", homework: "Do page 22.",
  homeworkMarks: [{name: "Chanda", mark: 4}], homeworkNotes: "Chanda did not write", register: {boys: 18},
  diagrams: [{url: "https://x/y.png", stage: "INTRODUCTION", caption: "Drawn by Grace Tembo", prompt: "my prompt"},
    {url: "data:image/png;base64,AAAA"}],
  aFieldAddedNextYear: "anything",
};

test("a studio plan keeps its teaching and loses its private parts", () => {
  const before = JSON.stringify(studioPlan);
  const out = anonymizeLessonPlan(studioPlan, identity);
  assert.deepEqual(out, {
    header: {subject: "Mathematics", durationMinutes: 40, topic: "Fractions", subtopic: "Equivalent fractions", grade: "Grade 5"},
    lessonGoal: "Learners name equivalent fractions.",
    materials: ["Paper strips"],
    references: ["Mathematics Syllabus, Page 21"],
    homework: "Do page 22.",
    learningEnvironment: {natural: "The school garden", artificial: ""},
    stages: [
      {name: "INTRODUCTION", duration: "5 min", durationMinutes: 5, teacher: "Fold a strip.",
        teacherActivities: ["Fold a strip."], pupils: "Copy it.", learnerActivities: ["Copy it."],
        assessment: "Oral questions.", assessmentCriteria: ["Oral questions."]},
      {name: "EXERCISE / ASSESSMENT", teacher: "Set the exercise.", pupils: "Answer it."},
    ],
    diagrams: [{url: "https://x/y.png", stage: "INTRODUCTION", caption: ""}],
  });
  assert.equal(JSON.stringify(studioPlan), before, "the teacher's own plan is never changed");
});

test("the older generator's shape is held to the same rules", () => {
  const out = anonymizeLessonPlan({
    schemaVersion: "3.0", header: {teacherName: "Grace Tembo", topic: "Water", numberOfPupils: 40},
    generalCompetences: ["Communication"], specificCompetence: "Describe the water cycle",
    stages: [{name: "INTRODUCTION", durationMinutes: 5, teacherActivities: ["Ask about rain.", "Grace Tembo pours water."],
      learnerActivities: ["Answer."], assessmentCriteria: ["Evaluation: poor"], notes: "x"}],
    remedialWork: "x", coveredContent: ["evaporation"],
  }, identity);
  assert.deepEqual(out, {
    schemaVersion: "3.0", header: {topic: "Water"}, generalCompetences: ["Communication"],
    specificCompetence: "Describe the water cycle", coveredContent: ["evaporation"],
    stages: [{name: "INTRODUCTION", durationMinutes: 5, teacherActivities: ["Ask about rain."],
      learnerActivities: ["Answer."], assessmentCriteria: []}],
  });
});

test("a value of the wrong kind is not copied", () => {
  const out = anonymizeLessonPlan({lessonGoal: {by: "Grace"}, materials: [{name: "x"}, "Chalk"], stages: "x", header: "x"});
  assert.deepEqual(out, {header: {}, materials: ["Chalk"]});
  assert.deepEqual(anonymizeLessonPlan(null), {});
});

test("cleaning twice gives the same copy", () => {
  const once = anonymizeLessonPlan(studioPlan, identity);
  assert.deepEqual(anonymizeLessonPlan(once, identity), once);
  assert.deepEqual(anonymizeLessonPlan(once), once);
});

test("a topic is kept whole or dropped whole, and a first name does not drop it", () => {
  const src = (topic) => cleanCoordSource({topic, klass: "5B", teacherName: "Grace Tembo", subject: "RE"}, identity);
  assert.deepEqual(src("Grace before meals"), {topic: "Grace before meals", klass: "Grade 5", subject: "RE"});
  assert.equal(src("Grace Tembo's lesson").topic, "");
  assert.equal(src("Life at Chipata Day Primary").topic, "");
  assert.deepEqual(cleanCoordSource(null), {});
});

test("a grade never names the class", () => {
  const g = (grade) => anonymizeLessonPlan({header: {grade}}).header.grade;
  assert.deepEqual(["G5", "Grade 7", "Form 1", "Reception", "7A", "Grade 5 Blue", "Form 2B", "3-4 years"].map(g),
    ["G5", "Grade 7", "Form 1", "Reception", "Grade 7", "Grade 5", "Form 2", "3-4 years"]);
});

console.log(`\ntemplatePrivacyCore: ${passed} tests passed.`);
