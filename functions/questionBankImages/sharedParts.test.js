/**
 * Finding the map or passage a bank question shared with its neighbours.
 * Run: node functions/questionBankImages/sharedParts.test.js
 */

const assert = require("node:assert");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const core = require("./sharedPartsCore");
const {openBankPictures} = require("./openPictures");

const DELETE = Symbol("delete");
const at = (n) => ({toMillis: () => n});
const doc = (text) => JSON.stringify({type: "doc", content: [{type: "paragraph", content: text ? [{type: "text", text}] : []}]});
const pic = (n) => `https://firebasestorage.googleapis.com/v0/b/b.app/o/${encodeURIComponent(`quiz-images/t/1786826589675-${n}.png`)}?alt=media&token=k`;
const q = (text, over = {}) => ({type: "mcq", text: doc(text), options: ["Kitwe", "Ndola"], correctAnswer: 0, ...over});
const stored = (text, over = {}) => ({text: `<p>${text}</p>`, textJSON: JSON.parse(doc(text)), options: ["Kitwe", "Ndola"], correctAnswer: 1, ...over});
/** As the studio saves it: the words, already a document's JSON, wrapped once more. */
const saved = (text, over = {}) => stored(text, {text: doc(text), textJSON: JSON.parse(doc(doc(text))), ...over});
const row = (question, over = {}) => ({
  ownerId: "t", source: "quiz_studio", reviewStatus: "needs_admin", createdAt: at(5), hasDiagram: false, data: JSON.stringify(question), ...over,
});
const MAP = {id: "p1", title: "Map of a town", passageText: doc("Use the map."), imageUrl: pic("map"), imageAlt: "A map", passageKind: "map"};

function fakeDb(store) {
  const docs = new Map(Object.entries(store));
  const get = (o, p) => p.split(".").reduce((v, k) => (v == null ? v : v[k]), o);
  const snap = (p) => ({id: p.split("/").pop(), exists: docs.has(p), data: () => docs.get(p)});
  const query = (prefix, keep = () => true, after = null, max = Infinity) => ({
    where: (f, _op, v) => query(prefix, (d) => get(d, f) === v, after, max),
    select: () => query(prefix, keep, after, max), orderBy: () => query(prefix, keep, after, max),
    startAfter: (id) => query(prefix, keep, id, max), limit: (n) => query(prefix, keep, after, n),
    doc: (id) => ({path: `${prefix}/${id}`, collection: (c) => query(`${prefix}/${id}/${c}`)}),
    get: async () => ({docs: [...docs.keys()].filter((p) => p.startsWith(`${prefix}/`) && !p.slice(prefix.length + 1).includes("/")).sort()
      .filter((p) => keep(docs.get(p)) && (!after || p.split("/").pop() > after)).slice(0, max).map(snap)}),
  });
  const control = {};
  const db = {
    docs, control, before: null, collection: (c) => query(c),
    doc: () => ({get: async () => ({data: () => control}), set: async (v) => {
      for (const [k, x] of Object.entries(v)) {
        if (x === DELETE) delete control[k];
        else control[k] = x;
      }
    }}),
    runTransaction: async (fn) => {
      if (db.before) db.before();
      return fn({get: async (ref) => snap(ref.path), update: (ref, v) => {
        const out = {...docs.get(ref.path), ...v};
        for (const k of Object.keys(out)) if (out[k] === DELETE) delete out[k];
        docs.set(ref.path, out);
      }});
    },
  };
  return db;
}

const ask = (db, action, run = "run-00001") => openBankPictures({
  db, bucket: {name: "b.app"}, data: {action, run}, documentId: "id", uid: "admin",
  serverTimestamp: () => "now", deleteField: () => DELETE, increment: (n) => n,
});
const question = (db, id) => JSON.parse(db.docs.get(`questionBank/${id}`).data);
const paper = (id, passages, questions, over = {}) => ({
  [`quizzes/${id}`]: {createdBy: "t", passages, ...over},
  ...Object.fromEntries(questions.map((x, i) => [`quizzes/${id}/questions/q${i}`, x])),
});

const bank = () => ({
  "questionBank/a": row(q("Which town is north of the river?")),
  "questionBank/b": row(q("What is the capital of Zambia?")),
  "questionBank/c": row(q("A question whose quiz was deleted")),
  "questionBank/d": row(q("Known already", {passage: null})),
  "questionBank/e": row(q("Put away already"), {reviewStatus: "merged"}),
  "questionBank/f": row(q("Homework"), {source: "homework_studio"}),
  ...paper("one", [MAP], [stored("Which town is north of the river?", {passageId: "p1"}), stored("What is the capital of Zambia?")]),
});

