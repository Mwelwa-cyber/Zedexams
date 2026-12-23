/**
 * Which of a teacher's saved Schemes of Work / Weekly Forecasts a new lesson
 * plan is grounded on. The wrong one is worse than none: the prompt calls it
 * "the teacher's source of truth".
 *
 * Run: node functions/teacherTools/teacherPlanContext.test.js
 */
const assert = require("node:assert");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

let saved = [];
const query = {
  where: () => query,
  orderBy: () => query,
  limit: () => query,
  get: async () => ({docs: saved.map((d) => ({data: () => d}))}),
};
const modular = modularAdminModules({firestore: () => ({collection: () => query})});
const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  return modular[request] || realLoad.call(this, request, ...rest);
};
const {resolveTeacherPlanContext} = require("./teacherPlanContext");
Module._load = realLoad;

const scheme = (grade, subject, name, extra = {}) => ({
  tool: "scheme_of_work", status: "complete", inputs: {grade, subject, term: 1}, ...extra,
  output: {header: {}, weeks: [{week: 1, topic: `${name} one`}, {week: 2, topic: `${name} two`}]},
});
const forecast = (weekNumber, name) => ({
  tool: "weekly_forecast", status: "complete", inputs: {grade: "G5", subject: "mathematics"},
  output: {header: {weekNumber}, days: [{day: "Monday", topic: name}]},
});
const lesson = {ownerUid: "t1", grade: "Grade 5", subject: "Mathematics", term: "1", week: 2};
const resolve = (docs, over = {}) => {
  saved = docs;
  return resolveTeacherPlanContext({...lesson, ...over});
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

(async () => {
  await test("a scheme for a subject whose name contains this one is not used", async () => {
    const maths = scheme("F1", "mathematics", "Sets");
    const maths2 = scheme("F1", "mathematics_ii", "Matrices");
    const one = await resolve([maths2, maths], {grade: "Form 1"});
    assert.match(one, /Sets two/);
    assert.doesNotMatch(one, /Matrices/);
    assert.match(await resolve([maths, maths2], {grade: "Form 1", subject: "Mathematics II"}), /Matrices two/);
    assert.strictEqual(
        await resolve([scheme("F1", "literature_in_english", "Poems")], {grade: "Form 1", subject: "English"}), "");
  });

  await test("the same subject is found however it is written", async () => {
    for (const [stored, asked] of [
      ["english", "English Language"],
      ["fashion_fabrics", "Fashion & Fabrics"],
      ["integrated_science", "Science Syllabus (Grades 4-6)"],
      ["religious_education", "Religious Education 2044"],
      ["Mathematics", "mathematics"],
      ["home_economics", "Home Economics & Hospitality"],
      ["numeracy", "Mathematics and Science"],
    ]) {
      assert.match(await resolve([scheme("G5", stored, "Found")], {subject: asked}), /Found two/, asked);
    }
  });

  await test("Form 1 is not Grade 1", async () => {
    const form1 = scheme("F1", "mathematics", "Sets");
    assert.strictEqual(await resolve([form1], {grade: "Grade 1"}), "");
    assert.match(await resolve([form1], {grade: "Form 1"}), /Sets two/);
    assert.match(await resolve([scheme("", "mathematics", "Lib", {library: {gradeForm: "Form 1"}})], {grade: "F1"}), /Lib two/);
    assert.strictEqual(await resolve([form1], {grade: "Reception"}), "");
  });

  await test("the forecast for the lesson's week is found behind a newer one", async () => {
    const block = await resolve([forecast(3, "Next week"), forecast(2, "This week")]);
    assert.match(block, /This week/);
    assert.doesNotMatch(block, /Next week/);
  });

  await test("no forecast heading when there is nothing to put under it", async () => {
    const block = await resolve([forecast(3, "Next week"), scheme("G5", "mathematics", "Sets")]);
    assert.match(block, /SCHEME OF WORK/);
    assert.doesNotMatch(block, /WEEKLY FORECAST/);
    assert.strictEqual(await resolve([forecast(3, "Next week")]), "");
  });

  console.log(`\nteacherPlanContext: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
