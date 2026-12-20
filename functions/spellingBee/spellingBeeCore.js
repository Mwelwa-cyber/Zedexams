/**
 * Pure decision core for the Spelling Bee challenge.
 *
 * No Firebase imports — tests under plain `node` (the *Core.js pattern, like
 * functions/duel/duelCore.js). The callable in ./index.js reads and writes
 * Firestore and asks this module every question that has an answer.
 *
 * ── What a Spelling Bee challenge is ─────────────────────────────────────
 *
 * Turn based. A learner challenges another learner in the same grade —
 * a friend, by the 5-character code on the friend's Spelling Bee page, or
 * any learner of that grade the app picks. Both spell the SAME 10 words,
 * each in their own time. A missed word does not put anyone out: both
 * spell all 10 and the most right wins, so a draw is possible. Scores stay
 * hidden until both have played, and the challenge closes 2 days after it
 * was sent. (Owner's picks, 19 Dec 2026: the three defaults drawn in the
 * games mockup, "You can build it the way it is.")
 *
 * ── Privacy, by construction ─────────────────────────────────────────────
 *
 * - A challenge carries RACE NICKNAMES only (duelCore.raceNickname: an
 *   adjective and an animal, from a hash of the uid) — never a real name,
 *   photo, school or email.
 * - There is no message field anywhere. The words are drawn by the server
 *   from its own copy of the spelling bank, so no client text ever reaches
 *   the other learner.
 * - Clients never read the collections directly (the rules deny it). They
 *   get a VIEW built here, and `buildView` leaves the other player's score
 *   out until both have played, and their answers and word-by-word marks
 *   out always: the result is the two scores and who won, nothing more.
 *
 * ── Points ───────────────────────────────────────────────────────────────
 *
 * 10 for taking part, paid when a learner finishes their round; +20 more
 * for the winner (30 in all) or +10 each for a draw (20 each), paid when
 * the second round settles the challenge. They go to the games' weekly
 * leaderboard only, through the same rollup every game uses.
 */

"use strict";

const {raceNickname} = require("../duel/duelCore");

/** Words in one challenge. */
const BEE_WORD_COUNT = 10;

/** A challenge closes this long after it was sent. */
const BEE_TTL_MS = 2 * 24 * 60 * 60 * 1000;

/** Leaderboard points. A win pays PART + WIN_BONUS = 30, a draw PART + DRAW_BONUS = 20. */
const BEE_POINTS = Object.freeze({PART: 10, WIN_BONUS: 20, DRAW_BONUS: 10});

/** At most this many challenges SENT by one learner in 24 hours. */
const MAX_SENT_PER_DAY = 5;

/** A learner the app picks at random may hold at most this many unanswered invitations. */
const MAX_OPEN_INVITES = 3;

/** "Any learner in your grade" picks only from learners who opened Spelling Bee this recently. */
const ACTIVE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/** Friend codes: no 0/O or 1/I/L, so a code read aloud in class is typed right. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;

/** The longest answer kept. The longest bank word is far shorter. */
const MAX_ANSWER_LENGTH = 40;

const LEARNER_ROLES = Object.freeze(["learner", "student"]);

/**
 * May this account take part in Spelling Bee challenges at all?
 * A learner with a grade, whose guardian has not switched challenges off
 * (only a literal `false` is a decision — the same three-valued rule as
 * duelCore.mayRaceLive and src/utils/guardianControls).
 *
 * @param {object|null|undefined} profile users/{uid}
 * @return {{ok:true, grade:number}|{ok:false, reason:string}}
 */
function mayChallenge(profile) {
  if (!profile || typeof profile !== "object") return {ok: false, reason: "no_profile"};
  if (!LEARNER_ROLES.includes(profile.role)) return {ok: false, reason: "not_learner"};
  const grade = Number(profile.grade);
  if (!Number.isInteger(grade) || grade < 1 || grade > 12) return {ok: false, reason: "no_grade"};
  const controls = profile.guardianControls;
  if (controls && typeof controls === "object" && controls.challenges === false) {
    return {ok: false, reason: "guardian_off"};
  }
  return {ok: true, grade};
}

