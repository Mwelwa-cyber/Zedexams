/**
 * What a person is told while this month's AI limit is used up.
 *
 * The limit starts again on the 1st (aiCostTracking's month key is UTC, so at
 * 02:00 in Zambia), or sooner if an admin raises it. A teacher or a learner can
 * do nothing about money or limits, so the sentence gives only the day. The
 * real reason goes to the log, and admins have it on the AI costs page.
 *
 * Pure and dependency-free apart from HttpsError. The app has the same wording
 * in src/utils/aiPause.js; aiErrorTaxonomy.test.js keeps the two together.
 */

"use strict";

const {AI_ERROR_REASON} = require("./aiErrorReasons");

const ZAMBIA_MS = 2 * 60 * 60 * 1000; // UTC+2, no summer time
const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

/** The moment the monthly limit starts again. */
function aiResumesAt(now = Date.now()) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** That moment in Zambian words: "1 January". */
function aiRestsUntil(now = Date.now()) {
  const resumes = new Date(aiResumesAt(now) + ZAMBIA_MS);
  const today = new Date(now + ZAMBIA_MS);
  // The first two hours of the 1st, when the date alone would read as over.
  if (today.getUTCMonth() === resumes.getUTCMonth()) return "2 o'clock this morning";
  return `${resumes.getUTCDate()} ${MONTHS[resumes.getUTCMonth()]}`;
}

function aiPauseMessage(now = Date.now()) {
  return `The AI is resting until ${aiRestsUntil(now)}.`;
}

/** The error every refused AI call throws. */
function aiPausedError(now = Date.now()) {
  const {HttpsError} = require("firebase-functions/v2/https");
  console.warn("[aiPause] AI call refused: this month's AI limit is used up");
  return new HttpsError("resource-exhausted", aiPauseMessage(now), {
    reason: AI_ERROR_REASON.MONTHLY_BUDGET_EXHAUSTED,
    resumesAt: new Date(aiResumesAt(now)).toISOString(),
  });
}

/** True for that error. */
function isAiPaused(err) {
  return Boolean(err && err.details &&
    err.details.reason === AI_ERROR_REASON.MONTHLY_BUDGET_EXHAUSTED);
}

module.exports = {aiResumesAt, aiRestsUntil, aiPauseMessage, aiPausedError, isAiPaused};
