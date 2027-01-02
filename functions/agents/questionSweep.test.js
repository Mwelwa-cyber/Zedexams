/**
 * Qix's waiting-list sweep, run against a small in-memory question bank.
 * Run: node functions/agents/questionSweep.test.js
 */

const assert = require("node:assert");
const core = require("./questionSweepCore");
const {runQuestionSweep} = require("./questionSweep");
const {buildUserContent, buildBlindContent} = require("./questionReviewCore");

const BUCKET = "b.app";
const pic = (path) => `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media`;
const NOW = Date.parse("2026-12-29T08:00:00Z");

function fakeDb(bank, control) {
  const bankCol = new Map(Object.entries(bank));
  const at = (o, p) => p.split(".").reduce((v, k) => (v == null ? v : v[k]), o);
  const snapOf = (id, v) => ({id, exists: Boolean(v), data: () => v, get: (k) => at(v, k)});
  const docRef = (id) => ({id, get: async () => snapOf(id, bankCol.get(id))});
  const query = (filters = [], after = null, max = Infinity) => ({
    where: (f, op, v) => query([...filters, [f, op, v]], after, max),
    orderBy: () => query(filters, after, max),
    startAfter: (id) => query(filters, id, max),
    select: () => query(filters, after, max),
    limit: (n) => query(filters, after, n),
    count: () => ({get: async () => ({data: () => ({count: rows(filters, null, Infinity).length})})}),
    get: async () => ({docs: rows(filters, after, max).map((id) => snapOf(id, bankCol.get(id)))}),
  });
  const rows = (filters, after, max) => [...bankCol.keys()].sort().filter((id) => (!after || id > after) &&
    filters.every(([f, op, v]) => (op === "in" ? v.includes(at(bankCol.get(id), f)) : at(bankCol.get(id), f) === v))).slice(0, max);
  const state = {control};
  return {
    bankCol, state,
    collection: () => ({...query(), doc: docRef}),
    doc: () => ({
      get: async () => snapOf("qix", state.control),
      set: async (v) => { state.control = {...state.control, ...v}; },
    }),
    runTransaction: (fn) => fn({
      get: (ref) => ref.get(),
      update: (ref, v) => bankCol.set(ref.id, {...bankCol.get(ref.id), ...v}),
    }),
  };
}

const files = {"a.png": "AAA", "a-copy.png": "AAA", "b.png": "BBB"};
const bucket = {name: BUCKET, file: (p) => ({getMetadata: async () => {
  if (p === "down.png") throw Object.assign(new Error("busy"), {code: 503});
  if (!files[p]) throw Object.assign(new Error("No such object"), {code: 404});
  return [{md5Hash: files[p]}];
}})};

const mcq = {type: "mcq", text: "Which nutrient repairs tissues?", options: ["Proteins", "Fats"], correctAnswer: 0, passage: null};
const next = (file) => ({type: "mcq", text: "Which one comes next?", options: ["A", "B"], correctAnswer: 0, imageUrl: pic(file), passage: null});
const good = {answerCorrectness: 95, accuracy: 95};
const row = (q, over = {}) => ({ownerId: "t", version: 1, fingerprint: "f", reviewStatus: "needs_admin", masterEligible: false, data: JSON.stringify(q), ...over});
const checked = (scores, recommendation = "needs_admin") => ({aiReview: {recommendation, scores}});
const shared = (q) => row(q, {reviewStatus: "approved", masterEligible: true});
const dup = (q, of, over) => row(q, {reviewStatus: "duplicate", duplicateOf: of, aiReview: {recommendation: "duplicate"}, ...over});

