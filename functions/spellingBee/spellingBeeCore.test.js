"use strict";

// Plain-node tests for the Spelling Bee challenge core.
// Run: node functions/spellingBee/spellingBeeCore.test.js

const assert = require("node:assert/strict");
const core = require("./spellingBeeCore");
const {BEE_WORDS, BEE_WORDS_GRADE} = require("./beeWords");
const {raceNickname} = require("../duel/duelCore");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

const NOW = Date.UTC(2026, 11, 19, 18, 0, 0);
const WORDS = core.drawWords(BEE_WORDS, "challenge-1");

function challenge(extra = {}) {
  return {
    players: ["a", "b"],
    fromUid: "a",
    toUid: "b",
    names: core.beeNames("a", "b"),
    grade: 7,
    words: WORDS,
    state: "open",
    rounds: {},
    createdAtMs: NOW,
    expiresAtMs: NOW + core.BEE_TTL_MS,
    ...extra,
  };
}

test("the three owner picks are the numbers in the core", () => {
  assert.equal(core.BEE_WORD_COUNT, 10);
  assert.equal(core.BEE_TTL_MS, 2 * 24 * 60 * 60 * 1000);
  assert.equal(core.BEE_POINTS.PART + core.BEE_POINTS.WIN_BONUS, 30);
  assert.equal(core.BEE_POINTS.PART + core.BEE_POINTS.DRAW_BONUS, 20);
  assert.equal(core.BEE_POINTS.PART, 10);
});

test("server word copy is Grade 7 and non-empty", () => {
  assert.equal(BEE_WORDS_GRADE, 7);
  assert.ok(BEE_WORDS.length > 100);
  for (const w of BEE_WORDS) {
    assert.match(w.word, /^[A-Za-z]+$/, "letters only (three month/day names keep their capital)");
    assert.ok(w.sentence.includes("___"));
  }
});

test("drawWords: 10 distinct words, repeatable by seed, different by seed", () => {
  assert.equal(WORDS.length, 10);
  assert.equal(new Set(WORDS.map((w) => w.word)).size, 10);
  assert.deepEqual(core.drawWords(BEE_WORDS, "challenge-1"), WORDS);
  assert.notDeepEqual(core.drawWords(BEE_WORDS, "challenge-2"), WORDS);
  for (const w of WORDS) assert.deepEqual(Object.keys(w).sort(), ["sentence", "word"]);
});

test("drawWords never repeats a word that sits twice in the bank", () => {
  const bank = [
    {word: "their", sentence: "a ___"}, {word: "their", sentence: "b ___"},
    {word: "there", sentence: "c ___"},
  ];
  const out = core.drawWords(bank, "x", 10);
  assert.equal(out.length, 2);
});

test("mayChallenge: learner with grade; guardian switch off refuses; others refused", () => {
  assert.deepEqual(core.mayChallenge({role: "learner", grade: 7}), {ok: true, grade: 7});
  assert.deepEqual(core.mayChallenge({role: "learner", grade: "7"}), {ok: true, grade: 7});
  assert.equal(core.mayChallenge({role: "learner", grade: 7, guardianControls: {challenges: false}}).reason, "guardian_off");
  assert.equal(core.mayChallenge({role: "learner", grade: 7, guardianControls: {challenges: null}}).ok, true);
  assert.equal(core.mayChallenge({role: "teacher", grade: 7}).reason, "not_learner");
  assert.equal(core.mayChallenge({role: "admin", grade: 7}).reason, "not_learner");
  assert.equal(core.mayChallenge({role: "learner"}).reason, "no_grade");
  assert.equal(core.mayChallenge(null).reason, "no_profile");
});

test("codes: made from the safe alphabet, typed codes tidied", () => {
  let i = 0;
  const seq = [0, 0.5, 0.99, 0.1, 0.3];
  const code = core.makeCode(() => seq[i++ % seq.length]);
  assert.equal(code.length, 5);
  assert.equal(core.normaliseCode(code), code);
  assert.equal(core.normaliseCode(" kd-482 "), "KD482");
  assert.equal(core.normaliseCode("kd482"), "KD482");
  assert.equal(core.normaliseCode("KD 48 2"), "KD482");
  assert.equal(core.normaliseCode("KD48"), null);
  assert.equal(core.normaliseCode("KD480"), null, "0 is not in the alphabet");
  assert.equal(core.normaliseCode("KDI82"), null, "I is not in the alphabet");
  for (const ch of core.CODE_ALPHABET) assert.ok(!"01OIL".includes(ch));
});

