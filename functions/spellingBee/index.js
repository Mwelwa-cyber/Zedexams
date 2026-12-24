/**
 * Spelling Bee challenge — server side. One callable, `spellingBee`, with an
 * `action`:
 *
 *   home        the learner's own race name, friend code and challenges
 *   findFriend  {code} → the friend's race name and grade, or not found
 *   send        {mode: 'friend', code} | {mode: 'any'} | {mode: 'rematch', id}
 *               → a new challenge
 *   get         {id} → one challenge
 *   submit      {id, answers: string[]} → mark the round on the SERVER's
 *               copy of the words; settles the challenge on the second round
 *   decline     {id} → "Not now" on an invitation
 *
 * Why one callable and no client reads: every collection here is denied to
 * clients by firestore.rules. A learner only ever sees a VIEW built by
 * spellingBeeCore.buildView, which leaves the other player's score out until
 * both have played and never carries a uid or a real name. (A rule cannot
 * hide one field of a document, and a hidden score is the whole promise.)
 *
 * Collections (all server-only):
 *   beePlayers/{uid}      {code, grade, lastSeenMs, createdAtMs}
 *   beeCodes/{code}       {uid, createdAtMs}
 *   beeChallenges/{id}    {players, fromUid, toUid, names, grade, words,
 *                          state, rounds, winner, draw, createdAtMs,
 *                          expiresAtMs, …}
 * All three are purged with the account (functions/accountDeletion.js).
 *
 * Registered in functions/index.js (onCall, us-central1 like every callable). Points go to the games weekly board
 * through gamesLeaderboard/rollup.handleScoreCreated — the same consent,
 * staff, privacy and daily-cap rules as every other game — and nowhere else.
 */

"use strict";

const {HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue, Timestamp} = require("firebase-admin/firestore");
const core = require("./spellingBeeCore");
const {BEE_WORDS, BEE_WORDS_GRADE} = require("./beeWords");
const {raceNickname} = require("../duel/duelCore");

const PLAYERS = "beePlayers";
const CODES = "beeCodes";
const CHALLENGES = "beeChallenges";
const LEADERBOARD_GAME_ID = "spelling-bee";

/** lastSeenMs is rewritten at most this often (it only feeds "any learner"). */
const SEEN_REFRESH_MS = 60 * 60 * 1000;

function fail(code, reason, message) {
  throw new HttpsError(code, message || reason, {reason});
}

async function readProfile(db, uid) {
  const snap = await db.collection("users").doc(uid).get();
  return snap.exists ? (snap.data() || {}) : null;
}

/** The caller, checked: signed in, a learner, challenges not switched off, grade open. */
async function requireBeePlayer(db, uid) {
  const profile = await readProfile(db, uid);
  const verdict = core.mayChallenge(profile);
  if (!verdict.ok) return {ok: false, reason: verdict.reason};
  if (verdict.grade !== BEE_WORDS_GRADE) return {ok: false, reason: "grade_not_open", grade: verdict.grade};
  return {ok: true, grade: verdict.grade, profile};
}

/** The learner's beePlayers doc, made (with a fresh friend code) on first visit. */
async function ensurePlayer(db, uid, grade, nowMs) {
  const ref = db.collection(PLAYERS).doc(uid);
  const snap = await ref.get();
  if (snap.exists && snap.get("code")) {
    const patch = {};
    if (Number(snap.get("grade")) !== grade) patch.grade = grade;
    if (nowMs - (Number(snap.get("lastSeenMs")) || 0) > SEEN_REFRESH_MS) patch.lastSeenMs = nowMs;
    if (Object.keys(patch).length) await ref.set(patch, {merge: true});
    return snap.get("code");
  }
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = core.makeCode();
    const codeRef = db.collection(CODES).doc(code);
    const made = await db.runTransaction(async (tx) => {
      const [codeSnap, playerSnap] = await Promise.all([tx.get(codeRef), tx.get(ref)]);
      if (playerSnap.exists && playerSnap.get("code")) return playerSnap.get("code");
      if (codeSnap.exists) return null;
      tx.create(codeRef, {uid, createdAtMs: nowMs});
      tx.set(ref, {code, grade, lastSeenMs: nowMs, createdAtMs: nowMs}, {merge: true});
      return code;
    });
    if (made) return made;
  }
  fail("unavailable", "code_failed", "Could not make a code. Please try again.");
  return null;
}

