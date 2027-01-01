/**
 * The CONTENT columns of an OBC scheme: what fills an empty box.
 * Plain node: `node functions/teacherTools/schemeContent.test.js`
 */

const assert = require("node:assert/strict");
const {fillSchemeContent} = require("./schemeContent");

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log(`  ok  ${name}`);
}

const TOPICS = [{contentRows: [
  {codes: ["11.6.1.1", "11.6.1.3"], knowledge: ["Gradient", "Mid point"], skills: ["Calculation of gradient"], values: ["Curiosity"]},
  {codes: ["11.6.5.1"], knowledge: ["Parallel lines"], skills: [], values: []},
]}];
const fill = (week, term = 1) => fillSchemeContent({header: {term}, weeks: [week]}, TOPICS).weeks[0];

test("an empty box takes the syllabus text for the week's outcomes", () => {
  const w = fill({topic: "11.3 COORDINATE GEOMETRY", specificCompetences: ["11.6.1.3 Calculate the gradient"]});
  assert.deepEqual([w.knowledge, w.skills, w.values], [["Gradient", "Mid point"], ["Calculation of gradient"], ["Curiosity"]]);
});

test("what the model wrote stays", () => {
  const w = fill({topic: "T", specificCompetences: ["11.6.1.3 Calculate"], knowledge: ["Gradient"], skills: [], values: ["Accuracy"]});
  assert.deepEqual([w.knowledge, w.skills, w.values], [["Gradient"], ["Calculation of gradient"], ["Accuracy"]]);
});

test("a box the syllabus leaves empty stays empty, for the quality check to name", () => {
  const w = fill({topic: "T", specificCompetences: ["11.6.5.1 Find the gradients"]});
  assert.deepEqual([w.knowledge, w.skills, w.values], [["Parallel lines"], [], []]);
});

test("revision and exam weeks get words of their own; Term 3 covers the year", () => {
  const revision = fill({topic: "REVISION", subtopic: "All Topics Covered"});
  const exam = fill({topic: "END OF YEAR EXAM", subtopic: "All Topics"}, 3);
  for (const w of [revision, exam]) for (const k of ["knowledge", "skills", "values"]) assert.equal(w[k].length, 1);
  assert.deepEqual(revision.knowledge, ["All topics covered this term"]);
  assert.deepEqual(exam.knowledge, ["All topics covered this year"]);
  assert.match(exam.skills[0], /examination/);
});

test("with nothing for any teaching week, revision and exam weeks stay empty too", () => {
  const weeks = [{topic: "T", specificCompetences: ["9.9.9 x"]}, {topic: "REVISION"}];
  assert.deepEqual(fillSchemeContent({header: {}, weeks}, TOPICS).weeks.map((w) => w.values), [[], []]);
  weeks[0].specificCompetences = ["11.6.1.3 Calculate"];
  assert.equal(fillSchemeContent({header: {}, weeks}, TOPICS).weeks[1].values.length, 1);
});

test("no outline and no weeks are both fine, and the scheme given is not changed", () => {
  const scheme = {header: {}, weeks: [{topic: "T", specificCompetences: ["1.1.1 a"]}]};
  const out = fillSchemeContent(scheme, undefined);
  assert.deepEqual(out.weeks[0].knowledge, []);
  assert.equal(scheme.weeks[0].knowledge, undefined);
  assert.deepEqual(fillSchemeContent({header: {}}, []).weeks, []);
});

console.log(`\n${count} tests passed`);
