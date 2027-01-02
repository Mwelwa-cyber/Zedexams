const assert = require("node:assert/strict");
const {pointerLetters} = require("./pointerLetters");

assert.deepEqual(pointerLetters("A plant cell, a line labelled P to the cell wall, Q to the nucleus and R to a chloroplast"), ["P", "Q", "R"]);
assert.deepEqual(pointerLetters("A heart. Letters at the end of thin lines: A = aorta; B = left ventricle."), ["A", "B"]);
assert.deepEqual(pointerLetters("Letters at the end of thin lines: 1 = aorta; 2 = left ventricle. A heart in 2 colours, 3 cm wide"), ["1", "2"]);
for (const plain of ["A labelled human ear", "Outline of a maize plant with thick lines", "A bar magnet marked at one end", "A circle cut by lines into 3 parts", "",
  "No letters, numbers or label lines. The digestive system, lines to A = mouth"]) {
  assert.deepEqual(pointerLetters(plain), [], plain);
}
console.log("pointerLetters: all assertions passed");
