/**
 * The KNOWLEDGE / SKILLS / VALUES reader for the 2013 syllabus sheets.
 * Plain node: `node functions/teacherTools/syllabus2013Content.test.js`
 */

const assert = require("node:assert/strict");
const {outcomeCodes, appendContentRow, finishContentRows} = require("./syllabus2013Content");
const {get2013CurriculumDataTopics} = require("./syllabiCurriculumData");

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log(`  ok  ${name}`);
}
const read = (...rows) => {
  const out = [];
  for (const [outcomes, ...cells] of rows) appendContentRow(out, outcomes, cells);
  return finishContentRows(out);
};

test("outcomeCodes finds every code and mends the scanned ones", () => {
  assert.deepEqual(outcomeCodes("10.1.3..5 Name 10.4.2 .1 State 2.5 litres"), ["10.1.3.5", "10.4.2.1"]);
});

test("a row gives three tidy lists, tied to its outcome codes", () => {
  assert.deepEqual(read(["11.1.1 Work with errors", "• Limits • Tolerance", "• Computation of error.", "• Accuracy"]), [
    {codes: ["11.1.1"], knowledge: ["Limits", "Tolerance"], skills: ["Computation of error"], values: ["Accuracy"]},
  ]);
});

test("a row without its own code carries on the row above, phrase and all", () => {
  assert.deepEqual(read(
      ["11.3.1.2 Explain", "• Solving by Factorisation,", "• Computation of quadratic", "• Accuracy in"],
      ["by formula 11.3.2.1 Solve", "graphical method • Application", "equations.", "finding roots."],
  ), [{
    codes: ["11.3.1.2", "11.3.2.1"],
    knowledge: ["Solving by Factorisation, graphical method", "Application"],
    skills: ["Computation of quadratic equations"],
    values: ["Accuracy in finding roots"],
  }]);
});

test("a sheet that slipped one column is read one column along", () => {
  assert.deepEqual(read(["", "3.1.1 Describe a set.", "• Sets and notation", "• Communication of set notation"]), [
    {codes: ["3.1.1"], knowledge: ["Sets and notation"], skills: ["Communication of set notation"], values: []},
  ]);
});

test("a phrase the page edge cut off is left out, and so is an empty row", () => {
  assert.deepEqual(read(["6.1.1 Express", "• Role play", "", "Knowledge and awareness of"])[0].values, []);
  assert.deepEqual(read(["6.1.2 State", "", "", ""]), []);
});

test("the stored syllabus: Grade 11 maths, gradient", () => {
  const rows = get2013CurriculumDataTopics()
      .find((t) => t.grade === "G11" && t.subject === "mathematics" && /COORDINATE/.test(t.topic)).contentRows;
  const row = rows.find((r) => r.codes.includes("11.3.3.1"));
  assert.ok(row.knowledge.includes("Gradient point form"));
  assert.ok(row.skills.includes("Calculation of gradient of a line segment"));
  assert.ok(row.values.includes("Curiosity in using distance and gradient formula"));
});

test("the stored syllabus: most outcomes have all three columns", () => {
  const keys = ["knowledge", "skills", "values"];
  let total = 0;
  const filled = {knowledge: 0, skills: 0, values: 0};
  for (const t of get2013CurriculumDataTopics()) {
    for (const code of new Set(t.specificOutcomes.flatMap((o) => outcomeCodes(o).slice(0, 1)))) {
      total += 1;
      const rows = t.contentRows.filter((r) => r.codes.includes(code));
      for (const k of keys) if (rows.some((r) => r[k].length)) filled[k] += 1;
    }
  }
  assert.ok(total > 2000, `outcomes read: ${total}`);
  const share = (k) => filled[k] / total;
  assert.ok(share("knowledge") > 0.9 && share("skills") > 0.6 && share("values") > 0.55,
      JSON.stringify({total, ...filled}));
});

console.log(`\n${count} tests passed`);
