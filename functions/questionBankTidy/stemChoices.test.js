/**
 * Taking the choices out of the words of a question that also has them as choices.
 * Run: node functions/questionBankTidy/stemChoices.test.js
 */

const assert = require("node:assert");
const {withoutTypedChoices} = require("./stemChoicesCore");

const text = (t, marks) => ({type: "text", text: t, ...(marks ? {marks} : {})});
const half = (num, den, whole = "") => ({type: "mathFraction", attrs: {whole, num: String(num), den: String(den)}});
const doc = (...paragraphs) => JSON.stringify({type: "doc", content: paragraphs.map((content) => ({type: "paragraph", attrs: {textAlign: null}, content}))});
const q = (words, options, over = {}) => ({type: "mcq", text: words, options, correctAnswer: 0, ...over});

const tests = {
  "the choices go and the question stays, in words and in a document": () => {
    const options = ["K82.50", "K17.50", "K17.00"];
    const asked = "She buys a book for K32.50. How much change does she get?";
    assert.equal(withoutTypedChoices(q(`${asked} A. K82.50 B. K17.50 C. K17.00`, options)), asked);
    assert.equal(withoutTypedChoices(q(`${asked}\n(a) K82.50\n(b) K17.50\n(c) K17.00`, options)), asked);
    const twice = doc([text("Which is "), text("not", [{type: "bold"}]), text(" an angle that is:  A. Less than 90° B. Equal to 90°")], [text("C. Between 90° and 180°")]);
    assert.equal(withoutTypedChoices(q(twice, ["Less than 90°", "Equal to 90°", "Between 90° and 180°"])),
      doc([text("Which is "), text("not", [{type: "bold"}]), text(" an angle that is:")]));
  },

  "fractions in the question stay, and those in the choices go": () => {
    const twice = doc([text("Which fraction is the same as "), half(2, 4), text(" ? A. "), half(1, 4), text(" B. "), half(1, 2), text(" C. "), half(3, 4)]);
    const once = doc([text("Which fraction is the same as "), half(2, 4), text(" ?")]);
    assert.equal(withoutTypedChoices(q(twice, ["1/4", "1/2", "3/4"])), once);
    assert.equal(withoutTypedChoices(q(twice, [doc([half(1, 4)]), "<p>1/2</p>", "3/4"])), once);
    assert.equal(withoutTypedChoices(q(doc([text(twice)]), ["1/4", "1/2", "3/4"])), once, "wrapped twice");
  },

  "nothing goes when the end is not the question's own choices, all of them and in order": () => {
    const seeds = "Arrange in order: A. seed B. seedling C. tree";
    for (const [words, options] of [
      [seeds, ["A, B, C", "C, B, A", "B, A, C"]],
      [seeds, ["seed", "tree", "seedling"]],
      [seeds, ["seed", "seedling"]],
      [seeds, ["seed", "seedling", "tree", "leaf"]],
      [seeds, []],
      [`${seeds}. Which is last?`, ["seed", "seedling", "tree"]],
      ["A. seed B. seedling C. tree", ["seed", "seedling", "tree"]], // nothing would be left
      ["Is a seed bigger than b tree", ["seed bigger than", "tree"]],
      ["Choose. A. 1.5 B. 15", ["15", "1.5"]],
      ["<p>Pick one: A. red B. blue</p>", ["red", "blue"]],
      ["{\"type\":\"doc\", cut off A. red B. blue", ["red", "blue"]],
      ["Which one? A. red B. blue", ["red", ""]],
    ]) assert.equal(withoutTypedChoices(q(words, options)), null, words);
    assert.equal(withoutTypedChoices(q("Which one? A. red B. blue", ["red", "blue"], {optionMedia: [{imageUrl: "x"}, null]})), null);
    for (const broken of [null, {}, q(5, ["a", "b"]), q("Pick", [null, 2])]) assert.equal(withoutTypedChoices(broken), null);
  },

  "done once, there is nothing left to do": () => {
    const options = ["5", "7", "4"];
    const once = withoutTypedChoices(q(doc([text("Which of these is a factor of 12? A. 5 B. 7 C. 4")]), options));
    assert.ok(once);
    assert.equal(withoutTypedChoices(q(once, options)), null);
  },
};

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  ✗ ${name}\n    ${err.stack}`);
  }
}
if (failed) process.exit(1);
console.log(`\ntyped choices: ${Object.keys(tests).length} passed`);
