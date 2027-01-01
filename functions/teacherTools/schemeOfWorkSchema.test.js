/**
 * Unit tests for the v2 scheme-of-work validator (official 9-column shape).
 * Plain node, repo convention: `node functions/teacherTools/schemeOfWorkSchema.test.js`
 */

const assert = require("node:assert/strict");
const {
  SCHEMA_VERSION,
  validateSchemeOfWork,
  tidyClassTestStandard,
} = require("./schemeOfWorkSchema");

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name}\n      ${err.message}`);
  }
}

const goodWeek = {
  week: 1,
  topic: "4.1 THE HUMAN BODY",
  subtopic: "4.1.1 The Respiratory System",
  specificCompetences: ["4.1.1.1 Demonstrate understanding of the respiratory system"],
  learningActivities: ["Describing the respiratory system", "Drawing the human respiratory system"],
  expectedStandard: "Understanding of the respiratory system demonstrated satisfactorily",
  methods: ["Exposition", "Q & A", "Group work"],
  tlAids: ["Charts", "Models", "Science Module"],
  references: "Grade 4 Science Syllabus p.1",
};

const goodHeader = {
  school: "Kalulu Primary",
  teacherName: "Mrs Zulu",
  grade: "4",
  subject: "Integrated Science",
  term: 1,
  numberOfWeeks: 12,
  year: "2026",
  periodsPerWeek: "6 periods × 40 minutes",
  mediumOfInstruction: "English",
};

test("valid official-shape scheme passes and is normalised", () => {
  const res = validateSchemeOfWork({header: goodHeader, weeks: [goodWeek]});
  assert.equal(res.ok, true);
  assert.equal(res.value.schemaVersion, SCHEMA_VERSION);
  assert.equal(res.value.header.grade, "4");
  assert.equal(res.value.weeks[0].week, 1);
  assert.deepEqual(res.value.weeks[0].methods, ["Exposition", "Q & A", "Group work"]);
});

test("curriculum defaults to cbc, and 'previous'/'2013' map to obc", () => {
  const cbc = validateSchemeOfWork({header: goodHeader, weeks: [goodWeek]});
  assert.equal(cbc.value.header.curriculum, "cbc", "absent curriculum defaults to cbc");

  const obc = validateSchemeOfWork({
    header: {...goodHeader, curriculum: "previous"},
    weeks: [goodWeek],
  });
  assert.equal(obc.value.header.curriculum, "obc");

  const byFramework = validateSchemeOfWork({
    header: {...goodHeader, curriculum: undefined, framework: "2013"},
    weeks: [goodWeek],
  });
  assert.equal(byFramework.value.header.curriculum, "obc", "framework 2013 → obc");
});

test("OBC week with empty activities + standard still validates", () => {
  const res = validateSchemeOfWork({
    header: {...goodHeader, curriculum: "obc"},
    weeks: [{
      ...goodWeek,
      specificCompetences: ["4.1.1.1 Describe the respiratory system"],
      learningActivities: [],
      expectedStandard: "",
    }],
  });
  assert.equal(res.ok, true, "OBC omits activities + standard without failing");
  assert.deepEqual(res.value.weeks[0].learningActivities, []);
  assert.equal(res.value.weeks[0].expectedStandard, "");
  assert.equal(res.value.header.curriculum, "obc");
});

test("weekNumber and class fallbacks are accepted (older drafts)", () => {
  const res = validateSchemeOfWork({
    header: {...goodHeader, grade: undefined, class: "Grade 5"},
    weeks: [{...goodWeek, week: undefined, weekNumber: 3}],
  });
  assert.equal(res.ok, true);
  assert.equal(res.value.header.grade, "Grade 5");
  assert.equal(res.value.weeks[0].week, 3);
});

test("missing week numbers fall back to position", () => {
  const res = validateSchemeOfWork({
    header: goodHeader,
    weeks: [
      {...goodWeek, week: undefined},
      {...goodWeek, week: undefined, topic: "4.2 NUTRITION & HEALTH"},
    ],
  });
  assert.equal(res.value.weeks[0].week, 1);
  assert.equal(res.value.weeks[1].week, 2);
});

test("academicYear is accepted as year fallback", () => {
  const res = validateSchemeOfWork({
    header: {...goodHeader, year: undefined, academicYear: "2025"},
    weeks: [goodWeek],
  });
  assert.equal(res.value.header.year, "2025");
});

test("junk values are normalised, never crash", () => {
  const res = validateSchemeOfWork({
    header: goodHeader,
    weeks: [{
      week: "one",
      topic: "   ",
      subtopic: 7,
      specificCompetences: "not-an-array",
      learningActivities: [null, "  Real activity  ", ""],
      expectedStandard: null,
      methods: [42],
      tlAids: undefined,
      references: false,
    }],
  });
  assert.equal(res.ok, true);
  const w = res.value.weeks[0];
  assert.equal(w.week, 1);
  assert.equal(w.topic, "Week 1");
  assert.equal(w.subtopic, "");
  assert.deepEqual(w.specificCompetences, []);
  assert.deepEqual(w.learningActivities, ["Real activity"]);
  assert.deepEqual(w.methods, []);
  assert.deepEqual(w.tlAids, []);
  assert.equal(w.references, "");
});

test("the OBC content columns are kept and cleaned; a CBC week gains none", () => {
  const res = validateSchemeOfWork({
    header: goodHeader,
    weeks: [{...goodWeek, knowledge: [" Gradient ", ""], skills: "Calculation of gradient", values: null}, goodWeek],
  });
  const [obc, cbc] = res.value.weeks;
  assert.deepEqual([obc.knowledge, obc.skills, obc.values], [["Gradient"], ["Calculation of gradient"], []]);
  for (const key of ["knowledge", "skills", "values"]) assert.equal(key in cbc, false);
});

test("per-week source is normalised to a known label", () => {
  const res = validateSchemeOfWork({
    header: goodHeader,
    weeks: [
      {...goodWeek, source: "syllabi_studio"},
      {...goodWeek, source: "MODULE"},
      {...goodWeek, source: "general"},
      {...goodWeek, source: "nonsense value"},
      {...goodWeek},
    ],
  });
  assert.equal(res.ok, true);
  assert.equal(res.value.weeks[0].source, "syllabi_studio");
  assert.equal(res.value.weeks[1].source, "uploaded_module");
  assert.equal(res.value.weeks[2].source, "ai_inferred");
  assert.equal(res.value.weeks[3].source, "");
  assert.equal(res.value.weeks[4].source, "");
});

test("empty weeks fails validation", () => {
  const res = validateSchemeOfWork({header: goodHeader, weeks: []});
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /no weeks/i.test(e)));
});

test("missing grade and subject are reported", () => {
  const res = validateSchemeOfWork({header: {}, weeks: [goodWeek]});
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /grade/.test(e)));
  assert.ok(res.errors.some((e) => /subject/.test(e)));
});

test("null/garbage payload returns a usable value, never crashes the runner", () => {
  // generateSchemeOfWork stamps scheme.header.* unconditionally before the
  // ok-check, so a missing `value` here would throw and strand the generation
  // doc in status:"generating". Every malformed shape must still carry a value.
  for (const bad of [null, undefined, "a string", 42, true, []]) {
    const res = validateSchemeOfWork(bad);
    assert.equal(res.ok, false, `ok should be false for ${JSON.stringify(bad)}`);
    assert.ok(res.value, `value must be present for ${JSON.stringify(bad)}`);
    assert.ok(res.value.header, "value.header must exist so the runner can stamp it");
    assert.deepEqual(res.value.weeks, []);
    assert.equal(res.value.schemaVersion, SCHEMA_VERSION);
  }
});

test("rewrites a bare \"CLASS TEST administered\" bullet as a proper class test activity", () => {
  const res = validateSchemeOfWork({
    header: goodHeader,
    weeks: [{
      ...goodWeek,
      subtopic: "4.1.2 Blood Circulatory System (cont.)",
      learningActivities: ["Calculating the pulse rate practically",
        "Making a model of the circulatory system", "CLASS TEST administered"],
      expectedStandard: "Pulse rate calculated correctly; CLASS TEST administered satisfactorily.",
    }],
  });
  const w = res.value.weeks[0];
  assert.deepEqual(w.learningActivities, ["Calculating the pulse rate practically",
    "Making a model of the circulatory system", "Class test on Blood Circulatory System"]);
  assert.equal(w.expectedStandard, "Pulse rate calculated correctly.");
});

test("the expected standard never keeps \"CLASS TEST administered\"", () => {
  const cases = [
    ["Properties of air identified and stated; CLASS TEST administered satisfactorily.",
      "Properties of air identified and stated."],
    ["Understanding of the blood circulatory system demonstrated appropriately; CLASS TEST administered",
      "Understanding of the blood circulatory system demonstrated appropriately"],
    ["Diseases identified; prevention methods listed; CLASS TEST administered",
      "Diseases identified; prevention methods listed"],
    ["Set operations applied and class test written successfully.", "Set operations applied."],
    ["Foods classified correctly", "Foods classified correctly"],
  ];
  for (const [input, want] of cases) {
    const got = tidyClassTestStandard(input);
    assert.equal(got, want);
    assert.doesNotMatch(got, /class\s*test/i);
  }
});

test("keeps one class test per week and leaves a named one as written", () => {
  const res = validateSchemeOfWork({
    header: goodHeader,
    weeks: [{
      ...goodWeek,
      learningActivities: ["Describing the respiratory system",
        "Class test on the respiratory system", "CLASS TEST administered"],
    }],
  });
  assert.deepEqual(res.value.weeks[0].learningActivities,
      ["Describing the respiratory system", "Class test on the respiratory system"]);
});

test("weeks without a class test are untouched", () => {
  const res = validateSchemeOfWork({header: goodHeader, weeks: [goodWeek]});
  assert.deepEqual(res.value.weeks[0].learningActivities, goodWeek.learningActivities);
  assert.equal(res.value.weeks[0].expectedStandard, goodWeek.expectedStandard);
});

console.log(`\n─── ${passed + failed} tests · ${passed} passed · ${failed} failed ───`);
if (failed > 0) process.exit(1);
