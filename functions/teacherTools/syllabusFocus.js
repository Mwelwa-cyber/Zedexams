"use strict";

/**
 * The teacher's optional narrowing inside a sub-topic: one specific competence
 * (CBC) / outcome (Previous) and/or a subset of its learning activities,
 * picked in the syllabus picker (src/shared/utils/syllabusSelection.js `focusOf`).
 *
 * Both values are free text from the client and are only ever QUOTED into a
 * prompt, so they are length-bounded here. Absent means "the whole sub-topic" —
 * a prompt with no focus is byte-identical to what it was before this existed.
 */

const MAX_COMPETENCE = 500;
const MAX_ACTIVITY = 300;
const MAX_ACTIVITIES = 12;

function clean(v, max) {
  return typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

/** @returns {{focusCompetence:string, focusActivities:string[]}} */
function sanitizeFocus(raw = {}) {
  return {
    focusCompetence: clean(raw.focusCompetence, MAX_COMPETENCE),
    focusActivities: Array.isArray(raw.focusActivities) ?
      raw.focusActivities.map((a) => clean(a, MAX_ACTIVITY)).filter(Boolean)
          .slice(0, MAX_ACTIVITIES) :
      [],
  };
}

/**
 * Prompt bullet lines for the focus ([] when none chosen).
 * @param {{focusCompetence?:string, focusActivities?:string[]}} inputs
 * @param {boolean} previous  true for the 2013 curriculum ("outcome")
 */
function focusPromptLines({focusCompetence = "", focusActivities = []} = {}, previous = false) {
  const lines = [];
  if (focusCompetence) {
    lines.push(
        `- Focus ${previous ? "outcome" : "competence"} (chosen by the teacher; ` +
        `cover this one, not the sub-topic's others): ${focusCompetence}`);
  }
  if (Array.isArray(focusActivities) && focusActivities.length > 0) {
    lines.push(
        "- Focus learning activities (chosen by the teacher; base the " +
        `content on these only): ${focusActivities.join(" | ")}`);
  }
  return lines;
}

module.exports = {sanitizeFocus, focusPromptLines};
