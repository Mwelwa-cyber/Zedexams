/* Run: npm run test:scheme-references */
const test = require("node:test");
const assert = require("node:assert/strict");
const {setSyllabusReferences, pagesLabel} = require("./schemeReferences");
const {get2013CurriculumDataTopics} = require("./syllabiCurriculumData");
const {buildOutlineFromTopics} = require("./schemeCurriculumOutline");

const outline = (grade, subject) =>
  buildOutlineFromTopics(get2013CurriculumDataTopics(), {grade, subject}).topics;
const plain = (text) => text.replace(/\u00a0/g, " ");
const refs = (weeks, topics, header = {}) =>
  setSyllabusReferences({header, weeks}, topics).weeks.map((w) => plain(w.references));

test("pages read as a teacher writes them", () => {
  assert.equal(pagesLabel([8]), "p.\u00a08");
  assert.equal(plain(pagesLabel([8, 7, 8])), "pp. 7-8");
  assert.equal(plain(pagesLabel([7, 9, 10])), "pp. 7, 9-10");
  assert.equal(pagesLabel([]), "");
});

test("each week gets the syllabus and the page of its outcomes, and no book", () => {
  const weeks = [
    {topic: "11.3 COORDINATE GEOMETRY", specificCompetences: ["11.6.1.2 Calculate the mid-point"], references: "Module p. 99"},
    {topic: "11.6 QUADRATIC EQUATIONS", specificCompetences: ["11.6.1.2 Solve quadratic equations"]},
    {topic: "11.5 and 11.7", specificCompetences: ["11.5.1.2 Sketch the graph", "11.15.1.1 Describe variation"]},
  ];
  assert.deepEqual(refs(weeks, outline("G11", "mathematics")), [
    "Mathematics Syllabus, Grades 10 to 12, p. 7",
    "Mathematics Syllabus, Grades 10 to 12, p. 8",
    "Mathematics Syllabus, Grades 10 to 12, pp. 8-9",
  ]);
  assert.equal(weeks[0].references, "Module p. 99", "the scheme passed in is not changed");
});

test("a week with no codes takes its topic's pages", () => {
  assert.deepEqual(refs([{topic: "JUDGEMENT"}], outline("G11", "religious_education_2046")),
      ["Religious Education 2046 Syllabus, Grades 10 to 12, pp. 29-30"]);
});

test("a code two topics share is not guessed at", () => {
  const topics = [
    {topic: "Cooking", syllabusName: "S", outcomePages: {"5.1.1.1": [2]}},
    {topic: "Sewing", syllabusName: "S", outcomePages: {"5.1.1.1": [8]}},
  ];
  const week = (topic) => ({topic, specificCompetences: ["5.1.1.1 Name tools"]});
  assert.deepEqual(refs([week("Sewing"), week("Something else")], topics), ["S, p. 8", "S"]);
});

test("revision and exam weeks name the syllabus alone", () => {
  const weeks = [{topic: "REVISION", subtopic: "All Topics Covered"}, {topic: "END OF TERM EXAM"}];
  assert.deepEqual(refs(weeks, outline("G11", "mathematics")),
      Array(2).fill("Mathematics Syllabus, Grades 10 to 12"));
});

test("with no stored syllabus the grade and subject name it, without a page", () => {
  assert.deepEqual(refs([{topic: "8.1 SETS", references: "p. 12"}], [], {grade: "8", subject: "Mathematics"}),
      ["Grade 8 Mathematics Syllabus"]);
});