const tests = {
  "the page and the server keep the same things of a passage": async () => {
    const page = await import(pathToFileURL(path.join(__dirname, "../../src/utils/bankSharedPart.js")));
    const cases = [
      MAP, null, "x", {}, {title: "Only a title"}, {passageText: doc("")}, {passageText: "<p><br></p>", instructions: "&nbsp;"},
      {passageText: '<p><img src="x"></p>'}, {instructions: "<p>Choose the opposite.</p>"}, {imageUrl: "blob:x", passageText: "Words"},
      {imageDiagram: {libraryKey: "circle"}, imageAlt: "lost"}, {imageDiagram: {}}, {passageText: "{not json"},
    ];
    for (const c of cases) assert.deepEqual(core.sharedPartOf(c), page.sharedPartOf(c), JSON.stringify(c));
    assert.deepEqual(core.sharedPartOf(MAP), {text: MAP.passageText, imageUrl: MAP.imageUrl, title: "Map of a town", imageAlt: "A map", kind: "map"});
    assert.deepEqual([core.sharedPartOf({title: "Only a title"}), core.sharedPartOf({imageUrl: "blob:x"})], [null, undefined]);
    const [inGroup, alone, unknown] = page.withSharedParts([{passageId: "p1"}, {passageId: null, passage: "old"}, {passageId: "gone"}], [MAP]);
    assert.deepEqual([inGroup.passage, alone.passage, "passage" in unknown], [core.sharedPartOf(MAP), null, false]);
  },

  "looking counts and writes nothing": async () => {
    const db = fakeDb(bank());
    const before = JSON.stringify([...db.docs]);
    assert.deepEqual(await ask(db, "lookShared"), {pictures: 1, words: 0, alone: 1, unsure: 0, lost: 1, read: {papers: 1, questions: 2}});
    assert.equal(JSON.stringify([...db.docs]), before);
  },

  "bringing back adds the map to its question and nothing else, and undo takes it away": async () => {
    const db = fakeDb(bank());
    assert.deepEqual(await ask(db, "bringShared"), {pictures: 1, words: 0, alone: 1, unsure: 0, lost: 0, failed: 0});
    assert.deepEqual(question(db, "a"), q("Which town is north of the river?", {passage: core.sharedPartOf(MAP)}));
    assert.deepEqual(question(db, "b"), q("What is the capital of Zambia?", {passage: null}));
    assert.equal(db.docs.get("questionBank/a").hasDiagram, true);
    assert.equal(db.docs.get("questionBank/a").reviewStatus, "needs_admin");
    for (const id of ["c", "d", "e", "f"]) assert.deepEqual(db.docs.get(`questionBank/${id}`), bank()[`questionBank/${id}`] && {...bank()[`questionBank/${id}`], createdAt: db.docs.get(`questionBank/${id}`).createdAt});
    assert.equal(db.control.shared.count, 1);
    assert.deepEqual(await ask(db, "lookShared"), {pictures: 0, words: 0, alone: 0, unsure: 0, lost: 1, read: {papers: 1, questions: 2}});

    assert.deepEqual(await ask(db, "undoShared"), {back: 2, done: true});
    const {updatedAt, createdAt: _c, ...now} = db.docs.get("questionBank/a");
    const {createdAt: _d, ...was} = bank()["questionBank/a"];
    assert.deepEqual([now, updatedAt, db.control.shared], [was, "now", undefined]);
  },

  "a question changed meanwhile is left for the next look": async () => {
    const db = fakeDb(bank());
    db.before = () => {
      db.before = null;
      db.docs.set("questionBank/a", row(q("New words")));
    };
    assert.deepEqual([(await ask(db, "bringShared")).failed, question(db, "a")], [1, q("New words")]);
  },

  "the same words in two papers: the paper that holds the rest of what was saved decides": async () => {
    const OTHER = {...MAP, imageUrl: pic("other")};
    const same = "Which one is correct?";
    const store = {
      "questionBank/a": row(q(same)), "questionBank/a2": row(q("Only in one")),
      "questionBank/b": row(q(same), {createdAt: at(9)}), "questionBank/b2": row(q("Only in two"), {createdAt: at(9)}),
      "questionBank/c": row(q(same), {createdAt: at(11)}),
      ...paper("one", [MAP], [stored(same, {passageId: "p1"}), stored("Only in one")]),
      ...paper("two", [OTHER], [stored(same, {passageId: "p1"}), stored("Only in two")]),
    };
    const db = fakeDb(store);
    assert.deepEqual(await ask(db, "bringShared"), {pictures: 2, words: 0, alone: 2, unsure: 0, lost: 0, failed: 0});
    assert.deepEqual([question(db, "a").passage.imageUrl, question(db, "b").passage.imageUrl, "passage" in question(db, "c")], [MAP.imageUrl, OTHER.imageUrl, false]);
    assert.equal((await ask(db, "lookShared")).unsure, 1);
  },

  "its own picture tells it apart from the same words elsewhere": async () => {
    const same = "Which one comes next?";
    const db = fakeDb({
      "questionBank/a": row(q(same, {imageUrl: pic("own")})),
      ...paper("one", [MAP], [stored(same, {imageUrl: pic("own")}), stored(same, {imageUrl: pic("x"), passageId: "p1"})]),
    });
    assert.equal((await ask(db, "lookShared")).alone, 1);
  },

  "another teacher's private paper is never read into a question": async () => {
    const words = "Which town is north of the river?";
    const theirs = (over) => fakeDb({"questionBank/a": row(q(words)), ...paper("x", [MAP], [stored(words, {passageId: "p1"})], {createdBy: "other", ...over})});
    assert.equal((await ask(theirs({}), "lookShared")).lost, 1);
    assert.equal((await ask(theirs({isPublished: true}), "lookShared")).pictures, 1);
  },

  "a paper saved in the studio is found, though its words are wrapped twice": async () => {
    const words = "Which town is “north” of the river …?";
    const db = fakeDb({
      "questionBank/a": row(q(words)), "questionBank/b": row(q("What is 5 − 3?")), "questionBank/c": row(q("What is 53?")),
      ...paper("one", [MAP], [
        saved(words, {passageId: "p1"}),
        // Another build wrapped it again, and an older one left the JSON in the words themselves.
        stored("What is 5 - 3?", {textJSON: JSON.parse(doc(doc(doc("What is 5 - 3?"))))}),
        stored("", {textJSON: null, text: `<p>${doc("What is 53?").replace(/"/g, "&quot;")}</p>`, passageId: "p1"}),
      ]),
    });
    const {read, ...counted} = await ask(db, "lookShared");
    assert.deepEqual([counted, read], [{pictures: 2, words: 0, alone: 1, unsure: 0, lost: 0}, {papers: 1, questions: 3}]);
    await ask(db, "bringShared");
    assert.deepEqual(["a", "b", "c"].map((id) => Boolean(question(db, id).passage)), [true, false, true]);
  },

  "the words find it however they are stored, and other words or numbers do not": async () => {
    const key = (text, options = ["Kitwe", "Ndola"]) => core.askKey({text, options});
    const same = key("Name the town.");
    for (const text of ["<p>Name the&nbsp;town .</p>", "name  the town", doc("Name the town."), doc(doc("Name the town.")), JSON.parse(doc("Name the town."))]) {
      assert.equal(key(text), same, JSON.stringify(text));
    }
    assert.equal(key("Name the town.", ["Ndola", doc("Kitwe"), ""]), same, "the choices in any order");
    const fraction = (num, den) => ({type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Add "}, {type: "fraction", attrs: {den, num, id: null}}]}]});
    const all = ["Name the city.", "1.5 + 2", "15 + 2", "15 - 2", "15 × 2", "152", fraction(1, 2), fraction(1, 3), fraction(2, 1), fraction(1, 12), fraction(11, 2)].map((t) => key(t));
    assert.equal(new Set([...all, same, key("Name the town.", ["Kitwe", "Lusaka"])]).size, all.length + 2);
    for (const nothing of ["", "<p> </p>", "…", doc(""), '{"type":"doc", cut off']) assert.equal(key(nothing), null, nothing);
    assert.equal(core.askKey({textJSON: JSON.parse(doc("")), text: "Name the town.", options: ["Kitwe", "Ndola"]}), same, "an empty document does not hide the words");
  },

  "one map saved in two papers is one map": async () => {
    const words = "Which town is north of the river?";
    const again = {...MAP, id: "p9", title: "Section B", passageText: `<p>Use the map.</p>`, imageDiagram: null};
    const two = (other) => fakeDb({"questionBank/a": row(q(words)), ...paper("one", [MAP], [saved(words, {passageId: "p1"})]), ...paper("two", [other], [saved(words, {passageId: "p9"})])});
    assert.equal((await ask(two(again), "lookShared")).pictures, 1);
    assert.equal((await ask(two({...again, imageUrl: pic("other")}), "lookShared")).unsure, 1);
  },

  "a press with no name is refused": async () => {
    await assert.rejects(ask(fakeDb({}), "bringShared", ""), RangeError);
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed += 1;
      console.log(`  ✗ ${name}\n    ${err.stack}`);
    }
  }
  if (failed) process.exit(1);
  console.log(`\nshared parts: ${Object.keys(tests).length} passed`);
})();
