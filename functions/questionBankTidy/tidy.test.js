/**
 * Clearing the copies already waiting, run against a small in-memory bank.
 * Run: node functions/questionBankTidy/tidy.test.js
 */

const assert = require("node:assert");
const {tidyQuestionBank, LIMITS} = require("./tidy");

const DELETE = Symbol("delete");
const at = (n) => ({toMillis: () => n});
const pic = (n) => `https://firebasestorage.googleapis.com/v0/b/b.app/o/${encodeURIComponent(`question-bank-images/r${n}/ab/0-1786826589675-q${n}.png`)}?alt=media`;

const mcq = {type: "mcq", text: "Which nutrient repairs tissues?", options: ["Proteins", "Fats"], correctAnswer: 0, passage: null};
const next = (n) => ({type: "mcq", text: "Which one comes next?", options: ["A", "B"], correctAnswer: 0, imageUrl: pic(n), passage: null});
const row = (q, over = {}) => ({
  ownerId: "t", reviewStatus: "needs_admin", masterEligible: false, data: JSON.stringify(q), createdAt: at(5), ...over,
});
const dup = (q, of, over) => row(q, {reviewStatus: "duplicate", duplicateOf: of, similarity: 1, ...over});
const shared = (q, over) => row(q, {reviewStatus: "approved", masterEligible: true, ...over});

function fakeDb(bank, quizzes = {}) {
  const rows = new Map(Object.entries(bank));
  const control = {};
  const get = (o, p) => p.split(".").reduce((v, k) => (v == null ? v : v[k]), o);
  const snap = (id) => ({id, exists: rows.has(id), data: () => rows.get(id)});
  const put = (id, v) => {
    const out = {...rows.get(id), ...v};
    for (const k of Object.keys(out)) if (out[k] === DELETE) delete out[k];
    rows.set(id, out);
  };
  const query = (filters = [], after = null, max = Infinity) => ({
    where: (f, op, v) => query([...filters, [f, op, v]], after, max),
    select: () => query(filters, after, max), orderBy: () => query(filters, after, max),
    startAfter: (id) => query(filters, id, max), limit: (n) => query(filters, after, n),
    get: async () => ({docs: [...rows.keys()].sort().filter((id) => (!after || id > after) && filters.every(([f, op, v]) =>
      (op === "in" ? v.includes(get(rows.get(id), f)) : get(rows.get(id), f) === v))).slice(0, max).map(snap)}),
  });
  const listOf = (entries, doc) => {
    const all = {get: async () => ({docs: entries.map(([id, v]) => ({id, data: () => v}))}), doc};
    for (const f of ["where", "select", "orderBy", "limit"]) all[f] = () => all;
    return all;
  };
  return {
    rows, control, before: null,
    collection: (name) => (name === "quizzes" ? listOf(Object.entries(quizzes).map(([id, {title}]) => [id, {title}]), (id) => ({
      collection: () => listOf(quizzes[id].questions.map((q, i) => [`q${i}`, q])),
    })) : {...query(), doc: (id) => ({id})}),
    doc: () => ({get: async () => ({data: () => control}), set: async ({tidy}) => {
      if (tidy === DELETE) delete control.tidy;
      else control.tidy = {...tidy, count: typeof tidy.count === "object" ? control.tidy.count + tidy.count.add : tidy.count};
    }}),
    async runTransaction(fn) {
      if (this.before) this.before();
      return fn({getAll: async (...a) => a.filter((r) => r.id).map((r) => snap(r.id)), update: (ref, v) => put(ref.id, v)});
    },
  };
}

const ask = (db, data) => tidyQuestionBank({
  db, uid: "admin", data, documentId: "id", serverTimestamp: () => "now", deleteField: () => DELETE, increment: (add) => ({add}),
});
const RUN = "run-00001";
const idsIn = (plan) => plan.groups.map((g) => [g.keep, ...g.copies.map((c) => c.id)]);
const state = (db, id) => [db.rows.get(id).reviewStatus, db.rows.get(id).duplicateOf || null];

