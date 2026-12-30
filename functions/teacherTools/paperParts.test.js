/* Node tests for paperParts — a long paper written in parts and joined. */
"use strict";
const assert = require("node:assert/strict");
const {buildPaperBlueprint, validateBlueprint} = require("./paperBlueprint");
const {ASSESSMENT_BAND_SEED} = require("./assessmentBandsCore");
const {
  splitIntoParts, partDirective, joinParts, MAX_QUESTIONS_IN_ONE_CALL,
} = require("./paperParts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const plan = (over = {}) => buildPaperBlueprint({
  totalMarks: 60, durationMinutes: 90, topics: ["Plants", "Weather"],
  band: ASSESSMENT_BAND_SEED.junior_secondary, activityTypes: ["multiple_choice"],
  outcomesByTopic: {
    Plants: ["Name the parts of a plant", "Say what roots do"],
    Weather: ["Read a rain gauge", "Name the seasons"],
  },
  ...over,
});
const write = (part) => ({
  header: {title: "Test"},
  sections: part.blueprint.sections.map((s) => ({
    title: s.name || "A",
    questions: s.items.map((i) => ({prompt: `${i.topic}|${i.learningOutcome}|${i.activityType}`})),
  })),
  markingScheme: {notes: "One mark each."},
});
const keyOf = (i) => `${i.topic}|${i.learningOutcome}|${i.activityType}`;

test("a short paper is one call", () => {
  const bp = plan({totalMarks: MAX_QUESTIONS_IN_ONE_CALL});
  const parts = splitIntoParts(bp);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].blueprint, bp);
  assert.equal(partDirective(parts, 0), "");
  const paper = {sections: []};
  assert.equal(joinParts(parts, [paper], bp), paper);
});

test("a long paper is cut into sound plans that add up to the whole", () => {
  const bp = plan();
  const parts = splitIntoParts(bp);
  assert.equal(parts.length, 3);
  for (const part of parts) {
    assert.deepEqual(validateBlueprint(part.blueprint), []);
    assert.ok(part.blueprint.itemCount <= MAX_QUESTIONS_IN_ONE_CALL);
  }
  assert.equal(parts.reduce((n, p) => n + p.blueprint.totalMarks, 0), 60);
  const places = parts.flatMap((p) => p.sections.flatMap((s) => s.itemIndexes));
  assert.equal(new Set(places).size, 60);
});

test("joined, every question stands where the plan put it", () => {
  const bp = plan({
    totalMarks: 80, activityTypes: ["multiple_choice", "short_answer"],
    paperStructure: [
      {name: "A", questionTypes: ["multiple_choice"], marksShare: 60, marksPerQuestionHint: "1"},
      {name: "B", questionTypes: ["short_answer"], marksShare: 40, marksPerQuestionHint: "4"},
    ],
  });
  const parts = splitIntoParts(bp);
  assert.ok(parts.length > 1);
  const paper = joinParts(parts, parts.map(write), bp);
  assert.deepEqual(paper.sections.map((s) => s.questions.map((q) => q.prompt)),
      bp.sections.map((s) => s.items.map(keyOf)));
  assert.equal(paper.markingScheme.notes, "One mark each.");
});

test("a part that comes back short loses nothing that was written", () => {
  const bp = plan();
  const parts = splitIntoParts(bp);
  const written = parts.map(write);
  written[1].sections[0].questions.pop();
  assert.equal(joinParts(parts, written, bp).sections[0].questions.length, 59);
  // An unplanned section is kept as it is.
  written[2].sections.push({title: "Extra", questions: [{prompt: "x"}]});
  const paper = joinParts(parts, written, bp);
  assert.equal(paper.sections.flatMap((s) => s.questions).length, 60);
});

test("questions on one passage are never parted", () => {
  const bp = plan({
    totalMarks: 60, activityTypes: ["multiple_choice", "comprehension"],
    paperStructure: [
      {name: "A", questionTypes: ["multiple_choice"], marksShare: 60, marksPerQuestionHint: "1"},
      {name: "B", questionTypes: ["short_answer"], marksShare: 40, marksPerQuestionHint: "2"},
    ],
  });
  const parts = splitIntoParts(bp);
  const holding = parts.filter((p) => p.blueprint.sections
      .some((s) => s.items.some((i) => i.activityType === "comprehension")));
  assert.ok(parts.length > 1);
  assert.equal(holding.length, 1);
});

test("each writer is told which points the others cover", () => {
  const parts = splitIntoParts(plan());
  const text = partDirective(parts, 0);
  assert.match(text, /PART 1 OF 3/);
  assert.match(text, /- (Read a rain gauge|Say what roots do|Name the seasons)/);
});

console.log(`\n✓ paper parts — ${passed} tests passed`);
