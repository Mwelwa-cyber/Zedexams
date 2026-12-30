const assert = require("node:assert/strict");
const {pointerLetters} = require("./pointerLetters");

assert.deepEqual(pointerLetters("A plant cell, a line labelled P to the cell wall, Q to the nucleus and R to a chloroplast"), ["P", "Q", "R"]);
assert.deepEqual(pointerLetters("A heart. Letters at the end of thin lines: A = aorta; B = left ventricle."), ["A", "B"]);
for (const plain of ["A labelled human ear", "Outline of a maize plant with thick lines", "A bar magnet marked at one end", ""]) {
  assert.deepEqual(pointerLetters(plain), [], plain);
}
console.log("pointerLetters: all assertions passed");
