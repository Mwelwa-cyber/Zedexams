const assert = require("node:assert/strict");
const {spreadAnswerKey} = require("./spreadAnswerKey");

const q = (n, at, more = {}) => {
  const options = ["one", "two", "three", "four"].map((w, i) => (i === at ? `right ${n}` : `${w} ${n} wrong`));
  return {type: "multiple_choice", prompt: `Question ${n}?`, options, answer: options[at], markingGuide: `Award 1 mark for ${"ABCD"[at]} only.`, ...more};
};
const paper = (keys) => ({title: "T", sections: [{title: "MCQ", questions: keys.map((k, i) => q(i + 1, k))}]});
const keyOf = (x) => x.options.indexOf(x.answer);

// The Form 2 Biology paper of 30 December 2026: B C C C C C B D D B.
const before = paper([1, 2, 2, 2, 2, 2, 1, 3, 3, 1]);
const {assessment, moved} = spreadAnswerKey(before);
const keys = assessment.sections[0].questions.map(keyOf);
assert.ok(moved > 0);
assert.equal(new Set(keys).size, 4, "every letter is used");
keys.forEach((k, i) => assert.ok(i < 2 || !(k === keys[i - 1] && k === keys[i - 2]), "never three in a row"));
assessment.sections[0].questions.forEach((x, i) => {
  assert.equal(x.answer, `right ${i + 1}`);
  assert.deepEqual([...x.options].sort(), [...before.sections[0].questions[i].options].sort());
  if (keyOf(x) !== keyOf(before.sections[0].questions[i])) assert.equal(x.markingGuide, "");
});
assert.deepEqual(spreadAnswerKey(before).assessment, assessment, "the same paper gets the same order");

// A spread paper is left alone.
const good = paper([0, 2, 1, 3, 1, 0, 3, 2]);
assert.equal(spreadAnswerKey(good).assessment, good);

// An answer given as a letter stays a letter, and still names the right option.
const lettered = paper([2, 2, 2, 2]);
lettered.sections[0].questions.forEach((x) => { x.right = x.answer; x.answer = "C"; });
spreadAnswerKey(lettered).assessment.sections[0].questions.forEach((x) => {
  assert.equal(x.options["ABCD".indexOf(x.answer)], x.right);
});

// Left as they are: numbers in order, "all of the above", words that name a letter, pictures.
const stay = [
  {options: ["5 cm", "10 cm", "15 cm", "20 cm"], answer: "15 cm"},
  {options: ["Iron", "Zinc", "All of the above", "Clay"], answer: "All of the above"},
  {markingGuide: "Option C is right because it dissolves."},
  {visual: {kind: "option_images", options: []}},
];
for (const more of stay) {
  const p = {sections: [{questions: [0, 1, 2, 3].map((n) => q(n, 2, more))}]};
  assert.equal(spreadAnswerKey(p).moved, 0, JSON.stringify(more));
}
assert.equal(spreadAnswerKey(null).moved, 0);
console.log("spreadAnswerKey: all assertions passed");
