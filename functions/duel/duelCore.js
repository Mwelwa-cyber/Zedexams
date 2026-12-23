/**
 * Pure decision core for the LIVE learner-vs-learner challenge (PROMPT 9).
 *
 * No Firebase imports — tests under plain `node` (the *Core.js pattern,
 * same as metaWhatsAppCore.js). The Firestore trigger and callable in
 * duel/index.js call into these; every ranked/awarded value is decided
 * here and written server-side, never accepted from a client.
 *
 * Compliance constraints baked into the shapes (Play Families):
 * - A match carries a RACE NICKNAME only (raceNickname below: an adjective
 *   and an animal, chosen from the uid) — never the learner's name, photo,
 *   school or email, nothing a child could be found or contacted through.
 *   (Until 2026-12 it carried the first word of the profile name, which for
 *   most learners is their real first name.)
 * - There is no message field anywhere in the model, and settle() never
 *   copies client text into the match doc.
 */

"use strict";

/** How long a queue entry may wait before it is considered stale. */
const QUEUE_TTL_MS = 2 * 60 * 1000;

/** Answers must arrive within this window of the match starting. */
const MATCH_TTL_MS = 10 * 60 * 1000;

/**
 * Pick an opponent from the waiting queue for a new entry.
 *
 * Rules: same grade, not yourself, oldest first, and never an entry stale
 * enough that its player has probably left (TTL) — pairing a live child
 * with a ghost gives them a race the opponent never runs.
 *
 * @param {Array<{uid:string, grade:number, createdAtMs:number}>} waiting
 * @param {{uid:string, grade:number}} incoming
 * @param {number} nowMs
 * @return {{uid:string}|null} the chosen opponent, or null to keep waiting
 */
function pickOpponent(waiting, incoming, nowMs) {
  const grade = Number(incoming.grade);
  if (!Number.isFinite(grade)) return null;
  const live = (waiting || [])
    .filter((w) => w && w.uid && w.uid !== incoming.uid)
    .filter((w) => Number(w.grade) === grade)
    .filter((w) => nowMs - (Number(w.createdAtMs) || 0) <= QUEUE_TTL_MS)
    .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  return live.length ? { uid: live[0].uid } : null;
}

/**
 * May a race be drawn from this games doc? It needs questions, and an admin
 * must not have switched it off (`active: false` hides a game from learners;
 * a doc with no `active` field is live, as everywhere else).
 *
 * @param {object|null|undefined} game  games/{id} data
 * @return {boolean}
 */
function canRaceOnGame(game) {
  if (!game || game.active === false) return false;
  return Array.isArray(game.questions) && game.questions.length > 0;
}

/**
 * Deterministically draw the shared question set from a game's bank.
 *
 * Both players MUST get the same questions in the same order — that is
 * the fairness the VS screen promises — so the draw is seeded by the
 * match id, not Math.random(). Each drawn question's OPTIONS are dealt
 * in a fresh (seeded) order too: the banks mostly list the correct
 * answer first, so serving stored order would let either player win by
 * always tapping the top option. The match doc stores the dealt order
 * and `gradeSubmission` grades against that same stored copy, so both
 * players see — and are graded on — one identical deal.
 *
 * @param {Array<object>} bank   the game's question objects
 * @param {string} seed          the match id
 * @param {number} count
 * @return {Array<object>} the drawn questions (copies, options dealt)
 */
function drawQuestions(bank, seed, count = 5) {
  const list = Array.isArray(bank) ? bank.filter(Boolean) : [];
  // Small deterministic PRNG (mulberry32) seeded from the match id.
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  const rand = () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h = (h ^= h >>> 16) >>> 0;
    return h / 4294967296;
  };
  let drawn;
  if (list.length <= count) {
    drawn = list.slice();
  } else {
    const pool = list.slice();
    drawn = [];
    while (drawn.length < count && pool.length) {
      drawn.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    }
  }
  return drawn.map((q) => shuffleQuestionOptions(q, rand));
}

/**
 * A copy of `q` with its options dealt in a fresh order. A STRING
 * `answer` needs no remapping (`correctIndexOf` matches it by text
 * wherever the option moved). An integer `answer` is an index into the
 * OLD order, so it is normalised to the TEXT of the option it named —
 * not remapped to the new index — because the live client's verdict
 * paint (`DuelLive` via the client `correctIndexFor`) interprets every
 * answer as option text: a dealt integer index over numeric-text
 * options would grade right on the server and paint wrong on screen.
 * Text resolves identically on both sides. A question with no options
 * array is returned untouched.
 */
function shuffleQuestionOptions(q, rand) {
  if (!Array.isArray(q?.options) || q.options.length < 2) return q;
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const out = { ...q, options: order.map((i) => q.options[i]) };
  if (Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length) {
    out.answer = String(q.options[q.answer]);
  }
  return out;
}

/**
 * Index of the correct option for a bank question. The games bank stores
 * `answer` as the answer STRING ('42'), compared loosely against options
 * — this mirrors the client's canonical `correctIndexFor`
 * (src/features/games/lib/timedQuizCore.js) exactly, because grading
 * against a different comparison than the one the runner renders with
 * would mark honest answers wrong. An integer `answer` is accepted as an
 * index for banks that store it that way. -1 when nothing matches.
 */
function correctIndexOf(question) {
  const options = Array.isArray(question?.options) ? question.options : [];
  const answer = question?.answer;
  if (Number.isInteger(answer)) return answer >= 0 && answer < options.length ? answer : -1;
  return options.findIndex((o) => String(o) === String(answer));
}

/**
 * Grade a submitted answer sheet against the bank — the server's copy,
 * never the client's. A submission is an array of option indexes (or
 * null for unanswered), positional against the match's question order.
 *
 * @param {Array<object>} questions  the match's drawn questions
 * @param {Array<number|null>} submitted
 * @return {{correct:number, total:number, score:number}}
 */
