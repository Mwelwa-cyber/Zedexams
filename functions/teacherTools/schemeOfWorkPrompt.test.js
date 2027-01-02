/**
 * Plain-node tests for schemeOfWorkPrompt.js — class-test wording and the
 * "What your school has" (school resources) lines.
 * Run: node functions/teacherTools/schemeOfWorkPrompt.test.js
 */

const assert = require("node:assert/strict");
const {
  SYSTEM_PROMPT_CBC,
  SYSTEM_PROMPT_PREVIOUS,
  pickSystemPrompt,
  buildUserPrompt,
  buildSchoolResourceLines,
} = require("./schemeOfWorkPrompt");
const {schoolResourcePromptLines} = require("./schoolResources");

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name}\n      ${err.message}`);
  }
}

const BASE = {grade: "G4", subject: "integrated_science", term: 1, numberOfWeeks: 13};

test("no prompt asks for \"CLASS TEST administered\"", () => {
  for (const text of [
    SYSTEM_PROMPT_CBC,
    SYSTEM_PROMPT_PREVIOUS,
    buildUserPrompt(BASE),
    buildUserPrompt({...BASE, curriculum: "previous"}),
  ]) {
    // The only allowed mention is the instruction never to write it.
    const asks = text.split("\n").filter((l) => /CLASS TEST administered/.test(l) &&
      !/never (write|mention)/i.test(l));
    assert.deepEqual(asks, []);
  }
});

test("CBC asks for a \"Class test on <subtopic>\" activity and keeps it out of the expected standard", () => {
  assert.match(SYSTEM_PROMPT_CBC, /Class test on/);
  const user = buildUserPrompt(BASE);
  assert.match(user, /Class test on <the subtopic/);
  assert.match(user, /Keep the test out of expectedStandard/);
  assert.match(user, /"expectedStandard": string, .*never mention a class test/);
});

test("only the OBC layout with Content asks for knowledge, skills and values", () => {
  const inputs = {...BASE, curriculum: "previous", obcLayout: "content"};
  const system = pickSystemPrompt(inputs);
  assert.match(system, /10-column format/);
  assert.match(system, /SPECIFIC OUTCOMES, CONTENT \(KNOWLEDGE, SKILLS, VALUES\), METHODS/);
  assert.match(system, /"Syllabus CONTENT"[^\n]*syllabus's own words/);
  assert.equal(pickSystemPrompt({...BASE, obcLayout: "content"}), SYSTEM_PROMPT_CBC);
  assert.equal(pickSystemPrompt({...BASE, curriculum: "previous"}), SYSTEM_PROMPT_PREVIOUS);
  const withContent = buildUserPrompt(inputs);
  const others = [
    buildUserPrompt({...BASE, curriculum: "previous"}),
    buildUserPrompt({...BASE, obcLayout: "content"}),
  ];
  for (const key of ["knowledge", "skills", "values"]) {
    assert.ok(withContent.includes(`"${key}": [string, ...]`), `Content asks for ${key}`);
    for (const other of others) assert.ok(!other.includes(`"${key}"`), `the others do not ask for ${key}`);
  }
  assert.ok(!/CONTENT|KNOWLEDGE|\n\n-/.test(SYSTEM_PROMPT_CBC + SYSTEM_PROMPT_PREVIOUS));
});

test("only CBC asks the model for references", () => {
  const of = (extra) => buildUserPrompt({...BASE, ...extra});
  assert.match(of({curriculum: "cbc"}), /"references": string, .*syllabus page \+ module/);
  assert.match(of({curriculum: "previous"}), /"references": "",/);
  assert.match(SYSTEM_PROMPT_CBC, /pupil's book \/ module for the grade in REF/);
  assert.doesNotMatch(SYSTEM_PROMPT_PREVIOUS, /pupil's book/);
});

test("the school's resource level reaches the prompt with the lesson plan's own lines", () => {
  for (const level of ["low", "basic", "full"]) {
    const user = buildUserPrompt({...BASE, resourceLevel: level});
    for (const line of schoolResourcePromptLines(level)) {
      assert.ok(user.includes(line), `${level}: shared line missing`);
    }
    assert.match(user, /- For this scheme:/);
  }
});

test("basic: T/L aids are teacher-made and local, no lab chemicals or wall charts", () => {
  const lines = buildSchoolResourceLines("basic").join(" ");
  assert.match(lines, /BASIC/);
  assert.match(lines, /teacher-made charts/);
  assert.match(lines, /free local materials/);
  assert.match(lines, /iodine solution, lime\s+water/);
  assert.match(lines, /large\s+printed wall charts/);
});

test("low: the hard constraint and free materials only", () => {
  const lines = buildSchoolResourceLines("LOW").join(" ");
  assert.match(lines, /HARD CONSTRAINT/);
  assert.match(lines, /teacher-made or free from the\s+local environment/);
});

test("no level (older clients) leaves the prompt without resource lines", () => {
  assert.deepEqual(buildSchoolResourceLines(""), []);
  assert.deepEqual(buildSchoolResourceLines("lab"), []);
  assert.doesNotMatch(buildUserPrompt(BASE), /School resources:/);
});

test("OBC schemes get the resource lines too (they still list T/L aids)", () => {
  const user = buildUserPrompt({...BASE, curriculum: "previous", resourceLevel: "basic"});
  assert.match(user, /School resources: BASIC/);
});

console.log(`\n─── ${passed + failed} tests · ${passed} passed · ${failed} failed ───`);
if (failed > 0) process.exit(1);