/**
 * A code typed by a learner, tidied: upper case, spaces and dashes gone.
 * Null when it cannot be a code.
 *
 * @param {any} raw
 * @return {string|null}
 */
function normaliseCode(raw) {
  const code = String(raw == null ? "" : raw).toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== CODE_LENGTH) return null;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/**
 * A fresh friend code.
 *
 * @param {() => number} rand  0 ≤ x < 1
 * @return {string}
 */
function makeCode(rand = Math.random) {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    out += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return out;
}

/** mulberry32 seeded from a string — the same small PRNG duelCore uses. */
function seededRandom(seed) {
  let h = 1779033703;
  const text = String(seed || "");
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h = (h ^= h >>> 16) >>> 0;
    return h / 4294967296;
  };
}

/**
 * The challenge's words, drawn from the bank, seeded by the challenge id so
 * the draw is repeatable. Distinct words only (the bank's homophone band can
 * hold a word twice with different sentences).
 *
 * @param {Array<{word:string, sentence:string}>} bank
 * @param {string} seed  the challenge id
 * @param {number} count
 * @return {Array<{word:string, sentence:string}>}
 */
function drawWords(bank, seed, count = BEE_WORD_COUNT) {
  const rand = seededRandom(seed);
  const pool = (Array.isArray(bank) ? bank : [])
    .filter((r) => r && typeof r.word === "string" && r.word && typeof r.sentence === "string");
  const out = [];
  const seen = new Set();
  while (out.length < count && pool.length) {
    const pick = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    const key = pick.word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({word: pick.word, sentence: pick.sentence});
  }
  return out;
}

/**
 * One typed answer, tidied for marking: lower case letters only. Spaces,
 * capitals and stray punctuation are not spelling mistakes.
 *
 * @param {any} raw
 * @return {string}
 */
function normaliseAnswer(raw) {
  return String(raw == null ? "" : raw).toLowerCase().replace(/[^a-z]/g, "").slice(0, MAX_ANSWER_LENGTH);
}

/**
 * Mark a round against the SERVER's word list. Answers are positional; a
 * missing answer is a miss.
 *
 * @param {Array<{word:string}>} words
 * @param {Array<any>} answers
 * @return {{correct:number, total:number, perWord:boolean[], answers:string[]}}
 */
function gradeRound(words, answers) {
  const list = Array.isArray(words) ? words : [];
  const given = Array.isArray(answers) ? answers : [];
  const perWord = [];
  const tidy = [];
  list.forEach((w, i) => {
    const a = normaliseAnswer(given[i]);
    tidy.push(a);
    perWord.push(a.length > 0 && a === normaliseAnswer(w.word));
  });
  return {correct: perWord.filter(Boolean).length, total: list.length, perWord, answers: tidy};
}

/** Has this challenge passed its closing time? */
function isExpired(challenge, nowMs) {
  return Number(challenge?.expiresAtMs) > 0 && nowMs >= Number(challenge.expiresAtMs);
}

/** The other player's uid. */
function otherPlayer(challenge, uid) {
  const players = Array.isArray(challenge?.players) ? challenge.players : [];
  return players.find((p) => p !== uid) || null;
}

/**
 * The patch that closes an open challenge whose time ran out, or null.
 * Nobody loses points: the taking-part 10 was paid when each round ended.
 */
function expiryPatch(challenge, nowMs) {
  if (!challenge || challenge.state !== "open") return null;
  if (!isExpired(challenge, nowMs)) return null;
  return {state: "closed", closedReason: "expired", closedAtMs: nowMs};
}

/**
 * Record one learner's round. Settles the challenge when it is the second.
 *
 * @param {object} challenge  the stored challenge
 * @param {string} uid
 * @param {{correct:number, perWord:boolean[], answers:string[]}} graded
 * @param {number} nowMs
 * @return {{ok:false, reason:string}|{ok:true, patch:object, settled:boolean, winner:string|null, draw:boolean}}
 */