function gradeSubmission(questions, submitted) {
  const qs = Array.isArray(questions) ? questions : [];
  const subs = Array.isArray(submitted) ? submitted : [];
  let correct = 0;
  qs.forEach((q, i) => {
    const want = correctIndexOf(q);
    if (want >= 0 && subs[i] === want) correct += 1;
  });
  // 10 points per correct answer — mirrors the timed-quiz scale the
  // leaderboard already speaks.
  return { correct, total: qs.length, score: correct * 10 };
}

/**
 * Decide the match outcome once a player's graded score lands.
 *
 * Returns the patch to apply to the match doc. The match settles when
 * both players have a score; equal scores draw. A finished or expired
 * match refuses further submissions.
 *
 * @param {{state:string, players:string[], scores:object, startedAtMs:number}} match
 * @param {string} uid
 * @param {number} score  the SERVER-graded score for uid
 * @param {number} nowMs
 * @return {{ok:true, patch:object}|{ok:false, reason:string}}
 */
function settleMatch(match, uid, score, nowMs) {
  if (!match || match.state === "done") return { ok: false, reason: "match_done" };
  if (!Array.isArray(match.players) || !match.players.includes(uid)) {
    return { ok: false, reason: "not_a_player" };
  }
  if (nowMs - (Number(match.startedAtMs) || 0) > MATCH_TTL_MS) {
    return { ok: false, reason: "match_expired" };
  }
  const scores = { ...(match.scores || {}) };
  if (Number.isFinite(scores[uid])) return { ok: false, reason: "already_submitted" };
  scores[uid] = score;

  const [a, b] = match.players;
  const bothIn = Number.isFinite(scores[a]) && Number.isFinite(scores[b]);
  const patch = { scores };
  if (bothIn) {
    patch.state = "done";
    patch.winner = scores[a] === scores[b] ? null : (scores[a] > scores[b] ? a : b);
    patch.draw = scores[a] === scores[b];
  }
  return { ok: true, patch };
}

/**
 * Live races are open to every learner (owner decision, 2026-12-13), with
 * no parent-approval step. What stands in its place is a one-time agreement
 * the learner taps through before their first race, saying what a race is:
 * another learner in their grade, a nickname only, no chat, no voice. The
 * client writes users/{uid}.liveRaceAgreement = {version, agreedAt}; this is
 * the version that counts. Bump it if what the agreement SAYS changes, and
 * every learner sees it again before their next race. The client copy of
 * this number is src/features/games/lib/duelAccess.js — they move together,
 * and duelAccess.test.js fails if they don't.
 */
const LIVE_RACE_AGREEMENT_VERSION = 1;

/**
 * May this account be paired in a live race? Two things, both read from the
 * user's own profile:
 * - the guardian's "Live challenges" control is not switched OFF (only a
 *   literal `false` is a decision — see guardianControlsCore's three-valued
 *   rule; an absent control is no decision), and
 * - the learner has agreed to the current version of the race agreement.
 *
 * Checked in the matchmaking trigger for BOTH players, so a client that
 * skips the agreement screen still never gets paired.
 *
 * @param {object|null|undefined} profile  users/{uid} data
 * @return {boolean}
 */
function mayRaceLive(profile) {
  if (!profile || typeof profile !== "object") return false;
  const controls = profile.guardianControls;
  if (controls && typeof controls === "object" && controls.challenges === false) return false;
  const agreement = profile.liveRaceAgreement;
  if (!agreement || typeof agreement !== "object") return false;
  return Number(agreement.version) >= LIVE_RACE_AGREEMENT_VERSION;
}

const NICK_ADJECTIVES = [
  "Brave", "Swift", "Clever", "Bright", "Bold", "Quick", "Mighty", "Happy",
  "Sharp", "Calm", "Lucky", "Steady", "Keen", "Kind", "Proud", "Wise",
];
const NICK_ANIMALS = [
  "Lion", "Eagle", "Zebra", "Cheetah", "Elephant", "Leopard", "Buffalo", "Hippo",
  "Rhino", "Giraffe", "Crane", "Kudu", "Impala", "Hornbill", "Falcon", "Otter",
];

/**
 * The name a learner races under: an adjective and an animal, picked from a
 * hash of their uid, so the same learner is always the same "Swift Kudu"
 * and nothing about it comes from their profile. Not unique (256 pairs) —
 * it only has to tell two racers apart, which raceNames handles.
 *
 * @param {string} uid
 * @return {string}
 */
function raceNickname(uid) {
  const text = String(uid || "");
  // FNV-1a, 32-bit.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const adj = NICK_ADJECTIVES[h % NICK_ADJECTIVES.length];
  const animal = NICK_ANIMALS[(h >>> 8) % NICK_ANIMALS.length];
  return `${adj} ${animal}`;
}

/**
 * The `names` map for a match. If both players drew the same nickname the
 * second gets a "2", so the result screen never reads "Swift Kudu beat
 * Swift Kudu".
 *
 * @param {string} uidA
 * @param {string} uidB
 * @return {Object<string,string>}
 */
function raceNames(uidA, uidB) {
  const a = raceNickname(uidA);
  let b = raceNickname(uidB);
  if (b === a) b = `${b} 2`;
  return {[uidA]: a, [uidB]: b};
}

module.exports = {
  QUEUE_TTL_MS,
  LIVE_RACE_AGREEMENT_VERSION,
  mayRaceLive,
  raceNickname,
  raceNames,
  correctIndexOf,
  MATCH_TTL_MS,
  pickOpponent,
  canRaceOnGame,
  drawQuestions,
  gradeSubmission,
  settleMatch,
};
