/**
 * Live learner-vs-learner challenge (PROMPT 9) — server side.
 *
 * Two functions, exported through factories the way questionReview.js does:
 *
 *   duelQueueOnCreate (Firestore trigger, africa-south1 — colocated with
 *     the (default) database like every Firestore trigger here):
 *     a learner writes duelQueue/{their-uid}; the trigger transactionally
 *     pairs them with the oldest live same-grade entry, draws the shared
 *     question set (seeded by the match id, so both players provably get
 *     the same questions), creates matches/{id} and stamps both queue
 *     docs with the matchId so each client learns its match by watching
 *     its OWN doc — no client ever lists the queue (no roster).
 *
 *   submitDuelAnswers (callable, us-central1 like other callables):
 *     takes raw answer indexes, grades them against the SERVER's copy of
 *     the match questions, and settles the match in a transaction. A
 *     client never sends a score.
 *
 * Every decision lives in duelCore.js (plain-node tested).
 */

"use strict";

const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue, Timestamp} = require("firebase-admin/firestore");
const core = require("./duelCore");
const lobby = require("./duelLobbyCore");

const QUESTION_COUNT = 5;

/** How many timed quizzes to look through for one a race may use. */
const RACE_GAME_SCAN = 30;

function createDuelQueueOnCreate() {
  return onDocumentCreated(
    {document: "duelQueue/{uid}", region: "africa-south1"},
    async (event) => {
      const snap = event.data;
      if (!snap) return;
      const uid = event.params.uid;
      const entry = snap.data() || {};
      // The doc id is the identity; a queue doc claiming to be someone
      // else is ignored outright.
      if (entry.uid && entry.uid !== uid) return;
      const db = getFirestore();

      const grade = Number(entry.grade);
      if (!Number.isFinite(grade)) return;

      await db.runTransaction(async (tx) => {
        // The learner's entry as it is NOW, not as it was in the event:
        // someone else's trigger may already have paired them, or they may
        // have left. Pairing again would put one learner in two races.
        const mine = await tx.get(db.collection("duelQueue").doc(uid));
        if (!mine.exists || mine.get("matchId")) return;

        // Oldest few live entries in this grade. The query is server-side
        // only — rules deny clients any list of the queue. The age limit is
        // part of the QUERY: entries left behind by closed tabs are never
        // deleted, and oldest-first they would fill the limit for good.
        const waitingSnap = await tx.get(
          db.collection("duelQueue")
            .where("grade", "==", grade)
            .where("createdAtMs", ">=", Date.now() - core.QUEUE_TTL_MS)
            .orderBy("createdAtMs", "asc")
            .limit(20),
        );
        const waiting = waitingSnap.docs
          .filter((d) => d.id !== uid && !d.get("matchId"))
          .map((d) => ({uid: d.id, grade: d.get("grade"), createdAtMs: d.get("createdAtMs")}));

        // The incoming learner must be allowed to race (guardian control not
        // off, current race agreement given). A client that skipped the
        // agreement screen stays queued and is never paired.
        const incomingProfile = await tx.get(db.collection("users").doc(uid));
        if (!core.mayRaceLive(incomingProfile.data())) return;

        // Oldest live opponent who is ALSO allowed to race. pickOpponent
        // keeps the same-grade / not-stale / oldest-first rules; anyone it
        // picks who may not race is skipped and the next one tried.
        let candidates = waiting;
        let opponent = null;
        const nowMs = Date.now();
        while (!opponent) {
          const pick = core.pickOpponent(candidates, {uid, grade}, nowMs);
          if (!pick) break;
          const pickProfile = await tx.get(db.collection("users").doc(pick.uid));
          if (core.mayRaceLive(pickProfile.data())) {
            opponent = pick;
          } else {
            candidates = candidates.filter((c) => c.uid !== pick.uid);
          }
        }
        if (!opponent) return; // stay queued; the next arrival pairs us

        // The shared question set comes from the grade's timed-quiz bank
        // (the same public games catalogue the daily challenge plays).
        const gameSnap = await tx.get(
          db.collection("games")
            .where("grade", "==", grade)
            .where("type", "==", "timed_quiz")
            .limit(RACE_GAME_SCAN),
        );
        const gameDoc = gameSnap.docs.find((d) => core.canRaceOnGame(d.data()));
        if (!gameDoc) return; // nothing to race on — leave both queued
        const bank = gameDoc.get("questions");

        const matchRef = db.collection("matches").doc();
        const questions = core.drawQuestions(bank, matchRef.id, QUESTION_COUNT);

        tx.create(matchRef, {
          players: [uid, opponent.uid],
          // Race nicknames only — never anything from the profile.
          names: core.raceNames(uid, opponent.uid),
          grade,
          gameId: gameDoc.id,
          questions,
          state: "active",
          scores: {},
          winner: null,
          startedAtMs: Date.now(),
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.update(db.collection("duelQueue").doc(uid), {matchId: matchRef.id});
        tx.update(db.collection("duelQueue").doc(opponent.uid), {matchId: matchRef.id});
      });
    },
  );
}

function createSubmitDuelAnswers() {
  return onCall(
    {region: "us-central1", timeoutSeconds: 30},
    async (request) => {
      const uid = request.auth?.uid;
      if (!uid) throw new HttpsError("unauthenticated", "Sign in to race.");
      const matchId = String(request.data?.matchId || "");
      const submitted = Array.isArray(request.data?.answers) ? request.data.answers : null;
      if (!matchId || !submitted) {
        throw new HttpsError("invalid-argument", "matchId and answers are required.");
      }

      const db = getFirestore();
      const ref = db.collection("matches").doc(matchId);
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new HttpsError("not-found", "Match not found.");
        const match = snap.data();
        const graded = core.gradeSubmission(match.questions, submitted);
        const settled = core.settleMatch(match, uid, graded.score, Date.now());
        if (!settled.ok) throw new HttpsError("failed-precondition", settled.reason);
        tx.update(ref, settled.patch);
        return {graded, done: settled.patch.state === "done", patch: settled.patch};
      });

      return {
        correct: result.graded.correct,
        total: result.graded.total,
        score: result.graded.score,
        done: result.done,
        winner: result.done ? result.patch.winner : null,
        draw: result.done ? !!result.patch.draw : false,
      };
    },
  );
}

