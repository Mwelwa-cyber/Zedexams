/**
 * No question asked twice in one paper. The questions are from a real Grade 7
 * Integrated Science paper of 60, which asked about a radio at 40 and at 50.
 * Run: npm run test:paper-repeats
 */
"use strict";

const assert = require("node:assert/strict");
const {
  findRepeats, repeatsToRewrite, rewriteDirective, putRewrites,
} = require("./paperRepeats");
const {validateAssessment} = require("./assessmentSchema");
const {withWholeCount} = require("./paperParts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const mcq = (prompt, answer, more = {}) => ({
  type: "multiple_choice", prompt, answer, marks: 1, markingGuide: answer,
  options: [answer, "First wrong", "Second wrong", "Third wrong"],
  topic: "Materials and energy", bloomLevel: "remember", difficulty: "recall",
  activityType: "multiple_choice", learningOutcome: "Say how energy changes", ...more,
});
const MAGNET = mcq("A pupil wants to separate iron filings from a mixture of iron filings and sand. " +
  "Which method should the pupil use?", "Using a magnet");
const RADIO = mcq("When Mutinta switches on a radio, electrical energy is converted into …", "sound energy");
const RADIO_AGAIN = mcq("A radio converts electrical energy into …", "sound energy");
const OTHERS = [
  mcq("Chanda dissolved sugar in water and wanted to get the sugar back. Which method should she use?", "Evaporation"),
  mcq("In which part of the alimentary canal is most of the digested food absorbed into the blood?", "Small intestine"),
  mcq("Water and minerals from digested food are mainly absorbed in the …", "Large intestine"),
  mcq("When a person uses a hand-cranked torch, the energy changes that take place are …",
      "kinetic energy → electrical energy → light energy"),
  mcq("Mrs Phiri uses a charcoal iron to press her chitenge. In this process, the energy conversions " +
    "that take place are …", "chemical energy → heat energy"),
  mcq("Mrs Phiri boiled salty water in an open pan until all the water disappeared. What remained in the pan?",
      "Salt crystals"),
  mcq("In a flower, the part that develops into a fruit after fertilisation is the …", "Ovary"),
  mcq("In flowering plants, fertilisation takes place when …", "pollen grains join with the ovule inside the ovary"),
  mcq("Energy is defined as the ability to …", "do work"),
];
const MAGNET_AGAIN = mcq("A teacher mixed iron filings with sand and asked pupils to separate them. Which " +
  "property of iron filings makes it possible to separate them from sand using a magnet?",
"Iron filings are attracted to a magnet but sand is not.");
const paper = (questions, more = {}) => [{title: "Section A", questions, ...more}];
const PAPER = paper([MAGNET, ...OTHERS.slice(0, 5), RADIO, MAGNET_AGAIN, ...OTHERS.slice(5), RADIO_AGAIN]);

console.log("paperRepeats");

test("the same thing in other words is found, and nothing else is", () => {
  assert.deepEqual(findRepeats(PAPER), [{first: 0, again: 7}, {first: 6, again: 12}]);
});

test("the same words with other numbers are another sum", () => {
  const area = (l, w) => mcq(`Find the area of a rectangle of length ${l} cm and width ${w} cm.`, `${l * w} square centimetres`);
  assert.deepEqual(findRepeats(paper([area(5, 3), area(7, 4)])), []);
  const shape = (base) => mcq("Work out the area of the shape below.", "24 square centimetres",
      {visual: {kind: "shape", libraryKey: "parallelogramh", params: {base}}});
  assert.deepEqual(findRepeats(paper([shape("6 cm"), shape("8 cm")])), []);
});

test("one instruction over different words is not a repeat", () => {
  const spelt = (word) => mcq("Choose the word that is spelt correctly.", word);
  assert.deepEqual(findRepeats(paper([spelt("receive"), spelt("separate"), spelt("calendar")])), []);
  const tf = (prompt) => mcq(prompt, "True", {type: "true_false", options: ["True", "False"]});
  assert.deepEqual(findRepeats(paper([tf("Copper wire is a good conductor of electricity."),
    tf("Iron wire is a good conductor of electricity.")])), []);
  const capital = (c, a) => mcq(`What is the capital city of ${c}?`, a);
  assert.deepEqual(findRepeats(paper([capital("Zambia", "Lusaka"), capital("Malawi", "Lilongwe")])), []);
});

