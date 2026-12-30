/**
 * Write one SBA task, check the sheet it would print, and ask once more when
 * the sheet has a fault.
 *
 * Shared by both SBA generators. The check is the one the studio runs before a
 * download (`functions/shared/sba/sbaSheetCore.js`), so a task that passes here
 * is a task the teacher can print.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {repairPrompt} = require("./sbaSheetRules");

// A second request is only started when there is time to finish it: the
// callables stop at 300s and a full task takes well under half of that.
const REPAIR_WITHIN_MS = 130_000;

/** Output room: a table, parts and a marking scheme for every mark. */
function sbaOutputBudget(marks, {secondary = false} = {}) {
  const size = Math.max(0, Number(marks) || 0);
  return secondary ?
    Math.min(12000, 6000 + size * 200) :
    Math.min(10000, 5000 + size * 150);
}

let corePromise = null;
/** The checker is ESM (the browser imports it too); this file is CommonJS. */
function loadSheetCore() {
  if (!corePromise) corePromise = import("../shared/sba/sbaSheetCore.js");
  return corePromise;
}

const worth = (problems) => problems.reduce((s, p) => s + (p.stop ? 100 : 1), 0);

/**
 * @param {object} args
 * @param {(userPrompt: string) => Promise<object>} args.ask  one model call
 * @param {(parsed: object) => {validation: object, task: object}} args.finish
 *   validates a reply and pins what the teacher chose
 * @param {string} args.userPrompt
 * @param {number} args.marks
 * @param {number} [args.repairWithinMs]
 */
async function writeCheckedTask({ask, finish, userPrompt, marks, repairWithinMs = REPAIR_WITHIN_MS}) {
  const {checkSbaTask, repairNote} = await loadSheetCore();
  const startedAt = Date.now();
  const read = async (prompt) => {
    const response = await ask(prompt);
    const {validation, task} = finish(response.parsed);
    const problems = checkSbaTask(task, {marks});
    return {response, validation, task, problems};
  };

  const first = await read(userPrompt);
  const usage = {
    inputTokens: Number(first.response.usage?.inputTokens || 0),
    outputTokens: Number(first.response.usage?.outputTokens || 0),
  };
  if (!first.problems.length || Date.now() - startedAt > repairWithinMs) {
    return {...first, usage, attempts: 1};
  }

  let second = null;
  try {
    second = await read(repairPrompt(userPrompt, first.response.parsed, repairNote(first.problems)));
    usage.inputTokens += Number(second.response.usage?.inputTokens || 0);
    usage.outputTokens += Number(second.response.usage?.outputTokens || 0);
  } catch (err) {
    // The teacher still has the first task, faults named; losing it would be worse.
    console.warn("[sbaCheckedTask] second request failed; keeping the first task",
        err && err.message);
  }
  const better = second && second.task &&
    (!first.task || (second.validation.ok && worth(second.problems) < worth(first.problems)));
  const kept = better ? second : first;
  // Nothing readable came back at all: a failure the caller refunds.
  if (!kept.task) {
    throw new HttpsError("internal", "AI returned an unexpected response shape. Please try again.");
  }
  return {...kept, usage, attempts: second ? 2 : 1};
}

module.exports = {writeCheckedTask, sbaOutputBudget, REPAIR_WITHIN_MS};