function applyRound(challenge, uid, graded, nowMs) {
  if (!challenge) return {ok: false, reason: "not_found"};
  const players = Array.isArray(challenge.players) ? challenge.players : [];
  if (!players.includes(uid)) return {ok: false, reason: "not_a_player"};
  if (challenge.state !== "open") return {ok: false, reason: "closed"};
  if (isExpired(challenge, nowMs)) return {ok: false, reason: "expired"};
  const rounds = {...(challenge.rounds || {})};
  if (rounds[uid]) return {ok: false, reason: "already_played"};
  rounds[uid] = {
    correct: graded.correct,
    perWord: graded.perWord,
    answers: graded.answers,
    playedAtMs: nowMs,
  };
  const patch = {rounds};
  const [a, b] = players;
  const both = rounds[a] && rounds[b];
  if (!both) return {ok: true, patch, settled: false, winner: null, draw: false};
  const ca = Number(rounds[a].correct) || 0;
  const cb = Number(rounds[b].correct) || 0;
  const draw = ca === cb;
  const winner = draw ? null : (ca > cb ? a : b);
  patch.state = "done";
  patch.winner = winner;
  patch.draw = draw;
  patch.settledAtMs = nowMs;
  return {ok: true, patch, settled: true, winner, draw};
}

/**
 * Leaderboard points to pay when a settled challenge ends: the BONUS on top
 * of the 10 each player was already paid for taking part.
 *
 * @param {string[]} players
 * @param {string|null} winner
 * @param {boolean} draw
 * @return {Object<string, number>} uid → bonus points
 */
function settleBonuses(players, winner, draw) {
  const out = {};
  for (const p of players || []) {
    if (draw) out[p] = BEE_POINTS.DRAW_BONUS;
    else if (p === winner) out[p] = BEE_POINTS.WIN_BONUS;
  }
  return out;
}

/** Total points a player ends a settled challenge with (shown on the result). */
function totalPointsFor(uid, winner, draw) {
  if (draw) return BEE_POINTS.PART + BEE_POINTS.DRAW_BONUS;
  return uid === winner ? BEE_POINTS.PART + BEE_POINTS.WIN_BONUS : BEE_POINTS.PART;
}

/**
 * May `fromUid` send another challenge now? Looks at the challenges the
 * learner already has.
 *
 * @param {Array<object>} mine  challenges the learner is in
 * @param {string} fromUid
 * @param {string|null} toUid   null for "any learner"
 * @param {number} nowMs
 * @return {{ok:true}|{ok:false, reason:string}}
 */
function maySend(mine, fromUid, toUid, nowMs) {
  const list = Array.isArray(mine) ? mine : [];
  const sentToday = list.filter((c) => c && c.fromUid === fromUid
    && nowMs - (Number(c.createdAtMs) || 0) < 24 * 60 * 60 * 1000).length;
  if (sentToday >= MAX_SENT_PER_DAY) return {ok: false, reason: "too_many_today"};
  if (toUid) {
    if (toUid === fromUid) return {ok: false, reason: "own_code"};
    const openWithThem = list.some((c) => c && c.state === "open" && !isExpired(c, nowMs)
      && Array.isArray(c.players) && c.players.includes(toUid));
    if (openWithThem) return {ok: false, reason: "already_open"};
  }
  return {ok: true};
}

/**
 * Candidates for "any learner in my grade": learners who opened Spelling Bee
 * recently, not the sender, not anyone the sender already has an open
 * challenge with. Shuffled by `rand` so the same learner is not always the
 * one picked. The caller still checks each pick's profile (guardian switch)
 * and invitation count before using them.
 *
 * @param {Array<{uid:string, grade:number, lastSeenMs:number}>} players
 * @param {{uid:string, grade:number}} sender
 * @param {Set<string>|string[]} exclude
 * @param {number} nowMs
 * @param {() => number} rand
 * @return {string[]} uids, best first
 */