/**
 * Body of duelLobbyOnQueueWrite (the trigger itself, africa-south1, is built
 * in functions/index.js, as the manifest guard requires): any change to a
 * queue doc — a learner joins, gets matched, or leaves — republishes that
 * grade's waiting times to duelLobby/{grade}. Recomputed from the queue
 * each time rather than incremented, so a missed or doubled event can never
 * leave the lobby drifting from the truth.
 */
async function handleDuelLobbyQueueWrite(event) {
  const before = event.data?.before?.data() || null;
  const after = event.data?.after?.data() || null;
  const key = lobby.lobbyGradeKey((after || before || {}).grade);
  if (!key) return;
  const db = getFirestore();
  const now = Date.now();
  // The age limit is in the query, as in the matcher: old entries would
  // otherwise fill the limit and hide everyone really waiting.
  const snap = await db.collection("duelQueue")
    .where("grade", "==", Number(key))
    .where("createdAtMs", ">=", now - core.QUEUE_TTL_MS)
    .orderBy("createdAtMs", "asc")
    .limit(20)
    .get();
  const waitingSince = lobby.waitingSinceFrom(
    snap.docs.map((d) => ({createdAtMs: d.get("createdAtMs"), matchId: d.get("matchId")})),
    now,
  );
  const ref = db.collection("duelLobby").doc(key);
  const current = await ref.get();
  if (current.exists && lobby.sameWaiting(current.get("waitingSince"), waitingSince)) return;
  await ref.set({grade: Number(key), waitingSince, waitingUpdatedAtMs: now}, {merge: true});
}

/**
 * Body of duelLobbyOnlineRefresh (scheduled in functions/index.js, us-central1 — Cloud Scheduler has no
 * African region): every 2 minutes, count the learners per grade whose
 * presence/{uid} stamp (written by PresenceHeartbeat for the admin "Online
 * now" panel) is inside the online window, and publish the counts. Only
 * grades whose number changed are written.
 */
async function handleDuelLobbyOnlineRefresh() {
  const db = getFirestore();
  const now = Date.now();
  const since = Timestamp.fromMillis(now - lobby.ONLINE_WINDOW_MS);
  const presenceSnap = await db.collection("presence")
    .where("lastActiveAt", ">=", since)
    .limit(2000)
    .get();
  const presence = presenceSnap.docs.map((d) => {
    const at = d.get("lastActiveAt");
    return {uid: d.id, lastActiveMs: at && typeof at.toMillis === "function" ? at.toMillis() : null};
  });

  const profiles = {};
  const refs = presence.map((p) => db.collection("users").doc(p.uid));
  for (let i = 0; i < refs.length; i += 300) {
    const docs = await db.getAll(...refs.slice(i, i + 300), {fieldMask: ["role", "grade"]});
    for (const doc of docs) profiles[doc.id] = doc.exists ? doc.data() : null;
  }
  const counts = lobby.countOnlineByGrade(presence, profiles, now);

  const lobbySnap = await db.collection("duelLobby").get();
  const previous = {};
  for (const doc of lobbySnap.docs) {
    previous[doc.id] = {
      online: Number(doc.get("online")) || 0,
      updatedAtMs: Number(doc.get("onlineUpdatedAtMs")) || 0,
    };
  }

  const writes = lobby.onlineWrites(previous, counts, now);
  const keys = Object.keys(writes);
  if (!keys.length) return;
  const batch = db.batch();
  for (const key of keys) {
    batch.set(db.collection("duelLobby").doc(key), {
      grade: Number(key),
      online: writes[key],
      onlineUpdatedAtMs: now,
    }, {merge: true});
  }
  await batch.commit();
}

module.exports = {
  createDuelQueueOnCreate,
  createSubmitDuelAnswers,
  handleDuelLobbyQueueWrite,
  handleDuelLobbyOnlineRefresh,
};
