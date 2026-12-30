/** Run: node functions/teacherTools/repairLatexEscapes.test.js */
const assert = require("node:assert/strict");
const {repairLatexEscapes} = require("./repairLatexEscapes");

// What JSON.parse really makes of a model's single backslash.
const read = (json) => repairLatexEscapes(JSON.parse(json));
const B = "\\";

assert.deepEqual(read(`{"options":["${B}frac{3}{8}","${B}frac{1}{2}"]}`), {options: [`${B}frac{3}{8}`, `${B}frac{1}{2}`]});
assert.equal(read(`"4 ${B}times 5"`), `4 ${B}times 5`);
assert.equal(read(`"${B}text{cm}"`), `${B}text{cm}`);
assert.equal(read(`"angle ${B}beta"`), `angle ${B}beta`);
assert.equal(read(`"x ${B}neq 5"`), `x ${B}neq 5`);
assert.equal(read(`"${B}right)"`), `${B}right)`);
// Written properly already: untouched.
assert.equal(read(`"${B}${B}frac{3}{8}"`), `${B}frac{3}{8}`);
// Real tabs and new lines stay.
for (const s of ["Name:\tChanda", "one\ntwo", "a\ttext book", "line\nequal parts", "x\r\ny", "\timesheet"]) {
  assert.equal(repairLatexEscapes(s), s);
}
assert.deepEqual(repairLatexEscapes({n: 3, ok: true, none: null, deep: [{t: "\frac{1}{4}"}]}),
    {n: 3, ok: true, none: null, deep: [{t: `${B}frac{1}{4}`}]});
console.log("repairLatexEscapes: all assertions passed");