/** The learner's challenges, newest first. */
async function myChallenges(db, uid, limit = 30) {
  const snap = await db.collection(CHALLENGES)
    .where("players", "array-contains", uid)
    .orderBy("createdAtMs", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => ({id: d.id, ref: d.ref, data: d.data() || {}}));
}

/** Close any challenge whose time ran out (lazily: there is no cron). */
async function closeExpired(rows, nowMs) {
  for (const row of rows) {
    const patch = core.expiryPatch(row.data, nowMs);
    if (!patch) continue;
    try {
      await row.ref.update(patch);
      Object.assign(row.data, patch);
    } catch (err) {
      console.warn("[spellingBee] expiry write failed", row.id, err?.message || err);
    }
  }
}

/** Pay leaderboard points through the games rollup. Never throws. */
async function payPoints(db, uid, points) {
  if (!(points > 0)) return;
  try {
    const {handleScoreCreated} = require("../gamesLeaderboard/rollup");
    await handleScoreCreated({
      db,
      row: {userId: uid, gameId: LEADERBOARD_GAME_ID, score: points, playedAt: Timestamp.now()},
    });
  } catch (err) {
    console.warn("[spellingBee] points not paid", uid, err?.message || err);
  }
}

/** What one challenge's notification is filed under (createNotification's dedupeKey). */
const noticeKey = (type, id) => `${type}-${id}`;

/** Best-effort in-app notification. Race names only. Never throws. */
async function notify(uid, {type, title, body, id}) {
  try {
    const {createNotification} = require("../notifications/createNotification");
    await createNotification({
      uid,
      category: "learning",
      type,
      title,
      body,
      icon: "academic-cap",
      priority: "medium",
      action: {label: "Open Spelling Bee", url: `/games/bee/${id}`},
      dedupeKey: noticeKey(type, id),
      source: "spelling-bee",
    });
  } catch (err) {
    console.warn("[spellingBee] notification failed", type, err?.message || err);
  }
}

/**
 * The caller has answered this invitation (played it, or said "Not now"), so
 * the "has challenged you" notification about it is dealt with, whichever way
 * they came in. Without this the games hub goes on offering a challenge they
 * have already played. Opening one is not answering it. Never throws.
 */
async function markInviteRead(db, uid, id) {
  try {
    const snap = await db.collection("notifications").doc(uid).collection("feed")
        .where("dedupeKey", "==", noticeKey("spelling_bee_invite", id))
        .get();
    await Promise.all(snap.docs
        .filter((d) => d.get("read") !== true)
        .map((d) => d.ref.update({read: true, readAt: FieldValue.serverTimestamp()})));
  } catch (err) {
    console.warn("[spellingBee] invite not marked read", id, err?.message || err);
  }
}

async function actionHome(db, uid, nowMs) {
  const me = await requireBeePlayer(db, uid);
  if (!me.ok) return {allowed: false, reason: me.reason, grade: me.grade || null};
  const code = await ensurePlayer(db, uid, me.grade, nowMs);
  const rows = await myChallenges(db, uid);
  await closeExpired(rows, nowMs);
  return {
    allowed: true,
    grade: me.grade,
    myName: raceNickname(uid),
    myCode: code,
    challenges: rows.map((r) => core.buildView(r.id, r.data, uid, nowMs)),
  };
}

/** code → the friend's uid, refusing anything the sender may not challenge. */
async function resolveFriend(db, uid, grade, rawCode) {
  const code = core.normaliseCode(rawCode);
  if (!code) return {ok: false, reason: "bad_code"};
  const codeSnap = await db.collection(CODES).doc(code).get();
  if (!codeSnap.exists) return {ok: false, reason: "not_found"};
  const friendUid = String(codeSnap.get("uid") || "");
  if (!friendUid) return {ok: false, reason: "not_found"};
  if (friendUid === uid) return {ok: false, reason: "own_code"};
  const friend = await readProfile(db, friendUid);
  const verdict = core.mayChallenge(friend);
  // Why a friend cannot be challenged (a guardian's switch, say) is theirs,
  // not the sender's to learn: every refusal reads the same.
  if (!verdict.ok) return {ok: false, reason: "unavailable"};
  if (verdict.grade !== grade) return {ok: false, reason: "other_grade", grade: verdict.grade};
  return {ok: true, uid: friendUid, grade: verdict.grade};
}