test("gradeRound marks on the server's words; case and spaces forgiven, blanks are misses", () => {
  const answers = WORDS.map((w) => w.word.toUpperCase());
  answers[1] = ` ${WORDS[1].word} `;
  answers[2] = "";
  answers[3] = WORDS[3].word + "x";
  const g = core.gradeRound(WORDS, answers);
  assert.equal(g.total, 10);
  assert.equal(g.correct, 8);
  assert.deepEqual(g.perWord.slice(0, 4), [true, true, false, false]);
  assert.equal(g.answers[0], WORDS[0].word);
});

test("applyRound: first round records, scores stay unsettled", () => {
  const c = challenge();
  const r = core.applyRound(c, "a", {correct: 8, perWord: [], answers: []}, NOW + 1000);
  assert.equal(r.ok, true);
  assert.equal(r.settled, false);
  assert.equal(r.patch.state, undefined);
  assert.equal(r.patch.rounds.a.correct, 8);
});

test("applyRound: second round settles — most right wins, equal is a draw", () => {
  const c = challenge({rounds: {a: {correct: 8, perWord: [], answers: []}}});
  const lost = core.applyRound(c, "b", {correct: 6, perWord: [], answers: []}, NOW + 1);
  assert.equal(lost.settled, true);
  assert.equal(lost.winner, "a");
  assert.equal(lost.patch.state, "done");
  const draw = core.applyRound(c, "b", {correct: 8, perWord: [], answers: []}, NOW + 1);
  assert.equal(draw.draw, true);
  assert.equal(draw.winner, null);
});

test("applyRound refuses: twice, a stranger, closed, expired", () => {
  const c = challenge({rounds: {a: {correct: 1}}});
  assert.equal(core.applyRound(c, "a", {correct: 9}, NOW).reason, "already_played");
  assert.equal(core.applyRound(c, "z", {correct: 9}, NOW).reason, "not_a_player");
  assert.equal(core.applyRound(challenge({state: "closed"}), "a", {correct: 9}, NOW).reason, "closed");
  assert.equal(core.applyRound(challenge(), "a", {correct: 9}, NOW + core.BEE_TTL_MS).reason, "expired");
});

test("points: win 30, draw 20 each, loss 10 — paid as 10 + bonus", () => {
  assert.deepEqual(core.settleBonuses(["a", "b"], "a", false), {a: 20});
  assert.deepEqual(core.settleBonuses(["a", "b"], null, true), {a: 10, b: 10});
  assert.equal(core.totalPointsFor("a", "a", false), 30);
  assert.equal(core.totalPointsFor("b", "a", false), 10);
  assert.equal(core.totalPointsFor("b", null, true), 20);
});

test("expiryPatch closes an open challenge after 2 days, and only then", () => {
  assert.equal(core.expiryPatch(challenge(), NOW + 1000), null);
  assert.equal(core.expiryPatch(challenge(), NOW + core.BEE_TTL_MS).state, "closed");
  assert.equal(core.expiryPatch(challenge({state: "done"}), NOW + core.BEE_TTL_MS * 2), null);
});

test("buildView hides the other player's score until both have played", () => {
  const c = challenge({rounds: {a: {correct: 8, perWord: WORDS.map((_, i) => i < 8), answers: WORDS.map((w) => w.word)}}});
  const forB = core.buildView("id1", c, "b", NOW + 1);
  assert.equal(forB.theyPlayed, true);
  assert.equal(forB.iPlayed, false);
  assert.equal(forB.result, undefined);
  assert.equal(JSON.stringify(forB).includes('"myCorrect":8'), false);
  assert.ok(!("rounds" in forB));
  assert.equal(forB.words.length, 10, "b gets the words to spell");
  const forA = core.buildView("id1", c, "a", NOW + 1);
  assert.equal(forA.myCorrect, 8);
  assert.equal(forA.words, undefined, "a has played, no fresh word list");
  assert.equal(forA.myWords.length, 10);
  assert.equal(forA.result, undefined);
});

