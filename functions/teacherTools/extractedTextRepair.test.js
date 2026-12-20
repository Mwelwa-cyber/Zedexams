/**
 * extractedTextRepair — glyph substitutions left by CDC syllabus PDFs.
 * Run: node functions/teacherTools/extractedTextRepair.test.js
 */
const assert = require("node:assert");
const {repairExtractedText: r} = require("./extractedTextRepair");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

test("ligature: ff before a vowel or at a word end, fi otherwise", () => {
  assert.strictEqual(r("diÛerent"), "different");
  assert.strictEqual(r("staÛ."), "staff.");
  assert.strictEqual(r("Ûrst, Ünd"), "first, find");
  assert.strictEqual(r("speciÛc beneÛt"), "specific benefit");
});

test("dash, ellipsis and quotes", () => {
  assert.strictEqual(r("School Î pupils"), "School – pupils");
  assert.strictEqual(r("(forward, WestÈ)"), "(forward, West…)");
  assert.strictEqual(r("station?Ó ÒWhere"), "station?” “Where");
});

test("real capitals in French / Zambian-language text are left alone", () => {
  assert.strictEqual(r("ÎLE DE FRANCE"), "ÎLE DE FRANCE");
  assert.strictEqual(r("ÉCOLE"), "ÉCOLE");
});

test("clean text and non-strings pass through unchanged", () => {
  assert.strictEqual(r("Add fractions."), "Add fractions.");
  assert.strictEqual(r(null), null);
  assert.strictEqual(r(""), "");
});

console.log(`\n${passed} passed`);