async function actionFindFriend(db, uid, data) {
  const me = await requireBeePlayer(db, uid);
  if (!me.ok) fail("failed-precondition", me.reason);
  const found = await resolveFriend(db, uid, me.grade, data?.code);
  if (!found.ok) return {found: false, reason: found.reason, grade: found.grade || null};
  return {found: true, name: raceNickname(found.uid), grade: found.grade};
}

/** "Any learner in your grade": a recent Spelling Bee visitor who may be challenged. */
async function pickAnyone(db, uid, grade, mine, nowMs) {
  const snap = await db.collection(PLAYERS)
    .where("grade", "==", grade)
    .orderBy("lastSeenMs", "desc")
    .limit(40)
    .get();
  const players = snap.docs.map((d) => ({uid: d.id, grade: d.get("grade"), lastSeenMs: d.get("lastSeenMs")}));
  const exclude = new Set();
  for (const c of mine) {
    if (c.data.state === "open" && !core.isExpired(c.data, nowMs)) {
      for (const p of c.data.players || []) exclude.add(p);
    }
  }
  const candidates = core.randomCandidates(players, {uid, grade}, exclude, nowMs);
  for (const candidate of candidates.slice(0, 8)) {
    const profile = await readProfile(db, candidate);
    const verdict = core.mayChallenge(profile);
    if (!verdict.ok || verdict.grade !== grade) continue;
    const theirs = await myChallenges(db, candidate, 20);
    if (core.openInvitesFor(theirs.map((r) => r.data), candidate, nowMs) >= core.MAX_OPEN_INVITES) continue;
    return candidate;
  }
  return null;
}

async function actionSend(db, uid, data, nowMs) {
  const me = await requireBeePlayer(db, uid);
  if (!me.ok) fail("failed-precondition", me.reason);
  await ensurePlayer(db, uid, me.grade, nowMs);
  const mine = await myChallenges(db, uid);
  await closeExpired(mine, nowMs);

  let toUid = null;
  if (data?.mode === "friend") {
    const found = await resolveFriend(db, uid, me.grade, data?.code);
    if (!found.ok) fail("failed-precondition", found.reason);
    toUid = found.uid;
  } else if (data?.mode === "rematch") {
    // "Challenge Swift Kudu again" from a result: the other player of a
    // challenge the caller was in. The client never learns their uid.
    const {data: past} = await readChallengeFor(db, uid, data?.id);
    const other = core.otherPlayer(past, uid);
    const verdict = core.mayChallenge(other ? await readProfile(db, other) : null);
    if (!other || !verdict.ok || verdict.grade !== me.grade) fail("failed-precondition", "unavailable");
    toUid = other;
  } else if (data?.mode !== "any") {
    fail("invalid-argument", "bad_mode");
  }
  const allowed = core.maySend(mine.map((r) => r.data), uid, toUid, nowMs);
  if (!allowed.ok) fail("failed-precondition", allowed.reason);
  if (!toUid) {
    toUid = await pickAnyone(db, uid, me.grade, mine, nowMs);
    if (!toUid) fail("failed-precondition", "nobody_free");
  }

  const ref = db.collection(CHALLENGES).doc();
  const challenge = {
    players: [uid, toUid],
    fromUid: uid,
    toUid,
    names: core.beeNames(uid, toUid),
    grade: me.grade,
    words: core.drawWords(BEE_WORDS, ref.id, core.BEE_WORD_COUNT),
    state: "open",
    rounds: {},
    winner: null,
    draw: false,
    mode: ["friend", "rematch"].includes(data.mode) ? data.mode : "any",
    createdAtMs: nowMs,
    expiresAtMs: nowMs + core.BEE_TTL_MS,
  };
  await ref.create(challenge);
  await notify(toUid, {
    type: "spelling_bee_invite",
    title: "New Spelling Bee challenge",
    body: `${challenge.names[uid]} has challenged you to a Spelling Bee. You both spell the same 10 words.`,
    id: ref.id,
  });
  return {challenge: core.buildView(ref.id, challenge, uid, nowMs)};
}

