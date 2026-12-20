/**
 * functions/papersLeaderboard/papersLeaderboardCore.js
 *
 * The rules of the past papers weekly board, as pure functions (the Z-Study
 * mockup's "How points work", 2026-12):
 *
 *   - Finishing a past paper earns 20 points, plus 1 point for every 1%.
 *   - Only the FIRST full go at each paper counts. Practising a paper again,
 *     or sitting it again in exam mode, is always fine and adds nothing.
 *   - Each grade has its own board, and it starts again every Monday at 00:00
 *     (Lusaka), so a week is a path, not a reset job.
 *
 * Who may appear (consent, privacy setting, staff, grade) and what name is
 * printed are the games board's rules, reused from
 * `../gamesLeaderboard/gamesLeaderboardCore.js` rather than written twice: a
 * learner hidden from one public board must be hidden from the other.
 */

"use strict";

const COLLECTION = "papersLeaderboards";
const POINTS_FOR_FINISHING = 20;

/** Points for one finished paper: 20, plus the whole-number percent (0 to 100). */
function paperPoints(percent) {
  const pct = Number(percent);
  const bonus = Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : 0;
  return POINTS_FOR_FINISHING + bonus;
}

/** Why an attempt did not reach the board. Each is a decision, not an error. */
const NOT_BOARDED = Object.freeze({
  NOT_EXAM: "not-exam",
  NOT_SUBMITTED: "not-submitted",
  UNVERIFIED_TIMING: "unverified-timing",
  NOT_FIRST_TRY: "not-first-try",
  ALREADY_COUNTED: "already-counted",
});

/**
 * May this attempt earn points at all?
 *
 * Exam mode only (practice "is not recorded", and a leaderboard is a record);
 * submitted on time only (an expired or abandoned attempt is not a full go);
 * never an attempt that started offline (`unverifiedTiming`: its clock is the
 * device's, and paperQuizFns.js promises such an attempt never reaches a
 * leaderboard); and only the learner's first submitted exam attempt on the
 * paper.
 *
 * @param {object} args
 * @param {string} args.mode
 * @param {string} args.status
 * @param {boolean} args.unverifiedTiming
 * @param {string[]} args.otherSubmittedIds  ids of the learner's OTHER submitted
 *                                            exam attempts on this paper
 */
function attemptMayCount({mode, status, unverifiedTiming, otherSubmittedIds = []}) {
  if (mode !== "exam") return {ok: false, reason: NOT_BOARDED.NOT_EXAM};
  if (status !== "submitted") return {ok: false, reason: NOT_BOARDED.NOT_SUBMITTED};
  if (unverifiedTiming === true) return {ok: false, reason: NOT_BOARDED.UNVERIFIED_TIMING};
  if (Array.isArray(otherSubmittedIds) && otherSubmittedIds.length > 0) {
    return {ok: false, reason: NOT_BOARDED.NOT_FIRST_TRY};
  }
  return {ok: true};
}

/**
 * The entry after one more paper, or null when this paper is already counted
 * on it (a retried call, or two devices submitting the same first try).
 * `paperIds` is the week's list of counted papers; it is what makes the
 * write idempotent.
 */
function nextEntry(prev, {paperId, points}) {
  const counted = Array.isArray(prev?.paperIds) ? prev.paperIds.map(String) : [];
  if (counted.includes(String(paperId))) return null;
  return {
    points: Math.max(0, Number(prev?.points) || 0) + points,
    papers: Math.max(0, Number(prev?.papers) || 0) + 1,
    paperIds: [...counted, String(paperId)],
  };
}

module.exports = {
  COLLECTION,
  NOT_BOARDED,
  POINTS_FOR_FINISHING,
  attemptMayCount,
  nextEntry,
  paperPoints,
};