async function sweep(bank, {control = {autoApprove: true}, review, answerBlind, budget = {enabled: false}, limits} = {}) {
  const db = fakeDb(bank, control);
  const calls = [];
  const spy = (name, fn) => async (a) => { calls.push([name, a.row.id, Boolean(a.lookalike)]); return fn ? fn(a, db) : null; };
  const result = await runQuestionSweep({
    db, bucket, now: () => NOW, serverTimestamp: () => "now", getBudget: async () => budget,
    review: spy("review", review), answerBlind: spy("blind", answerBlind),
    limits: {...core.LIMITS, ...limits},
  });
  return {db, calls, result, get: (id) => db.bankCol.get(id), status: (id) => db.bankCol.get(id).reviewStatus};
}

const tests = {
  "does nothing while Auto-approve is off or Qix is paused": async () => {
    for (const control of [{}, {autoApprove: false}, {autoApprove: true, paused: true}]) {
      const s = await sweep({a: row(mcq, checked(good))}, {control});
      assert.deepEqual([s.result.ran, s.status("a"), s.db.state.control], [false, "needs_admin", control]);
    }
  },

  "shares what was checked and not doubted, with no AI": async () => {
    const s = await sweep({a: row(mcq, checked(good))});
    assert.deepEqual([s.status("a"), s.get("a").masterEligible, s.get("a").reviewedBy, s.calls.length], ["approved", true, "qix", 0]);
  },

  "tells picture questions with the same words apart by what the pictures hold": async () => {
    const s = await sweep({
      orig: shared(next("a.png")), same: dup(next("a-copy.png"), "orig"), other: dup(next("b.png"), "orig"),
    }, {review: () => ({recommendation: "approve", scores: good, sameAsOther: false})});
    assert.deepEqual([s.status("same"), s.get("same").duplicateOf, s.status("other")], ["merged", "orig", "approved"]);
    assert.deepEqual(s.calls, [["review", "other", true]]);
  },

  "leaves Special Papers alone, and goes on past them": async () => {
    const s = await sweep({a: row(mcq, {...checked(good), subject: "special-paper-1"}), b: row(next("a.png"), {subject: "Special Paper 2"}), c: row(mcq, checked(good))});
    assert.deepEqual([...["a", "b", "c"].map(s.status), s.calls.length, s.result.looked], ["needs_admin", "needs_admin", "approved", 0, 3]);
  },

  "a second copy of a question shared in the same run is put away": async () => {
    const s = await sweep({a: row(mcq, checked(good)), b: dup(mcq, "zz"), c: row(mcq, checked(good))});
    assert.deepEqual(["a", "b", "c"].map(s.status), ["approved", "merged", "merged"]);
    assert.equal(s.calls.length, 0);
  },

  "a question that may have lost its map or passage waits, and is no original for a copy": async () => {
    const {passage: _none, ...old} = mcq;
    const s = await sweep({a: row(old, checked(good)), o: shared(old), b: row(mcq, checked(good))});
    assert.deepEqual([s.status("a"), s.status("b"), s.calls.length], ["needs_admin", "approved", 0]);
    const maps = await sweep({o: shared({...mcq, passage: {imageUrl: pic("a.png")}}), a: dup({...mcq, passage: {imageUrl: pic("a-copy.png")}}, "o"),
      b: dup({...mcq, passage: {imageUrl: pic("b.png")}}, "o")});
    assert.deepEqual([maps.status("a"), maps.status("b")], ["merged", "duplicate"]);
  },

  "a reworded copy is put away only when the AI says so and the other is shared": async () => {
    const reworded = {...mcq, text: "Tissues are repaired by which nutrient?"};
    const review = () => ({recommendation: "approve", scores: good, sameAsOther: true});
    assert.equal((await sweep({o: shared(mcq), a: dup(reworded, "o")}, {review})).status("a"), "merged");
    assert.equal((await sweep({o: row(mcq, {reviewStatus: "private_saved"}), a: dup(reworded, "o")}, {review})).status("a"), "approved");
  },

  "never shares a question with no answer, a lost picture or a page to tick": async () => {
    const s = await sweep({
      none: row({...mcq, answerKnown: false}, checked(good)), lost: row(next("gone.png"), checked(good)),
      tick: row({...mcq, tickPage: {imageUrl: "x", zones: [{x: 0, y: 0}]}}, checked(good)), bad: row(mcq, {...checked(good), data: "{oops"}),
    });
    for (const [id, reason] of [["none", "no_answer"], ["lost", "no_picture"], ["tick", "tick_page"], ["bad", "unreadable"]]) {
      assert.deepEqual([s.status(id), s.get(id).masterEligible, s.get(id).autoReview.reason], ["private_saved", false, core.REASONS[reason]]);
    }
    assert.equal(s.calls.length, 0);
  },

  "a picture that could not be looked up stays on the list": async () => {
    const s = await sweep({a: row(next("down.png"), checked(good)), b: row({...mcq, imageUrl: "https://else.where/x.png"}, checked(good))});
    assert.deepEqual([s.status("a"), s.status("b")], ["needs_admin", "needs_admin"]);
  },

  "a doubted answer is shared only when a blind second answer agrees, and surely": async () => {
    const doubted = () => ({a: row(mcq, checked({answerCorrectness: 40, accuracy: 90}))});
    const say = (over) => ({answerBlind: () => ({choice: 0, oneRightAnswer: true, confidence: 95, ...over})});
    assert.equal((await sweep(doubted(), say())).status("a"), "approved");
    for (const over of [{choice: 1}, {confidence: 60}, {oneRightAnswer: false}, {choice: "0"}]) {
      assert.equal((await sweep(doubted(), say(over))).status("a"), "private_saved");
    }
    const written = {type: "short_answer", text: "Name a nutrient", correctAnswer: "Fat", passage: null};
    assert.equal((await sweep({a: row(written, checked({answerCorrectness: 10, accuracy: 10}))})).status("a"), "private_saved");
  },

  "an answer a person decided is not doubted again, until the question changes": async () => {
    const decided = (settled) => row(mcq, {...checked({answerCorrectness: 10, accuracy: 90}), version: 2, answerCheck: {settled}});
    const s = await sweep({a: decided(2), b: {...decided(1), data: JSON.stringify({...mcq, text: "Another question?"}), fingerprint: "another"}}, {answerBlind: () => ({choice: 1, oneRightAnswer: true, confidence: 95})});
    assert.deepEqual([s.status("a"), s.status("b"), s.calls.length], ["approved", "private_saved", 1]);
  },

  "a check that never ran is run again, and a rejected question is not shared": async () => {
    const s = await sweep({a: row(mcq, {aiReview: {recommendation: "needs_admin", summary: "could not run"}})},
      {review: () => ({recommendation: "reject", scores: good})});
    assert.deepEqual([s.status("a"), s.get("a").autoReview.reason, s.get("a").aiReview.recommendation],
      ["private_saved", core.REASONS.rejected, "reject"]);
  },

  "stops asking when the AI is down, and gives up on one question after three tries": async () => {
    const bank = Object.fromEntries(["a", "b", "c", "d", "e"].map((id) => [id, dup({...mcq, text: `Q ${id}`}, "x")]));
    const s = await sweep(bank, {review: () => { throw new Error("529"); }});
    assert.deepEqual([s.calls.length, s.result.held, s.get("a").autoReview.attempts, s.get("e").autoReview], [3, "ai_down", 1, undefined]);
    const tired = await sweep({a: dup(mcq, "x", {autoReview: {attempts: 3, version: 1}})}, {review: () => assert.fail("asked again")});
    assert.equal(tired.status("a"), "duplicate");
    assert.equal(core.attemptsOn({version: 2, autoReview: {attempts: 3, version: 1}}), 0);
  },

  "keeps to the day's number and the month's budget, and still does the free steps": async () => {
    const bank = () => ({a: dup({...mcq, text: "one"}, "x"), b: dup({...mcq, text: "two"}, "x"), z: row(mcq, checked(good))});
    const review = () => ({recommendation: "approve", scores: good});
    const one = await sweep(bank(), {review, control: {autoApprove: true, sweep: {day: "2026-12-29", today: {ai: core.LIMITS.aiPerDay - 1}}}});
    assert.deepEqual([one.calls.length, one.status("b"), one.status("z")], [1, "duplicate", "approved"]);
    const poor = await sweep(bank(), {review, budget: {enabled: true, ratio: 0.6}});
    assert.deepEqual([poor.calls.length, poor.result.held, poor.status("z")], [0, "budget", "approved"]);
  },

  "the first check is kept when the second has to wait": async () => {
    const s = await sweep({a: dup(mcq, "x")}, {limits: {aiPerRun: 1}, review: () => ({recommendation: "needs_admin", scores: {answerCorrectness: 20, accuracy: 20}})});
    assert.deepEqual([s.status("a"), s.get("a").aiReview.scores.accuracy], ["needs_admin", 20]);
  },

  "leaves alone a question somebody changed meanwhile": async () => {
    const s = await sweep({a: dup(mcq, "x")}, {review: (a, db) => {
      db.bankCol.set("a", {...db.bankCol.get("a"), reviewStatus: "pending_review"});
      return {recommendation: "approve", scores: good};
    }});
    assert.deepEqual([s.status("a"), s.result.today.approved], ["pending_review", 0]);
  },

  "goes down the list and starts again at the top": async () => {
    const stuck = (id) => row({...mcq, text: id, imageUrl: pic("down.png")}, checked(good));
    const bank = {a: stuck("a"), b: stuck("b"), c: stuck("c")};
    const at = async (cursor) => (await sweep(bank, {limits: {rowsPerRun: 2}, control: {autoApprove: true, sweep: {cursor}}})).result;
    assert.deepEqual([(await at(null)).cursor, (await at("b")).cursor, (await at("c")).cursor, (await at("c")).looked], ["b", null, "b", 2]);
  },

  "compares questions strictly": async () => {
    const same = (a, b) => core.questionIdentity(a) === core.questionIdentity(b);
    const doc = (...content) => JSON.stringify({type: "doc", content: [{type: "paragraph", content}]});
    const frac = (num) => ({...mcq, text: doc({type: "mathFraction", attrs: {num, den: "4"}})});
    assert.ok(same(mcq, {...mcq, text: doc({type: "text", text: mcq.text}), options: ["Fats", "<p>Proteins</p>"], correctAnswer: 1}));
    assert.ok(!same(mcq, {...mcq, correctAnswer: 1}));
    assert.ok(!same({...mcq, text: "3 + 4"}, {...mcq, text: "3 - 4"}));
    assert.ok(!same({...mcq, text: "Write zambia"}, {...mcq, text: "Write Zambia"}));
    assert.ok(!same(frac("1"), frac("3")));
    assert.ok(!same(mcq, {...mcq, passage: {text: "Read this"}}));
    assert.equal(core.questionIdentity({...mcq, answerKnown: false}), null);
  },

  "the blind question never carries the answer; the comparison is marked as such": async () => {
    const q = {...mcq, explanation: "Proteins build tissue", optionMedia: [{imageUrl: pic("a.png")}]};
    const blind = JSON.stringify(buildBlindContent(q, {}));
    assert.ok(!/correctAnswer|build tissue/.test(blind));
    assert.ok(blind.includes("option at index 0") && blind.includes("a.png"));
    assert.ok(JSON.stringify(buildUserContent(q, {}, "", mcq)).includes("For comparison only"));
    assert.ok(!JSON.stringify(buildUserContent(q, {}, "")).includes("For comparison only"));
  },
};

(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    await fn();
    console.log(`  ok  ${name}`);
  }
  console.log(`\n✓ ${Object.keys(tests).length} question sweep tests passed.`);
})().catch((err) => { console.error(err); process.exit(1); });