async function readChallengeFor(db, uid, id) {
  const challengeId = String(id || "");
  if (!challengeId || challengeId.includes("/")) fail("invalid-argument", "bad_id");
  const ref = db.collection(CHALLENGES).doc(challengeId);
  const snap = await ref.get();
  const data = snap.exists ? (snap.data() || {}) : null;
  // A challenge the caller is not in reads exactly like one that does not exist.
  if (!data || !Array.isArray(data.players) || !data.players.includes(uid)) {
    fail("not-found", "not_found");
  }
  return {ref, id: challengeId, data};
}

/**
 * The caller may still take part. Checked again on every challenge read and
 * round, not only when a challenge is sent: a guardian who switches
 * challenges off after one has arrived must stop it being played.
 */
async function requireStillAllowed(db, uid) {
  const me = await requireBeePlayer(db, uid);
  if (!me.ok) fail("failed-precondition", me.reason);
}

async function actionGet(db, uid, data, nowMs) {
  await requireStillAllowed(db, uid);
  const row = await readChallengeFor(db, uid, data?.id);
  await closeExpired([row], nowMs);
  return {challenge: core.buildView(row.id, row.data, uid, nowMs)};
}

async function actionSubmit(db, uid, data, nowMs) {
  const answers = Array.isArray(data?.answers) ? data.answers.slice(0, core.BEE_WORD_COUNT) : null;
  if (!answers) fail("invalid-argument", "bad_answers");
  await requireStillAllowed(db, uid);
  const {ref, id} = await readChallengeFor(db, uid, data?.id);
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const challenge = snap.exists ? snap.data() : null;
    const graded = core.gradeRound(challenge?.words, answers);
    const applied = core.applyRound(challenge, uid, graded, nowMs);
    if (!applied.ok) return {applied, challenge};
    tx.update(ref, applied.patch);
    return {applied, challenge: {...challenge, ...applied.patch}};
  });
  if (!outcome.applied.ok) {
    // Played already (a double tap, a retry): hand back what stands.
    if (outcome.applied.reason === "already_played" && outcome.challenge) {
      await markInviteRead(db, uid, id);
      return {challenge: core.buildView(id, outcome.challenge, uid, nowMs)};
    }
    fail("failed-precondition", outcome.applied.reason);
  }
  const challenge = outcome.challenge;
  await markInviteRead(db, uid, id);
  await payPoints(db, uid, core.BEE_POINTS.PART);
  if (outcome.applied.settled) {
    const bonuses = core.settleBonuses(challenge.players, outcome.applied.winner, outcome.applied.draw);
    for (const [player, points] of Object.entries(bonuses)) await payPoints(db, player, points);
    const other = core.otherPlayer(challenge, uid);
    if (other) {
      await notify(other, {
        type: "spelling_bee_result",
        title: "Your Spelling Bee result is in",
        body: `${(challenge.names || {})[uid] || "The other player"} has played. See who won.`,
        id,
      });
    }
  }
  return {challenge: core.buildView(id, challenge, uid, nowMs)};
}

async function actionDecline(db, uid, data, nowMs) {
  const {ref, id} = await readChallengeFor(db, uid, data?.id);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const c = snap.data() || {};
    if (c.toUid !== uid || c.state !== "open" || (c.rounds || {})[uid]) return c;
    const patch = {state: "closed", closedReason: "declined", closedAtMs: nowMs};
    tx.update(ref, patch);
    return {...c, ...patch};
  });
  if (result.state !== "open") await markInviteRead(db, uid, id);
  return {challenge: core.buildView(id, result, uid, nowMs)};
}

/**
 * The callable's body. The builder (onCall with its region and timeout) lives
 * in functions/index.js, where the functions manifest guard freezes it.
 *
 * @param {{auth?: {uid?: string}, data?: object}} request
 */
async function handleSpellingBee(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to play Spelling Bee.");
  const data = request.data || {};
  const db = getFirestore();
  const nowMs = Date.now();
  switch (data.action) {
    case "home": return actionHome(db, uid, nowMs);
    case "findFriend": return actionFindFriend(db, uid, data);
    case "send": return actionSend(db, uid, data, nowMs);
    case "get": return actionGet(db, uid, data, nowMs);
    case "submit": return actionSubmit(db, uid, data, nowMs);
    case "decline": return actionDecline(db, uid, data, nowMs);
    default: throw new HttpsError("invalid-argument", "Unknown action.", {reason: "bad_action"});
  }
}

module.exports = {handleSpellingBee, LEADERBOARD_GAME_ID};
