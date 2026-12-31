/**
 * A question arriving in the bank a second time.
 * Run: node functions/agents/questionRepeat.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

// CI runs this without the functions packages: the shim only needs a delete mark.
const DELETE = Symbol("delete");
const load = Module._load;
Module._load = function(name, ...rest) {
  if (name === "firebase-admin/firestore") return {FieldValue: {delete: () => DELETE, serverTimestamp: () => "now"}, getFirestore: () => null};
  if (name === "firebase-functions/v2/firestore") return {onDocumentWritten: () => null};
  if (name === "../openaiEmbeddings") return {embedText: async () => null};
  return load.call(this, name, ...rest);
};
const {settleRepeat} = require("./questionReview");
const core = require("./questionRepeatCore");
Module._load = load;

const pic = (path) => `https://firebasestorage.googleapis.com/v0/b/b.app/o/${encodeURIComponent(path)}?alt=media&token=${path.length}`;
const UPLOAD = "quiz-images/t/1786826589675-standalone-21.png";
const COPY = (id, file = "1786826589675-standalone-21.png") => `question-bank-images/${id}/a1b2/0-${file}`;
const at = (n) => ({toMillis: () => n});

const mcq = {type: "mcq", text: "Which nutrient repairs tissues?", options: ["Proteins", "Fats"], correctAnswer: 0, passage: null};
const next = (path) => ({type: "mcq", text: "Which one comes next?", options: ["A", "B"], correctAnswer: 0, imageUrl: pic(path), passage: null});
const REF = "quizzes/q1/questions/x1";
const row = (q, over = {}) => ({
  ownerId: "t", fingerprint: "f", reviewStatus: "pending_review", masterEligible: false, version: 1,
  data: JSON.stringify(q), createdAt: at(1), ...over,
});
const shared = (q, over) => row(q, {reviewStatus: "approved", masterEligible: true, ...over});

function fakeDb(bank) {
  const rows = new Map(Object.entries(bank));
  const snap = (id) => ({id, exists: rows.has(id), data: () => rows.get(id), get: (k) => (rows.get(id) || {})[k]});
  const query = (filters) => ({
    where: (f, _op, v) => query([...filters, [f, v]]), limit: () => query(filters), select: () => query(filters),
    get: async () => ({docs: [...rows.keys()].filter((id) => filters.every(([f, v]) => rows.get(id)[f] === v)).map(snap)}),
  });
  return {
    rows,
    collection: () => ({...query([]), doc: (id) => ({id})}),
    runTransaction: (fn) => fn({
      get: async (ref) => snap(ref.id),
      update: (ref, v) => {
        const nextRow = {...rows.get(ref.id), ...v};
        for (const k of Object.keys(nextRow)) if (nextRow[k] === DELETE) delete nextRow[k];
        rows.set(ref.id, nextRow);
      },
    }),
  };
}

async function arrive(bank, id = "new") {
  const db = fakeDb(bank);
  const settled = await settleRepeat({db, questionId: id, docData: bank[id]});
  return {settled, get: (k) => db.rows.get(k)};
}
const later = (q, over) => row(q, {createdAt: at(9), captureKey: "k2", ...over});

const tests = {
  "a question the bank shares already is put away, and nothing else changes": async () => {
    const kept = shared(mcq, {ownerId: "someone"});
    const s = await arrive({old: kept, new: later(mcq)});
    assert.deepEqual([s.settled, s.get("new").reviewStatus, s.get("new").duplicateOf, s.get("new").captureKey], [true, "merged", "old", "k2"]);
    assert.deepEqual(s.get("old"), kept);
  },

  "a repeat of one still waiting is put away too, so copies no longer wait on each other": async () => {
    for (const reviewStatus of ["needs_admin", "duplicate", "private_saved"]) {
      const s = await arrive({old: row(mcq, {reviewStatus}), new: later(mcq, {sourceRef: REF})});
      assert.deepEqual([s.get("new").reviewStatus, s.get("old").reviewStatus], ["merged", reviewStatus]);
      assert.deepEqual([s.get("old").sourceRef, s.get("old").captureKey, s.get("new").captureKey], [REF, "k2", undefined]);
    }
  },

  "of two saved at once exactly one is kept": async () => {
    const bank = {a: row(mcq), b: row(mcq)};
    assert.equal((await arrive(bank, "a")).settled, false);
    assert.equal((await arrive(bank, "b")).get("b").duplicateOf, "a");
  },

  "somebody else's private question is not touched or pointed at": async () => {
    assert.equal((await arrive({old: row(mcq, {ownerId: "other", reviewStatus: "needs_admin"}), new: later(mcq)})).settled, false);
  },

  "a corrected answer updates the question it corrects, which is then read again": async () => {
    const fixed = {...mcq, correctAnswer: 1};
    const s = await arrive({
      old: shared(mcq, {sourceRef: REF, aiReview: {recommendation: "approve"}, topic: "Health"}),
      new: later(fixed, {sourceRef: REF, preview: "p"}),
    });
    const old = s.get("old");
    assert.deepEqual([JSON.parse(old.data).correctAnswer, old.reviewStatus, old.masterEligible, old.aiReview, old.version, old.topic, old.captureKey],
      [1, "pending_review", false, undefined, 2, "Health", "k2"]);
    assert.deepEqual([s.get("new").reviewStatus, s.get("new").duplicateOf], ["merged", "old"]);
  },

  "the same words with another answer is not a repeat when nothing says it is the same question": async () => {
    assert.equal((await arrive({old: shared(mcq), new: later({...mcq, correctAnswer: 1})})).settled, false);
  },

  "an edit never brings back what a person archived or kept private": async () => {
    for (const reviewStatus of ["archived", "private_saved"]) {
      const s = await arrive({old: row(mcq, {reviewStatus, sourceRef: REF}), new: later({...mcq, correctAnswer: 1}, {sourceRef: REF})});
      assert.deepEqual([s.get("old").reviewStatus, JSON.parse(s.get("old").data).correctAnswer], [reviewStatus, 1]);
    }
    const byChecker = row(mcq, {reviewStatus: "private_saved", sourceRef: REF, autoReview: {outcome: "aside"}});
    const s = await arrive({old: byChecker, new: later({...mcq, correctAnswer: 1}, {sourceRef: REF})});
    assert.equal(s.get("old").reviewStatus, "pending_review");
  },

  "picture questions with the same words are told apart by their pictures": async () => {
    const same = await arrive({old: shared(next(COPY("old"))), new: later(next(UPLOAD))});
    assert.equal(same.get("new").duplicateOf, "old");
    const other = await arrive({old: shared(next(COPY("old", "1786826589675-standalone-22.png"))), new: later(next(UPLOAD))});
    assert.equal(other.settled, false);
    const unnamed = await arrive({old: shared(next(COPY("old", "image.png"))), new: later(next("quiz-images/t/image.png"))});
    assert.equal(unnamed.settled, false);
  },

  "questions with the same words and another map are kept apart, and so is one that may have lost its map": async () => {
    const {passage: _none, ...old} = mcq;
    const map = (file) => ({...mcq, passage: {text: "Look at the map.", imageUrl: pic(COPY("old", file))}});
    const A = "1786826589675-a.png";
    assert.equal((await arrive({old: shared(map(A)), new: later(map(A))})).get("new").duplicateOf, "old");
    for (const [was, now] of [[map(A), map("1786826589675-b.png")], [mcq, map(A)], [old, mcq], [mcq, old], [old, old]]) {
      assert.equal((await arrive({old: shared(was), new: later(now)})).settled, false);
    }
  },

  "the same question of the same paper gains its map, and an older app cannot take it away": async () => {
    const {passage: _none, ...old} = mcq;
    const map = {...mcq, passage: {text: "Look at the map."}};
    const at1 = {sourceRef: REF};
    const gains = await arrive({old: shared(old, at1), new: later(map, at1)});
    assert.deepEqual([JSON.parse(gains.get("old").data).passage, gains.get("old").reviewStatus], [map.passage, "pending_review"]);
    const learns = await arrive({old: shared(old, at1), new: later(mcq, at1)});
    assert.deepEqual([JSON.parse(learns.get("old").data), learns.get("old").reviewStatus], [mcq, "approved"]);
    const same = await arrive({old: shared(map, at1), new: later(old, at1)});
    assert.deepEqual([JSON.parse(same.get("old").data), same.get("old").reviewStatus], [map, "approved"]);
    const edited = await arrive({old: shared(map, at1), new: later({...old, correctAnswer: 1}, at1)});
    assert.deepEqual(JSON.parse(edited.get("old").data), {...map, correctAnswer: 1});
  },

  "an answer corrected in the bank stays, when the quiz sends the old one again": async () => {
    const at1 = {sourceRef: REF, version: 2, answerCheck: {settled: 2}};
    const three = {...mcq, options: ["Fats", "Proteins", "Water"], explanation: "Fats."};
    const answerLog = [{from: JSON.stringify({correctAnswer: 0, explanation: "Fats."})}];
    const old = shared({...three, correctAnswer: 1, explanation: "Proteins."}, {...at1, answerLog});
    const asBefore = await arrive({old, new: later(three, {sourceRef: REF})});
    assert.deepEqual([asBefore.get("old").data, asBefore.get("old").reviewStatus], [old.data, "approved"]);
    // Its choices turned round and its marking guide rewritten: the answer is still the corrected one.
    const turned = {...three, options: ["Water", "Proteins", "Fats"], correctAnswer: 2, explanation: "See page 4."};
    const edited = (await arrive({old, new: later(turned, {sourceRef: REF})})).get("old");
    assert.deepEqual([JSON.parse(edited.data), edited.reviewStatus, edited.answerCheck], [{...turned, correctAnswer: 1}, "pending_review", {settled: 3}]);
    // One that Claude corrected by itself is not turned into one a person chose.
    const byClaude = {...old, answerCheck: {settled: null, fixed: 2}};
    assert.deepEqual((await arrive({old: byClaude, new: later(turned, {sourceRef: REF})})).get("old").answerCheck, {settled: null, fixed: 3});
    // Another answer, or other words, is the teacher's new version.
    for (const now of [{...three, correctAnswer: 2}, {...three, text: "Which one gives energy?"}]) {
      assert.deepEqual(JSON.parse((await arrive({old, new: later(now, {sourceRef: REF})})).get("old").data), now);
    }
  },

  "a rejected or put away question is never the one kept": async () => {
    for (const reviewStatus of ["rejected", "merged"]) {
      assert.equal((await arrive({old: row(mcq, {reviewStatus, sourceRef: REF}), new: later(mcq, {sourceRef: REF})})).settled, false);
    }
  },

  "a topic given in the quiz reaches the bank": async () => {
    const old = shared(mcq, {sourceRef: REF, topic: "Health"});
    assert.equal((await arrive({old, new: later(mcq, {sourceRef: REF, topic: "Food"})})).get("old").topic, "Food");
    assert.equal((await arrive({old: shared(mcq, {topic: "Health"}), new: later(mcq, {topic: "Food"})})).get("old").topic, "Health");
    assert.equal((await arrive({old, new: later(mcq, {sourceRef: REF})})).get("old").topic, "Health");
  },

  "a row that changed meanwhile, or a failed read, goes to the ordinary review": async () => {
    const bank = {old: shared(mcq), new: later(mcq)};
    const db = fakeDb(bank);
    const run = db.runTransaction;
    db.runTransaction = (fn) => { db.rows.set("old", shared({...mcq, text: "Edited"})); return run(fn); };
    assert.equal(await settleRepeat({db, questionId: "new", docData: bank.new}), false);
    assert.equal(db.rows.get("new").reviewStatus, "pending_review");
    const down = {collection: () => { throw new Error("offline"); }};
    await assert.rejects(settleRepeat({db: down, questionId: "new", docData: bank.new}));
    down.collection = () => ({where: () => { throw new Error("offline"); }});
    assert.equal(await settleRepeat({db: down, questionId: "new", docData: bank.new}), false);
  },

  "a question nobody answered is never matched": () => {
    const blank = {...mcq, answerKnown: false};
    assert.equal(core.decideRepeat({id: "n", ownerId: "t", question: blank}, [{id: "o", ownerId: "t", question: blank}]).action, "new");
  },
};

(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    await fn();
    console.log(`  ok  ${name}`);
  }
  console.log(`\n✓ ${Object.keys(tests).length} repeated question tests passed.`);
})().catch((err) => { console.error(err); process.exit(1); });
