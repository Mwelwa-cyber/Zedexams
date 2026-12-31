"use strict";

/**
 * The monthly AI limit an admin types on /admin/ai-costs: what counts as one,
 * and which change needs a second look. Pure, so it runs under plain node.
 *
 * The number is stored on settings/aiMonthlyLimit, written only by
 * setAiMonthlyLimit. While it is there it IS the ceiling
 * (aiCostTracking.getBudgetStatus); without it the automatic rule from the env
 * file applies.
 */

const LIMIT_DOC = "aiMonthlyLimit";

// Not lower: the limit is split over 8 buckets, and a call bigger than one
// bucket is let through unreserved (aiBudgetReservation), so a very small limit
// would stop nothing. The dearest call holds about half a dollar.
const MIN_LIMIT_USD = 10;
// Refuses the usual slip outright: 35 with one more zero.
const MAX_LIMIT_USD = 300;
// A new limit above this many times the present one has to be typed twice.
const BIG_JUMP = 2;

/** The limit an admin saved, or null when there is none (or it makes no sense). */
function storedLimitUsd(data) {
  const usd = data ? data.limitUsd : null;
  return Number.isInteger(usd) && usd >= MIN_LIMIT_USD && usd <= MAX_LIMIT_USD ? usd : null;
}

/** What is wrong with a limit somebody sent, in words for them, or "". */
function limitProblem(usd) {
  if (!Number.isInteger(usd)) return "Type the limit as a whole number of US dollars.";
  if (usd < MIN_LIMIT_USD) return `The lowest limit is $${MIN_LIMIT_USD}.`;
  if (usd > MAX_LIMIT_USD) return `The highest limit is $${MAX_LIMIT_USD}. Check for an extra zero.`;
  return "";
}

function isBigJump(nowUsd, nextUsd) {
  return Number(nowUsd) > 0 && nextUsd > Number(nowUsd) * BIG_JUMP;
}

module.exports = {
  LIMIT_DOC, MIN_LIMIT_USD, MAX_LIMIT_USD, BIG_JUMP, storedLimitUsd, limitProblem, isBigJump,
};
