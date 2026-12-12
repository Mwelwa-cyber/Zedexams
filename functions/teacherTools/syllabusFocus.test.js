/**
 * syllabusFocus: sanitising + the prompt lines, and that every generator that
 * accepts a focus actually prints it (and prints nothing when none is chosen).
 *   node functions/teacherTools/syllabusFocus.test.js
 */
const assert = require("node:assert");
const {sanitizeFocus, focusPromptLines} = require("./syllabusFocus");

assert.deepStrictEqual(sanitizeFocus({}), {focusCompetence: "", focusActivities: []});
assert.deepStrictEqual(sanitizeFocus(), {focusCompetence: "", focusActivities: []});
const s = sanitizeFocus({
  focusCompetence: "  1.1 Add\u0000 ",
  focusActivities: ["a", "", 5, null, "x".repeat(400), ...Array(20).fill("b")],
});
assert.strictEqual(s.focusCompetence, "1.1 Add");
assert.strictEqual(s.focusActivities.length, 12);
assert.strictEqual(s.focusActivities[1].length, 300);
assert.strictEqual(sanitizeFocus({focusActivities: "a"}).focusActivities.length, 0);

assert.deepStrictEqual(focusPromptLines({}, false), []);
assert.ok(focusPromptLines({focusCompetence: "C"}, false)[0].includes("Focus competence"));
assert.ok(focusPromptLines({focusCompetence: "C"}, true)[0].includes("Focus outcome"));
assert.ok(focusPromptLines({focusActivities: ["a", "b"]})[0].endsWith("a | b"));

const prompts = {
  worksheet: require("./worksheetPrompt").buildUserPrompt,
  homework: require("./homeworkPrompt").buildUserPrompt,
  flashcards: require("./flashcardPrompt").buildUserPrompt,
  notes: require("./notesPrompt").buildUserPrompt,
  learnerNotes: require("./learnerNotesPrompt").buildLearnerUserPrompt,
};
const base = {grade: "G5", subject: "mathematics", topic: "Decimals", subtopic: "Adding"};
for (const [name, build] of Object.entries(prompts)) {
  const none = build(base);
  assert.ok(!none.includes("Focus competence") && !none.includes("Focus learning"),
      `${name}: no focus must add nothing`);
  const withFocus = build({...base, focusCompetence: "1.2 Add decimals", focusActivities: ["Use a shop game"]});
  assert.ok(withFocus.includes("Focus competence") && withFocus.includes("1.2 Add decimals"), `${name}: competence`);
  assert.ok(withFocus.includes("Use a shop game"), `${name}: activities`);
  assert.ok(withFocus.indexOf("Sub-topic") < withFocus.indexOf("Focus competence"), `${name}: after sub-topic`);
}
console.log("syllabusFocus.test.js — all assertions passed");