test("buildView never carries a uid; names are race nicknames", () => {
  const c = challenge({rounds: {a: {correct: 8, perWord: [], answers: []}, b: {correct: 6, perWord: [], answers: []}}, state: "done", winner: "a", draw: false});
  const v = core.buildView("id1", c, "b", NOW + 1);
  const text = JSON.stringify(v);
  assert.ok(!/"a"|"b"/.test(text.replace(/"[a-z]+":/g, "")), "no uid values");
  assert.equal(v.myName, c.names.b);
  assert.equal(v.theirName, raceNickname("a"));
  assert.equal(v.result.outcome, "lost");
  assert.equal(v.result.points, 10);
  assert.equal(v.result.theirCorrect, 8);
  assert.equal(v.result.perWord.length, 10);
});

test("the result never shows the other player's word-by-word marks or spellings", () => {
  const theirAnswers = WORDS.map((w) => `zz${w.word}`);
  const c = challenge({
    state: "done", winner: "a", draw: false,
    rounds: {
      a: {correct: 3, perWord: WORDS.map((_, i) => i < 3), answers: theirAnswers},
      b: {correct: 2, perWord: WORDS.map((_, i) => i < 2), answers: WORDS.map((w) => w.word)},
    },
  });
  const v = core.buildView("id1", c, "b", NOW + 1);
  for (const row of v.result.perWord) assert.deepEqual(Object.keys(row).sort(), ["me", "word"]);
  const text = JSON.stringify(v);
  for (const a of theirAnswers) assert.equal(text.includes(a), false, "no answer of theirs in the view");
  assert.equal(v.result.theirCorrect, 3, "their score still shows");
});

test("buildView reads an open, timed-out challenge as closed", () => {
  const v = core.buildView("id1", challenge(), "b", NOW + core.BEE_TTL_MS + 1);
  assert.equal(v.state, "closed");
  assert.equal(v.words, undefined);
});

test("maySend: 5 a day, not yourself, one open challenge per pair", () => {
  const sent = Array.from({length: 5}, (_, i) => ({fromUid: "a", players: ["a", `x${i}`], state: "done", createdAtMs: NOW - 1000}));
  assert.equal(core.maySend(sent, "a", "b", NOW).reason, "too_many_today");
  assert.equal(core.maySend(sent.slice(0, 4), "a", "b", NOW).ok, true);
  assert.equal(core.maySend([], "a", "a", NOW).reason, "own_code");
  assert.equal(core.maySend([challenge()], "a", "b", NOW + 1).reason, "already_open");
  assert.equal(core.maySend([challenge()], "a", "b", NOW + core.BEE_TTL_MS).ok, true, "an expired one does not block");
});

test("randomCandidates: same grade, recent, not self, not excluded", () => {
  const players = [
    {uid: "a", grade: 7, lastSeenMs: NOW},
    {uid: "b", grade: 7, lastSeenMs: NOW},
    {uid: "c", grade: 6, lastSeenMs: NOW},
    {uid: "d", grade: 7, lastSeenMs: NOW - core.ACTIVE_WINDOW_MS - 1},
    {uid: "e", grade: 7, lastSeenMs: NOW - 1000},
  ];
  const out = core.randomCandidates(players, {uid: "a", grade: 7}, ["e"], NOW, () => 0.3);
  assert.deepEqual(out, ["b"]);
});

test("openInvitesFor counts unanswered, unexpired invitations only", () => {
  const list = [
    challenge(),
    challenge({rounds: {b: {correct: 1}}}),
    challenge({state: "done"}),
    challenge({expiresAtMs: NOW - 1}),
  ];
  assert.equal(core.openInvitesFor(list, "b", NOW), 1);
});

test("beeNames never gives both players the same name", () => {
  // Find two uids that hash to the same nickname, then check the second gets a "2".
  const seen = new Map();
  let pair = null;
  for (let i = 0; i < 5000 && !pair; i += 1) {
    const uid = `u${i}`;
    const nick = raceNickname(uid);
    if (seen.has(nick)) pair = [seen.get(nick), uid];
    else seen.set(nick, uid);
  }
  assert.ok(pair, "a nickname collision exists among 5000 uids");
  const n = core.beeNames(pair[0], pair[1]);
  assert.notEqual(n[pair[0]], n[pair[1]]);
  assert.equal(n[pair[1]], `${n[pair[0]]} 2`);
});

console.log(`spellingBeeCore: ${passed} passed`);
