/**
 * functions/topicQuiz/topicQuizIndexCore.test.js → test:topic-quiz-index
 *
 * Plain node. The index only ever records where a tagged question lives, so
 * the assertions that matter are: the right questions get in, the wrong ones
 * stay out, and nothing about a question is changed on the way.
 */
"use strict";

const assert = require("node:assert/strict");
const core = require("./topicQuizIndexCore");

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
}

console.log("topic quiz index core");

const mcq = (id, topic, extra = {}) => ({
  id, topic, type: "mcq", text: `<p>Question ${id}</p>`,
  options: ["A one", "B two", "C three", "D four"], correctAnswer: 1, ...extra,
});

function entry({quizId, year, grade = "Grade 7", subject = "Integrated Science", questions, freeTo, quiz = {}}) {
  return {
    paper: {id: `paper-${quizId}`, quizId, year, grade, subject, status: "published",
      ...(freeTo ? {freeSet: {toQuestion: freeTo}} : {})},
    quiz: {isPublished: true, publicAccess: true, subject, ...quiz},
    questions,
  };
}

test("topic keys group spelling and spacing", () => {
  assert.equal(core.topicKey("Plants"), "plants");
  assert.equal(core.topicKey("  plants "), "plants");
  assert.equal(core.topicKey("Fruits and  Seeds"), "fruits-and-seeds");
  assert.equal(core.topicKey(""), "");
  assert.equal(core.topicKey(null), "");
});

test("index doc ids are grade and subject", () => {
  assert.equal(core.indexDocId("Grade 7", "Integrated Science"), "7_integrated-science");
  assert.equal(core.indexDocId("", "Maths"), "");
});

test("an untagged question is left out", () => {
  assert.deepEqual(core.topicEligibility(mcq("q1", "")), {ok: false, reason: "no_topic"});
});

test("questions that lean on a passage or a page are left out", () => {
  assert.equal(core.topicEligibility(mcq("q", "Plants", {passageId: "p1"})).reason, "passage");
  assert.equal(core.topicEligibility(mcq("q", "Plants", {sharedInstruction: "Use the map"})).reason, "context");
  assert.equal(core.topicEligibility(mcq("q", "Plants", {tickPage: {url: "x"}})).reason, "tick_page");
  assert.equal(core.topicEligibility(mcq("q", "Plants", {subParts: [{}]})).reason, "sub_parts");
  assert.equal(core.topicEligibility(mcq("q", "Plants", {requiresReview: true})).reason, "needs_review");
  assert.equal(core.topicEligibility(mcq("q", "Plants", {correctAnswer: 9})).reason, "no_key");
  assert.equal(core.topicEligibility(mcq("q", "Plants", {type: "short"})).reason, "not_mcq");
});

test("pictures and tables stay in, because the paper runner draws them", () => {
  assert.equal(core.topicEligibility(mcq("q", "Plants", {imageUrl: "https://x/y.png"})).ok, true);
  assert.equal(core.topicEligibility(mcq("q", "Plants", {
    tableData: {headers: ["a"], rows: [{cells: ["1"]}]},
  })).ok, true);
});

test("a topic needs enough questions before it is offered", () => {
  const few = entry({quizId: "qa", year: 2019, questions: [1, 2, 3, 4].map((n) => mcq(`q${n}`, "Plants"))});
  const out = core.buildTopicIndex([few]);
  assert.equal(out.docs.size, 0);
  assert.deepEqual(out.catalog.grades, []);
});

test("questions from several papers meet under one topic", () => {
  const a = entry({quizId: "qa", year: 2019, questions: [1, 2, 3].map((n) => mcq(`a${n}`, "Plants"))});
  const b = entry({quizId: "qb", year: 2021, questions: [1, 2, 3].map((n) => mcq(`b${n}`, " plants"))});
  const {docs, catalog} = core.buildTopicIndex([a, b]);
  const doc = docs.get("7_integrated-science");
  assert.ok(doc, "the grade and subject doc exists");
  assert.equal(doc.topics.length, 1);
  const t = doc.topics[0];
  assert.equal(t.key, "plants");
  assert.equal(t.label, "Plants");
  assert.equal(t.count, 6);
  assert.equal(t.papers, 2);
  // Newest paper first.
  assert.equal(t.refs[0].quizId, "qb");
  assert.equal(t.refs[0].source, "2021 past paper");
  assert.equal(catalog.grades[0].grade, "7");
  assert.equal(catalog.grades[0].subjects[0].topics[0].count, 6);
  assert.equal(catalog.grades[0].subjects[0].topics[0].refs, undefined, "the catalog carries no refs");
});

test("refs record the free set by printed position", () => {
  const qs = [1, 2, 3, 4, 5, 6].map((n) => mcq(`q${n}`, "Plants"));
  const {docs} = core.buildTopicIndex([entry({quizId: "qa", year: 2020, questions: qs, freeTo: 3})]);
  const t = docs.get("7_integrated-science").topics[0];
  assert.equal(t.freeCount, 3);
  const byId = Object.fromEntries(t.refs.map((r) => [r.id, r]));
  assert.equal(byId.q3.free, true);
  assert.equal(byId.q4.free, false);
  assert.equal(byId.q4.n, 4);
});

test("only published, public quizzes whose subject matches are indexed", () => {
  const qs = [1, 2, 3, 4, 5].map((n) => mcq(`q${n}`, "Plants"));
  const hidden = entry({quizId: "qa", year: 2020, questions: qs, quiz: {publicAccess: false}});
  const draft = entry({quizId: "qb", year: 2020, questions: qs, quiz: {isPublished: false}});
  const wrong = entry({quizId: "qc", year: 2020, questions: qs, quiz: {subject: "Mathematics"}});
  assert.equal(core.buildTopicIndex([hidden, draft, wrong]).docs.size, 0);
});

test("the index never copies a question's words or options", () => {
  const qs = [1, 2, 3, 4, 5].map((n) => mcq(`q${n}`, "Plants"));
  const {docs} = core.buildTopicIndex([entry({quizId: "qa", year: 2020, questions: qs})]);
  const ref = docs.get("7_integrated-science").topics[0].refs[0];
  assert.deepEqual(Object.keys(ref).sort(), ["free", "id", "n", "quizId", "source", "year"]);
});

test("skipped questions are counted by reason", () => {
  const qs = [mcq("q1", ""), mcq("q2", "Plants", {passageId: "p"})];
  const {skipped} = core.buildTopicIndex([entry({quizId: "qa", year: 2020, questions: qs})]);
  assert.equal(skipped.no_topic, 1);
  assert.equal(skipped.passage, 1);
});

if (failures) {
  console.error(`topic quiz index core — ${failures} failed`);
  process.exit(1);
}
console.log("topic quiz index core — all passed");
