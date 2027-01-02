/* Run: npm run test:syllabus-2013-pages */
const test = require("node:test");
const assert = require("node:assert/strict");
const PAGES = require("../data/syllabus-pages-2013.json");
const SYLLABUSES = require("../data/curriculum-data-2013.json");
const {syllabusName, sheetPages} = require("./syllabus2013Pages");
const {get2013CurriculumDataTopics} = require("./syllabiCurriculumData");

const MATHS = "Mathematics Syllabus (Grades 10-12, 2013)";

test("every stored syllabus and grade has pages, and nothing else does", () => {
  assert.deepEqual(Object.keys(PAGES).sort(), Object.keys(SYLLABUSES).sort());
  for (const [title, sheets] of Object.entries(SYLLABUSES)) {
    assert.ok(PAGES[title].name.includes("Syllabus"), title);
    assert.deepEqual(Object.keys(PAGES[title].grades).sort(), Object.keys(sheets).sort(), title);
  }
});

test("page numbers are whole and above zero", () => {
  for (const {grades} of Object.values(PAGES)) {
    for (const {pages = {}, topics = {}} of Object.values(grades)) {
      for (const page of [...Object.keys(pages).map(Number), ...Object.values(topics).flat()]) {
        assert.ok(Number.isInteger(page) && page > 0, String(page));
      }
      for (const [from, to] of Object.values(topics)) assert.ok(from <= to);
    }
  }
});

test("a code printed twice is read in printed order", () => {
  const grade5 = sheetPages("Home Economics Syllabus (Grades 5-7, 2013)", "Grade 5");
  assert.equal(grade5.next("5.1.1.1"), 2); // Food and Nutrition
  assert.equal(grade5.next("5.1.1.1"), 4); // Home Management
});

test("codes the document prints out of order keep their own page", () => {
  const page = (title, grade, code) => sheetPages(title, grade).next(code);
  assert.equal(page("Agricultural Science Syllabus (Grades 10-12, 2013)", "Grade 12", "12.5.6.1"), 59);
  assert.equal(page("Agricultural Science Syllabus (Grades 10-12, 2013)", "Grade 12", "12.5.7.1"), 58);
  assert.equal(page("Integrated Science Syllabus (Grades 1-7, 2013)", "Grade 5", "5.4.2.1"), 32);
  assert.equal(page("Chemistry Syllabus (Grades 10-12, 2013)", "Grade 12", "12.12.4.12"), 70);
});

test("an unknown code, grade or syllabus has no page", () => {
  assert.equal(sheetPages(MATHS, "Grade 11").next("11.99.1.1"), null);
  assert.equal(sheetPages(MATHS, "Grade 4").next("4.1.1"), null);
  assert.equal(sheetPages("No such syllabus", "Grade 4").topicSpan("Sets"), null);
  assert.equal(syllabusName("No such syllabus"), "");
});

test("RE 2046 is placed by topic", () => {
  const grade11 = sheetPages("Religious Education 2046 Syllabus (Grades 10-12, 2013)", "Grade 11");
  assert.deepEqual(grade11.topicSpan("JESUS’ TRIUMPH OVER DEATH"), [42, 44]);
  assert.equal(grade11.topicSpan("FASTING"), null);
});

test("nearly every topic of the parsed syllabuses knows its pages", () => {
  const topics = get2013CurriculumDataTopics().filter((t) => t.specificOutcomes.length);
  const placed = topics.filter((t) => t.pageSpan || Object.keys(t.outcomePages).length);
  assert.ok(topics.every((t) => t.syllabusName));
  assert.ok(placed.length / topics.length > 0.9, `${placed.length} of ${topics.length}`);
});