const tests = {
  "looking changes nothing, and says how many would go": async () => {
    const db = fakeDb({a: row(mcq), b: dup(mcq, "a"), c: dup(mcq, "a"), p1: row(next(1)), p2: dup(next(2), "p1"), s: shared({...mcq, text: "Other"})});
    const before = JSON.stringify([...db.rows]);
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.waiting, plan.putAway, idsIn(plan)], [5, 2, [["a", "b", "c"]]]);
    assert.equal(JSON.stringify([...db.rows]), before);
  },

  "a question that may have lost its map or passage is never called a copy": async () => {
    const {passage: _none, ...old} = mcq;
    const map = (n) => ({...mcq, passage: {imageUrl: pic(n)}});
    const db = fakeDb({
      a: row(old), b: dup(old, "a"), c: row(mcq), // nobody knows about a and b
      d: row(map(1)), e: row(map(2)), f: row(map(2)), // two different maps, the second one twice
      h: row(old, {source: "homework_studio"}), // homework questions always stand alone
    });
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.waiting, plan.notCompared, idsIn(plan)], [7, 2, [["c", "h"], ["e", "f"]]]);
    assert.equal((await ask(db, {action: "putAway", run: RUN, groups: [["a", "b", "c"], ["d", "e"]]})).putAway, 0);
  },

  "one of each question is always left, and a shared one is never touched": async () => {
    const bank = {s: shared(mcq), a: row(mcq), b: dup(mcq, "s"), x: dup(next(1), "y"), y: dup(next(1), "x"), z: shared(next(2))};
    const db = fakeDb(bank);
    const {putAway, failed} = await ask(db, {action: "putAway", run: RUN, groups: idsIn(await ask(db, {action: "plan"}))});
    assert.deepEqual([putAway, failed], [3, 0]);
    assert.deepEqual([state(db, "a"), state(db, "b")], [["merged", "s"], ["merged", "s"]]);
    assert.deepEqual([db.rows.get("s"), db.rows.get("z")], [bank.s, bank.z]);
    // Two copies that pointed at each other: one stays, waiting as itself.
    assert.deepEqual([state(db, "x"), state(db, "y")], [["needs_admin", null], ["merged", "x"]]);
    assert.equal((await ask(db, {action: "plan"})).putAway, 0);
  },

  "the one kept has a topic, or takes one from a copy": async () => {
    const db = fakeDb({a: row(mcq, {createdAt: at(1)}), b: row(mcq, {topic: "Health", createdAt: at(9)}), s: shared(next(1)), c: row(next(1), {topic: "Logic"})});
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual(idsIn(plan).map((g) => g[0]).sort(), ["b", "s"]);
    await ask(db, {action: "putAway", run: RUN, groups: idsIn(plan)});
    assert.deepEqual([db.rows.get("s").topic, db.rows.get("s").reviewStatus], ["Logic", "approved"]);
  },

  "undo puts every question back exactly as it was": async () => {
    const bank = {s: shared(mcq), a: row(mcq, {topic: "Food"}), b: dup(mcq, "s"), x: dup(next(1), "y"), y: dup(next(1), "x")};
    const db = fakeDb(bank);
    await ask(db, {action: "putAway", run: RUN, groups: [["s", "a", "b"]]});
    await ask(db, {action: "putAway", run: RUN, groups: [["x", "y"]]});
    assert.deepEqual([db.control.tidy.run, db.control.tidy.count], [RUN, 3]);
    assert.deepEqual(await ask(db, {action: "undo", run: RUN}), {back: 5, done: true});
    for (const id of Object.keys(bank)) {
      const {updatedAt, ...now} = db.rows.get(id);
      assert.deepEqual([now, updatedAt], [bank[id], "now"], id);
    }
    assert.equal(db.control.tidy, undefined);
  },

  "undo leaves a question somebody has dealt with since": async () => {
    const db = fakeDb({a: row(mcq), b: row(mcq)});
    await ask(db, {action: "putAway", run: RUN, groups: [["a", "b"]]});
    db.rows.set("b", {...db.rows.get("b"), reviewStatus: "approved"});
    assert.deepEqual(await ask(db, {action: "undo", run: RUN}), {back: 0, done: true});
    assert.deepEqual([db.rows.get("b").reviewStatus, db.rows.get("b").tidy], ["approved", undefined]);
  },

  "a question that changed after the plan is not put away": async () => {
    const db = fakeDb({a: row(mcq), b: row(mcq), c: row(mcq)});
    const groups = idsIn(await ask(db, {action: "plan"}));
    db.rows.set("b", row({...mcq, correctAnswer: 1}));
    db.rows.set("c", row(mcq, {reviewStatus: "approved", masterEligible: true}));
    assert.equal((await ask(db, {action: "putAway", run: RUN, groups})).putAway, 1);
    assert.deepEqual([state(db, "a"), state(db, "b"), state(db, "c")], [["merged", "c"], ["needs_admin", null], ["approved", null]]);
  },

  "ids that do not belong together change nothing": async () => {
    const db = fakeDb({a: row(mcq), b: row(next(1)), c: shared({...mcq, text: "Other"})});
    assert.deepEqual(await ask(db, {action: "putAway", run: RUN, groups: [["a", "b", "c", "gone"]]}), {putAway: 0, failed: 0});
    assert.equal(db.control.tidy, undefined);
    for (const groups of [[["a"]], [["a", "a"]], [["a", "x/y"]], [], "a", Array(LIMITS.groupsPerCall + 1).fill(["a", "b"])]) {
      await assert.rejects(ask(db, {action: "putAway", run: RUN, groups}));
    }
    await assert.rejects(ask(db, {action: "putAway", groups: [["a", "b"]]}));
    await assert.rejects(ask(db, {action: "delete", run: RUN}));
  },

  "one teacher's question is never put away for another's private one": async () => {
    const db = fakeDb({a: row(mcq), b: row(mcq, {ownerId: "other"})});
    assert.equal((await ask(db, {action: "plan"})).putAway, 0);
  },

  "dots typed two ways are one blank, and a different choice is a different question": async () => {
    const blank = (text, options = mcq.options) => row({...mcq, text, options});
    const plan = await ask(fakeDb({a: blank("Plants need … to grow."), b: blank("Plants need ........ to grow."), c: blank("Plants need … to grow.", ["Proteins", "Water"])}), {action: "plan"});
    assert.deepEqual(idsIn(plan), [["a", "b"]]);
  },

  "the same question with two answers waits for a person": async () => {
    const wrong = {...mcq, correctAnswer: 1};
    const bank = {old: shared(wrong), a: row(mcq), b: dup(mcq, "old"), theirs: shared(wrong, {ownerId: "other", createdAt: at(9)})};
    const db = fakeDb(bank);
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual(plan.answers.map((v) => v.map((o) => [o.id, o.shared, o.ids])), [[["old", true, ["old", "theirs"]], ["a", false, ["a", "b"]]]]);
    const ids = plan.answers[0].flatMap((v) => v.ids);
    assert.deepEqual(await ask(db, {action: "choose", run: RUN, ids, right: "b"}), {putAway: 3});
    assert.deepEqual([state(db, "a"), db.rows.get("a").masterEligible], [["approved", null], true]);
    assert.deepEqual([state(db, "old"), db.rows.get("old").masterEligible, state(db, "b")], [["merged", "a"], false, ["merged", "a"]]);
    // Another teacher keeps their own question. It is only no longer shared.
    assert.deepEqual([state(db, "theirs"), db.rows.get("theirs").masterEligible], [["private_saved", null], false]);
    await ask(db, {action: "undo", run: RUN});
    for (const id of Object.keys(bank)) assert.equal(db.rows.get(id).reviewStatus, bank[id].reviewStatus);
  },

  "two questions about different or missing pictures are never offered as one with two answers": async () => {
    const two = (q, one, other) => ({a: row({...q, ...one}), b: row({...q, correctAnswer: 1, ...other})});
    const offered = async (bank) => {
      const plan = await ask(fakeDb(bank), {action: "plan"});
      return [plan.answers.length, plan.putAway, plan.notCompared];
    };
    const map = (n) => ({passage: {text: "Study the map.", imageUrl: `https://x.test/map${n}.png`}});
    const town = {...mcq, text: "Which town is in the north?"};
    assert.deepEqual(await offered(two(town, map(1), map(1))), [1, 0, 0], "one map, two answers: a person chooses");
    assert.deepEqual(await offered(two(town, map(1), map(2))), [0, 0, 0], "two maps");
    assert.deepEqual(await offered(two(town, map(1), {passage: undefined})), [0, 0, 1], "one map may be lost");
    assert.deepEqual(await offered(two(town, {imageUrl: "https://x.test/1.png"}, {imageUrl: "https://x.test/2.png"})), [0, 0, 0], "their own pictures");
    // Nothing is drawn, yet they speak of a picture, or offer only its letters.
    const part = {...mcq, text: "Name the part marked X in the diagram below."};
    assert.deepEqual(await offered(two(part, {}, {})), [0, 0, 2]);
    assert.deepEqual(await offered({a: row(part), b: row(part)}), [0, 0, 2], "nor are they copies");
    assert.deepEqual(await offered(two({...mcq, text: "Which one comes next?", options: ["A", "B", "C", "D"]}, {}, {})), [0, 0, 2]);
    assert.deepEqual(await offered(two({...part, imageUrl: "https://x.test/1.png"}, {}, {})), [1, 0, 0], "with the picture they are compared");
  },

  "choosing the answer already shared changes nothing about it": async () => {
    const bank = {s: shared(mcq), w: row({...mcq, correctAnswer: 1})};
    const db = fakeDb(bank);
    assert.deepEqual(await ask(db, {action: "choose", run: RUN, ids: ["s", "w"], right: "s"}), {putAway: 1});
    assert.deepEqual([db.rows.get("s"), state(db, "w")], [bank.s, ["merged", "s"]]);
    assert.deepEqual(await ask(db, {action: "choose", run: RUN, ids: ["s", "w"], right: "w"}), {putAway: 0});
  },

  "questions with their choices typed twice are found, the shared ones first, and nothing is written": async () => {
    const twice = {...mcq, text: "Which nutrient repairs tissues? A. Proteins B. Fats"};
    const doc = (t) => ({type: "doc", content: [{type: "paragraph", content: [{type: "text", text: t}]}]});
    const db = fakeDb(
        {a: row(twice), b: row(twice), c: shared(twice), d: row({...twice, correctAnswer: 1}), e: row(mcq), f: {...row(twice), reviewStatus: "merged"}, g: {...row(mcq), data: "not json"}},
        {one: {title: "Food", questions: [{...mcq, order: 2}, {...twice, order: 1}, {...twice, order: 3, text: "", textJSON: doc(JSON.stringify(doc(twice.text)))}]}, two: {title: "Fine", questions: [mcq]}},
    );
    const before = JSON.stringify([...db.rows]);
    const out = await ask(db, {action: "typedTwice"});
    assert.deepEqual(out.found.map((x) => [x.id, x.ids, x.shared]), [["c", ["c", "a", "b"], true], ["d", ["d"], false]]);
    assert.deepEqual([out.found[0].before, out.found[0].after], [twice.text, mcq.text]);
    assert.deepEqual(out.quizzes, [{id: "one", title: "Food", numbers: [1, 3]}]);
    assert.equal(JSON.stringify([...db.rows]), before);
  },

  "Special Papers are left out, and nothing is written to them": async () => {
    const special = {subject: "special-paper-1"};
    const twice = {...mcq, text: "Which nutrient repairs tissues? A. Proteins B. Fats"};
    const db = fakeDb({a: row(mcq, special), b: row(mcq, special), c: shared(twice, special), d: row(next(1))});
    const before = JSON.stringify([...db.rows]);
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.waiting, plan.putAway], [1, 0]);
    assert.deepEqual((await ask(db, {action: "typedTwice"})).found, []);
    assert.equal(JSON.stringify([...db.rows]), before);
  },

  "the import page is told what the bank holds, and no more": async () => {
    const db = fakeDb({a: shared(mcq, {fingerprint: "f1", embedding: [1, 2]}), b: row(mcq, {fingerprint: "f2"}), old: row(mcq)});
    assert.deepEqual(await ask(db, {action: "known"}), {rows: [
      {id: "a", fingerprint: "f1", ownerId: "t", masterEligible: true, reviewStatus: "approved"},
      {id: "b", fingerprint: "f2", ownerId: "t", masterEligible: false, reviewStatus: "needs_admin"},
    ]});
  },

  "a group that could not be saved is counted, and the rest goes on": async () => {
    const db = fakeDb({a: row(mcq), b: row(mcq), c: row(next(1)), d: row(next(1))});
    let calls = 0;
    db.before = () => { calls += 1; if (calls === 1) throw new Error("busy"); };
    assert.deepEqual(await ask(db, {action: "putAway", run: RUN, groups: [["a", "b"], ["c", "d"]]}), {putAway: 1, failed: 1});
  },
};

(async () => {
  const quiet = console.warn;
  console.warn = () => {};
  for (const [name, fn] of Object.entries(tests)) {
    await fn();
    console.log(`  ✓ ${name}`);
  }
  console.warn = quiet;
  console.log(`\n✓ ${Object.keys(tests).length} question bank tidy tests passed.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