function randomCandidates(players, sender, exclude, nowMs, rand = Math.random) {
  const skip = new Set(exclude || []);
  const list = (players || [])
    .filter((p) => p && p.uid && p.uid !== sender.uid && !skip.has(p.uid))
    .filter((p) => Number(p.grade) === Number(sender.grade))
    .filter((p) => nowMs - (Number(p.lastSeenMs) || 0) <= ACTIVE_WINDOW_MS)
    .map((p) => p.uid);
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** How many unanswered invitations a learner holds. */
function openInvitesFor(challenges, uid, nowMs) {
  return (challenges || []).filter((c) => c && c.toUid === uid && c.state === "open"
    && !isExpired(c, nowMs) && !(c.rounds && c.rounds[uid])).length;
}

/**
 * The race-name pair for a challenge, made distinct if both learners drew
 * the same one (duelCore.raceNames does the same for live races).
 */
function beeNames(fromUid, toUid) {
  const a = raceNickname(fromUid);
  let b = raceNickname(toUid);
  if (b === a) b = `${b} 2`;
  return {[fromUid]: a, [toUid]: b};
}

/**
 * What one learner may see of a challenge. Never the other player's score,
 * answers or per-word marks until BOTH have played. Never a uid.
 *
 * @param {string} id
 * @param {object} c  the stored challenge
 * @param {string} viewer
 * @param {number} nowMs
 * @return {object}
 */
function buildView(id, c, viewer, nowMs) {
  const them = otherPlayer(c, viewer);
  const rounds = c.rounds || {};
  const mine = rounds[viewer] || null;
  const theirs = them ? (rounds[them] || null) : null;
  const words = Array.isArray(c.words) ? c.words : [];
  let state = c.state;
  if (state === "open" && isExpired(c, nowMs)) state = "closed";
  const view = {
    id,
    sentByMe: c.fromUid === viewer,
    myName: (c.names || {})[viewer] || "",
    theirName: them ? ((c.names || {})[them] || "") : "",
    grade: Number(c.grade) || null,
    wordCount: words.length,
    createdAtMs: Number(c.createdAtMs) || 0,
    expiresAtMs: Number(c.expiresAtMs) || 0,
    state,
    closedReason: state === "closed" ? (c.closedReason || "expired") : null,
    iPlayed: !!mine,
    theyPlayed: !!theirs,
    myCorrect: mine ? Number(mine.correct) || 0 : null,
  };
  // The words to spell: only while it is this learner's turn. After their
  // round, their own words come back with their marks (practice list).
  if (state === "open" && !mine) {
    view.words = words.map((w) => ({word: w.word, sentence: w.sentence}));
  }
  if (mine) {
    view.myWords = words.map((w, i) => ({
      word: w.word,
      sentence: w.sentence,
      right: !!(mine.perWord || [])[i],
      answer: String((mine.answers || [])[i] || ""),
    }));
  }
  if (state === "done" && mine && theirs) {
    const draw = !!c.draw;
    const iWon = !draw && c.winner === viewer;
    view.result = {
      outcome: draw ? "draw" : (iWon ? "won" : "lost"),
      myCorrect: Number(mine.correct) || 0,
      theirCorrect: Number(theirs.correct) || 0,
      points: totalPointsFor(viewer, c.winner, draw),
      // The learner's OWN marks only. Which words the other player got
      // wrong is theirs: the result says who won and by how many, never
      // their word-by-word marks or spellings (owner, 20 Dec 2026).
      perWord: words.map((w, i) => ({
        word: w.word,
        me: !!(mine.perWord || [])[i],
      })),
    };
  }
  return view;
}

module.exports = {
  BEE_WORD_COUNT,
  BEE_TTL_MS,
  BEE_POINTS,
  MAX_SENT_PER_DAY,
  MAX_OPEN_INVITES,
  ACTIVE_WINDOW_MS,
  CODE_ALPHABET,
  CODE_LENGTH,
  mayChallenge,
  normaliseCode,
  makeCode,
  seededRandom,
  drawWords,
  normaliseAnswer,
  gradeRound,
  isExpired,
  otherPlayer,
  expiryPatch,
  applyRound,
  settleBonuses,
  totalPointsFor,
  maySend,
  randomCandidates,
  openInvitesFor,
  beeNames,
  buildView,
};
