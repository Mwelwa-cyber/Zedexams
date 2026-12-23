const assert = require("node:assert");
const {optionKey, mathsSignature} = require("./quizTextCompare");

const distinct = (options) => new Set(options.map(optionKey)).size === options.length;
for (const options of [
  ["-8", "8", "-2", "2"],
  ["<", ">", "=", "+"],
  ["2x - 3", "2x + 3", "3x - 2", "3 - 2x"],
  ["1.5", "15", "0.15", "1/5"],
]) {
  assert.ok(distinct(options), `${options.join(" | ")} are four different answers`);
}
assert.ok(!distinct(["Lusaka", " lusaka "]), "case and spacing alone are not a difference");

const differ = (a, b) => assert.notEqual(mathsSignature(a), mathsSignature(b), `${a} / ${b}`);
const same = (a, b) => assert.equal(mathsSignature(a), mathsSignature(b), `${a} / ${b}`);
differ("-125", "125");
differ("A square has 4 sides", "A square has 3 sides");
differ("100, 200, 300", "300, 200, 100");
differ("What is 5 + 3?", "What is 5 - 3?");
differ("150 < 200", "150 > 200");
same("a well-known farmer", "a well known farmer");
same("The mother-in-law went home.", "the mother in law went home");
same("−5", "-5");

console.log("✓ quizTextCompare assertions passed.");