test("an answer given as a letter is read as its choice", () => {
  const lettered = {...RADIO_AGAIN, options: ["light energy", "sound energy", "heat energy", "kinetic energy"], answer: "B"};
  assert.equal(findRepeats(paper([RADIO, lettered])).length, 1);
});

test("the later one is written again, or ours when the later is from the bank", () => {
  const prompts = (keep) => repeatsToRewrite(PAPER, keep).map((t) => t.place.question.prompt);
  assert.deepEqual(prompts(), [MAGNET_AGAIN.prompt, RADIO_AGAIN.prompt]);
  assert.deepEqual(prompts(new Set([RADIO_AGAIN])), [MAGNET_AGAIN.prompt, RADIO.prompt]);
  assert.deepEqual(prompts(new Set([RADIO, RADIO_AGAIN])), [MAGNET_AGAIN.prompt]);
  // A question on a passage cannot be swapped for one that is not.
  assert.deepEqual(repeatsToRewrite(paper([RADIO, RADIO_AGAIN], {passage: {text: "A radio…"}})), []);
});

test("the writer is told what each has to fit and what is there already", () => {
  const text = rewriteDirective(PAPER, repeatsToRewrite(PAPER));
  assert.match(text, /Write 2 replacement questions/);
  assert.match(text, /REPLACEMENT 2 — set "replaces" to 2:\n- Worth exactly 1 mark; structure: multiple_choice/);
  assert.match(text, /- When Mutinta switches on a radio.*\(sound energy\)/);
  assert.doesNotMatch(text, /^- A radio converts/m);
});

const fresh = (replaces, prompt, answer) => ({
  replaces, prompt, answer, markingGuide: answer, options: ["Wrong a", answer, "Wrong b", "Wrong c"],
});

test("new questions take the places of the old, worth the same", () => {
  const targets = repeatsToRewrite(PAPER);
  const {sections, replaced} = putRewrites(PAPER, targets, {questions: [
    fresh(2, "Which energy is stored in a stretched rubber band?", "Elastic potential energy"),
    fresh(1, "Which of these is a mixture of two metals?", "Brass"),
  ]}, validateAssessment);
  assert.equal(replaced, 2);
  assert.equal(sections[0].questions.length, PAPER[0].questions.length);
  assert.equal(sections[0].questions[7].answer, "Brass");
  assert.equal(sections[0].questions[12].marks, 1);
  assert.equal(sections[0].questions[12].topic, "Materials and energy");
  assert.deepEqual(findRepeats(sections), []);
});

test("an unusable one, or one more repeat, leaves the question that was there", () => {
  const targets = repeatsToRewrite(PAPER);
  for (const questions of [
    [], null, [fresh(1, "", "Brass")],
    [{...fresh(1, "Which of these is a mixture of two metals?", "Brass"), options: ["Brass", "Iron"]}],
    [fresh(2, "A radio that is switched on changes electrical energy into …", "sound energy")],
  ]) {
    const out = putRewrites(PAPER, targets, {questions}, validateAssessment);
    assert.equal(out.replaced, 0);
    assert.equal(out.sections, PAPER);
  }
});

test("the cover says how many questions the whole paper has", () => {
  const say = (instructions) => withWholeCount({title: "T", instructions}, 60).instructions;
  assert.equal(say("There are 18 questions in this paper. Answer ALL of them."),
      "There are 60 questions in this paper. Answer ALL of them.");
  assert.equal(say("This paper has 18 questions."), "This paper has 60 questions.");
  assert.equal(say("There are 20 questions in Section A. Answer any 5 questions."),
      "There are 20 questions in Section A. Answer any 5 questions.");
  assert.equal(withWholeCount(null, 60), null);
});

console.log(`\n✓ paper repeats — ${passed} tests passed`);
