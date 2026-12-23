/**
 * functions/papersLeaderboard/rollup.js
 *
 * The ONE writer of the past papers weekly board:
 *
 *   papersLeaderboards/{grade}/weeks/{weekId}/entries/{uid}
 *     { uid, grade, weekId, displayName, points, papers, paperIds[],
 *       lastPaperAt, updatedAt }
 *
 * Called by `submitAttemptHandler` (functions/paperQuiz/paperQuizFns.js)
 * after an exam attempt is marked, never by the client. Best effort, like the
 * topic-stats rollup beside it: a failed board write is logged and swallowed,
 * because a learner must never lose a submitted paper over a derived view.
 *
 * No `firebase-functions` import anywhere in this file's require graph, for
 * the same reason as `../gamesLeaderboard/rollup.js`: the plain-node CI job
 * installs root dependencies only.
 *
 * Deletion: the subcollection is named `entries` and each document carries a
 * `uid`, which is what `accountDeletion.js` purges by collection group, so a
 * deleted learner leaves this board with the games and daily-quiz boards.
 */

"use strict";

const {FieldValue} = require("firebase-admin/firestore");
const {lusakaDayString} = require("../lusakaTime");
const {weekIdFor} = require("../dailyQuiz/dailyQuizService");
const games = require("../gamesLeaderboard/gamesLeaderboardCore");
const core = require("./papersLeaderboardCore");

const ATTEMPTS = "paperQuizAttempts";

/** The week an attempt belongs to: the Lusaka week it was submitted in. */
function weekIdForAttempt(submittedAtMs) {
  const ms = Number(submittedAtMs);
  return weekIdFor(lusakaDayString(Number.isFinite(ms) ? new Date(ms) : new Date()));
}

async function defaultConsent(uid, db) {
  // Lazily, for the reason given in ../gamesLeaderboard/rollup.js#mayRank.
  const {mayRank} = require("../gamesLeaderboard/rollup");
  return mayRank(uid, db);
}

/**
 * The learner's OTHER submitted exam attempts on this paper. Uses the index
 * the server's live-attempt lookup already has (learnerId, paperId, status,
 * startedAtMs DESC). The direction matters: Firestore cannot read a composite
 * index backwards, so ordering this ascending fails on every call.
 */
async function otherSubmittedIds(db, {uid, paperId, attemptId}) {
  const snap = await db.collection(ATTEMPTS)
      .where("learnerId", "==", uid)
      .where("paperId", "==", paperId)
      .where("status", "==", "submitted")
      .orderBy("startedAtMs", "desc")
      .limit(20)
      .get();
  return snap.docs
      .filter((d) => d.id !== attemptId && (d.data() || {}).mode === "exam")
      .map((d) => d.id);
}

/**
 * Fold one marked attempt into the board.
 *
 * @param {object} args
 * @param {object} args.db                 Firestore (admin SDK, or a fake)
 * @param {object} args.attempt            the attempt AFTER marking: learnerId,
 *                                          paperId, mode, status, score,
 *                                          submittedAtMs, unverifiedTiming
 * @param {string} args.attemptId
 * @param {Function} [args.resolveConsent] `(uid, db) => Promise<boolean>`
 * @param {Function} [args.findOthers]     `(db, {uid, paperId, attemptId}) => Promise<string[]>`
 * @returns {Promise<{written: boolean, reason?: string, path?: string, points?: number}>}
 */
async function boardPaperAttempt({
  db,
  attempt,
  attemptId,
  resolveConsent = defaultConsent,
  findOthers = otherSubmittedIds,
  serverTimestamp = FieldValue.serverTimestamp,
}) {
  const uid = String(attempt?.learnerId || "");
  const paperId = String(attempt?.paperId || "");
  if (!uid || !paperId) return {written: false, reason: games.SKIP.NO_UID};

  // Cheap checks first: most submissions that do not count are practice.
  const early = core.attemptMayCount({
    mode: attempt.mode, status: attempt.status, unverifiedTiming: attempt.unverifiedTiming,
  });
  if (!early.ok) return {written: false, reason: early.reason};

  let others = [];
  try {
    others = await findOthers(db, {uid, paperId, attemptId});
  } catch (err) {
    // Unknown is not "first": refusing costs one row, guessing could pay a
    // retake twice.
    console.warn("[papersLeaderboard] first-try lookup failed:", err?.message || err);
    return {written: false, reason: "lookup-failed"};
  }
  const verdict = core.attemptMayCount({
    mode: attempt.mode, status: attempt.status, unverifiedTiming: attempt.unverifiedTiming,
    otherSubmittedIds: others,
  });
  if (!verdict.ok) return {written: false, reason: verdict.reason};

  const consented = await resolveConsent(uid, db);
  let profile = null;
  try {
    const snap = await db.doc(`users/${uid}`).get();
    profile = snap.exists ? snap.data() : null;
  } catch (err) {
    console.warn("[papersLeaderboard] profile read failed:", err?.message || err);
  }
  const eligible = games.resolveBoardEligibility({
    uid, profileGrade: profile?.grade, consented, profile,
  });
  if (!eligible.eligible) {
    console.info(`[papersLeaderboard] attempt not boarded (${eligible.reason})`);
    return {written: false, reason: eligible.reason};
  }

  const points = core.paperPoints(attempt?.score?.percent);
  const weekId = weekIdForAttempt(attempt.submittedAtMs);
  const displayName = games.publicLearnerName(profile?.displayName);
  const ref = db.collection(core.COLLECTION).doc(String(eligible.grade))
      .collection("weeks").doc(weekId)
      .collection("entries").doc(uid);
  const path = `${core.COLLECTION}/${eligible.grade}/weeks/${weekId}/entries/${uid}`;

  let wrote = false;
  const apply = async (read, write) => {
    const snap = await read(ref);
    const prev = snap && snap.exists ? (snap.data() || {}) : {};
    const next = core.nextEntry(prev, {paperId, points});
    if (!next) return;
    await write(ref, {
      uid,
      grade: eligible.grade,
      weekId,
      displayName,
      ...next,
      lastPaperAt: Number(attempt.submittedAtMs) || Date.now(),
      updatedAt: serverTimestamp(),
    });
    wrote = true;
  };

  try {
    if (typeof db.runTransaction === "function") {
      await db.runTransaction((tx) => apply((r) => tx.get(r), (r, data) => tx.set(r, data, {merge: true})));
    } else {
      await apply((r) => r.get(), (r, data) => r.set(data, {merge: true}));
    }
  } catch (err) {
    console.error("[papersLeaderboard] entry write failed:", err?.message || err);
    return {written: false, reason: "write-failed"};
  }
  if (!wrote) return {written: false, reason: core.NOT_BOARDED.ALREADY_COUNTED};
  return {written: true, path, weekId, grade: eligible.grade, points, displayName};
}

module.exports = {boardPaperAttempt, otherSubmittedIds, weekIdForAttempt};
