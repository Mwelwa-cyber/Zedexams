/**
 * Checking and changing the marked answers of bank questions, run against a
 * small in-memory bank with a made-up reader in Claude's place.
 * Run: node functions/questionBankAnswers/answers.test.js
 */

const assert = require("node:assert");
const {questionBankAnswers, LIMITS} = require("./answers");
const core = require("./answerCore");

const DELETE = Symbol("delete");
const RUN = "run-00001";
const pic = (n) => `https://firebasestorage.googleapis.com/v0/b/b.app/o/${encodeURIComponent(`question-bank-images/r${n}/ab/0-1786826589675-q${n}.png`)}?alt=media&token=t`;

const mcq = {type: "mcq", text: "Which nutrient repairs tissues?", options: ["Fats", "Vitamins", "Proteins"], correctAnswer: 0, explanation: "Fats repair tissues.", passage: null};
const RIGHT = 2;
const row = (q, over = {}) => ({
  ownerId: "t", reviewStatus: "needs_admin", masterEligible: false, data: JSON.stringify(q), fingerprint: q.text, version: 1,
  grade: "7", subject: "Integrated Science", source: "quiz_studio", ...over,
});
const shared = (q, over) => row(q, {reviewStatus: "approved", masterEligible: true, ...over});
const doc = (...content) => JSON.stringify({type: "doc", content: [{type: "paragraph", content}]});

function fakeDb(bank) {
  const rows = new Map(Object.entries(bank));
  const get = (o, p) => p.split(".").reduce((v, k) => (v == null ? v : v[k]), o);
  const snap = (id) => ({id, exists: rows.has(id), data: () => rows.get(id)});
  const update = (ref, v) => {
    const out = {...rows.get(ref.id), ...v};
    for (const k of Object.keys(out)) if (out[k] === DELETE) delete out[k];
    // Firestore refuses these two.
    assert.ok(!JSON.stringify(out, (_k, x) => (x === undefined ? "UNDEFINED" : x)).includes("UNDEFINED"));
    rows.set(ref.id, out);
  };
  const query = (filters = [], after = null, max = Infinity, by = null) => ({
    where: (f, op, v) => query([...filters, [f, op, v]], after, max, by), select: () => query(filters, after, max, by),
    orderBy: (f) => query(filters, after, max, f === "id" ? null : f), startAfter: (id) => query(filters, id, max, by),
    limit: (n) => query(filters, after, n, by),
    get: async () => ({docs: [...rows.keys()].sort().filter((id) => (!after || id > after) && (!by || rows.get(id)[by] != null) &&
      filters.every(([f, op, v]) => (op === "in" ? v.includes(get(rows.get(id), f)) : get(rows.get(id), f) === v))).slice(0, max).map(snap)}),
  });
  return {
    rows, getAll: async (...a) => a.filter((r) => r.id).map((r) => snap(r.id)),
    collection: () => ({...query(), doc: (id) => ({id, get: async () => snap(id)})}),
    runTransaction: (fn) => fn({getAll: async (...a) => a.filter((r) => r.id).map((r) => snap(r.id)), update}),
  };
}

/** A reader that answers with `replies` in turn, or with what `replies(prompt, n)` says. */
function reader(replies) {
  const asked = [];
  const askClaude = async (prompt) => {
    asked.push(prompt);
    const reply = typeof replies === "function" ? replies(prompt, asked.length) : replies[asked.length - 1];
    if (reply instanceof Error) throw reply;
    return typeof reply === "string" ? reply : JSON.stringify(reply);
  };
  return {asked, askClaude};
}
const says = (rightChoices, over = {}) => ({working: "Proteins build and repair.", needsMore: false, rightChoices: [].concat(rightChoices), confidence: 95, explanation: "Proteins build and repair the body.", ...over});

const ask = (db, data, over = {}) => questionBankAnswers({
  db, uid: "admin", data, askClaude: async () => {
    throw new Error("nobody asked for Claude");
  },
  canOpen: async () => true, getBudget: async () => ({enabled: true, budgetUsd: 25, monthCostUsd: 13}), documentId: "id",
  serverTimestamp: () => "now", deleteField: () => DELETE, now: () => 1000, ...over,
});
const q = (db, id) => JSON.parse(db.rows.get(id).data);
const quiet = async (fn) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.warn = warn;
  }
};

const tests = {
  "looking counts what is not checked, once for all copies, and writes nothing": async () => {
    const db = fakeDb({a: shared(mcq), b: row({...mcq, correctAnswer: RIGHT}), c: row({...mcq, text: "Another?"}), special: shared({...mcq, text: "Which comes next?"}, {subject: "Special Paper 1"}), gone: row(mcq, {reviewStatus: "merged"})});
    const before = JSON.stringify([...db.rows]);
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual(plan.questions.map((x) => [x.ids, x.used]), [[["a", "b"], true], [["c"], false]]);
    assert.ok(plan.questions.every((x) => x.mostUsd > 0.01 && x.mostUsd < 0.03));
    assert.deepEqual([plan.found, plan.checked, plan.budget], [[], 0, {leftUsd: 12}]);
    assert.equal(JSON.stringify([...db.rows]), before);
  },

  "a question whose picture or passage is not there is left out and counted, and nobody is asked": async () => {
    const {passage: _none, ...old} = mcq;
    const db = fakeDb({
      a: row({...mcq, text: "Study the diagram below. Which part is the stem?"}), // speaks of a picture it does not hold
      b: row({...mcq, imageUrl: "https://example.com/a.png"}), // cannot be sent
      c: row({...mcq, imageDiagram: {libraryKey: "clock", params: {}}}), // drawn by the site
      d: row(old), // may have lost its map
      e: row({type: "short_answer", text: "Name a nutrient.", options: [], correctAnswer: "Protein", passage: null}),
      f: row({...mcq, options: ["", ""]}), g: {...row(mcq), data: "not json"},
      h: row({...mcq, text: "Which one is it?", options: ["A", "B", "C"]}),
    });
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.questions, plan.leftOut], [[], {picture: 4, unknown: 1, written: 1, broken: 2, missing: 0}]);
    const {askClaude, asked} = reader([]);
    assert.equal((await ask(db, {action: "check", groups: ["a", "b", "c", "d", "e", "f", "h"].map((id) => [id])}, {askClaude})).done, 0);
    assert.equal(asked.length, 0);
  },

  "Claude is never told the marked answer, or shown the marking guide": async () => {
    const {askClaude, asked} = reader([says(1), says(RIGHT)]);
    const db = fakeDb({a: shared({...mcq, answer: "Fats"})});
    await ask(db, {action: "check", groups: [["a"]]}, {askClaude});
    assert.equal(asked.length, 2);
    for (const prompt of asked) {
      const sent = JSON.stringify(prompt);
      assert.ok(!/correctAnswer|Fats repair|marked|explanation\\":/.test(sent), sent);
      assert.match(sent, /0: Fats/);
    }
    assert.deepEqual(asked.map((p) => p.model), ["claude-haiku-4-5-20251001", undefined]);
  },

  "the marked answer chosen by the first reader is settled there, and is not shown": async () => {
    const {askClaude, asked} = reader([says(RIGHT)]);
    const db = fakeDb({a: shared({...mcq, correctAnswer: RIGHT})});
    const out = await ask(db, {action: "check", groups: [["a"]]}, {askClaude});
    assert.deepEqual([out.done, out.findings, asked.length], [1, 0, 1]);
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.questions, plan.found, plan.checked], [[], [], 1]);
  },

  "another answer is shown with its working, and the marked one does not change": async () => {
    const {askClaude} = reader([says(RIGHT), says(RIGHT)]);
    const db = fakeDb({a: shared(mcq, {updatedAt: "before"}), b: row(mcq)});
    const out = await ask(db, {action: "check", groups: [["a", "b"]]}, {askClaude});
    assert.deepEqual([out.done, out.findings], [1, 1]);
    assert.deepEqual([q(db, "a"), db.rows.get("a").updatedAt, db.rows.get("a").version], [mcq, "before", 1]);
    const [found] = (await ask(db, {action: "plan"})).found;
    assert.deepEqual([found.id, found.used, found.copies, found.state, found.choice, found.yours], ["a", true, 2, "differs", RIGHT, false]);
    assert.match(found.working, /repair/);
  },

  "no right choice, two right choices or an unsure answer is shown apart, never as another answer": async () => {
    for (const [reply, right] of [[says([]), 0], [says([0, 1]), 2], [says(1, {confidence: 40}), 1]]) {
      const {askClaude} = reader([reply, reply]);
      const db = fakeDb({a: shared(mcq)});
      await ask(db, {action: "check", groups: [["a"]]}, {askClaude});
      const [found] = (await ask(db, {action: "plan"})).found;
      assert.deepEqual([found.state, found.choice, found.right], ["none", null, right]);
    }
  },

  "a question Claude says is missing something is counted, not shown": async () => {
    const reply = says(1, {needsMore: true});
    const db = fakeDb({a: shared(mcq)});
    await ask(db, {action: "check", groups: [["a"]]}, reader([reply, reply]));
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.found, plan.leftOut.missing, plan.questions], [[], 1, []]);
  },

  "a picture that does not open costs nothing, and one that opens is sent with its question": async () => {
    const map = {...mcq, text: "Which town is north of the river on the map?", passage: {instructions: "Use the map.", imageUrl: pic(1)}, optionMedia: [{imageUrl: pic(2)}, null, null]};
    const db = fakeDb({a: row(map)});
    const shut = reader([]);
    assert.equal((await ask(db, {action: "check", groups: [["a"]]}, {...shut, canOpen: async (url) => url !== pic(2)})).noPicture, 1);
    assert.deepEqual([shut.asked.length, db.rows.get("a").answerCheck], [0, undefined]);
    const open = reader([says(0)]);
    await ask(db, {action: "check", groups: [["a"]]}, open);
    const {content} = open.asked[0].messages[0];
    assert.deepEqual(content.filter((b) => b.type === "image").map((b) => b.source.url), [pic(1), pic(2)]);
    assert.match(content[content.length - 1].text, /Use the map\./);
  },

  "maths, underlining and tables reach Claude as they are": () => {
    const stem = doc({type: "text", text: "Work out "}, {type: "mathFraction", attrs: {num: "3", den: "4"}}, {type: "text", text: " of the "}, {type: "text", text: "whole", marks: [{type: "underline"}]});
    assert.equal(core.readable(stem), "Work out 3/4 of the <u>whole</u>");
    assert.equal(core.readable("<p style=\"x\">The <u class=\"y\">big</u> dog &amp; <span data-latex=\"\\frac{1}{2}\">?</span></p>"), "The <u>big</u> dog & \\frac{1}{2} ?");
    assert.equal(core.readable(doc({type: "newThing", attrs: {x: 1}})), "{\"type\":\"newThing\",\"attrs\":{\"x\":1}}");
    assert.equal(core.readable("5 < 7 and 9 > 2"), "5 < 7 and 9 > 2");
  },

  "a question already checked is not paid for again, and an edited one is": async () => {
    const db = fakeDb({a: shared({...mcq, correctAnswer: RIGHT})});
    await ask(db, {action: "check", groups: [["a"]]}, reader([says(RIGHT)]));
    const again = reader([]);
    await ask(db, {action: "check", groups: [["a"]]}, again);
    assert.equal(again.asked.length, 0);
    db.rows.set("a", {...db.rows.get("a"), data: JSON.stringify({...mcq, text: "Which nutrient gives energy?"}), version: 2});
    assert.equal((await ask(db, {action: "plan"})).questions.length, 1);
  },

  "one that fails does not stop the rest, and a used up budget says so": async () => {
    const db = fakeDb({a: row(mcq), b: row({...mcq, text: "Another?"})});
    await quiet(async () => {
      const one = await ask(db, {action: "check", groups: [["a"], ["b"]]}, reader((prompt) => (/Another/.test(JSON.stringify(prompt)) ? says(0) : new Error("busy"))));
      assert.deepEqual([one.done, one.failed, one.stopped], [1, 1, null]);
      const spent = Object.assign(new Error("used up"), {code: "resource-exhausted"});
      const none = await ask(db, {action: "check", groups: [["a"]]}, reader(() => spent));
      assert.deepEqual([none.failed, none.stopped], [1, "budget"]);
      assert.equal((await ask(db, {action: "check", groups: [["a"]]}, reader(() => "not json"))).stopped, "ai_down");
    });
  },

  "a change reaches every copy, whatever order its choices are in, and no other question": async () => {
    const turned = {...mcq, options: ["Proteins", "Fats", "Vitamins"], correctAnswer: 2};
    const {passage: _none, ...old} = mcq;
    const db = fakeDb({
      a: shared(mcq), b: row(turned), c: row(mcq, {reviewStatus: "merged"}),
      d: row(mcq, {ownerId: "other", reviewStatus: "private_saved"}), // another teacher's own
      e: row({...mcq, passage: {imageUrl: pic(1)}}), // the same words about a picture
      f: row(old), // may have lost a picture
    });
    const {rows} = await ask(db, {action: "change", run: RUN, id: "a", version: 1, choice: RIGHT, guide: "Proteins repair tissues."});
    assert.deepEqual(rows.map((r) => [r.id, r.version]), [["a", 2], ["b", 2], ["c", 2]]);
    assert.deepEqual([q(db, "a").correctAnswer, q(db, "b").correctAnswer, q(db, "c").correctAnswer], [RIGHT, 0, RIGHT]);
    assert.equal(q(db, "b").explanation, "Proteins repair tissues.");
    for (const id of ["d", "e", "f"]) assert.equal(db.rows.get(id).version, 1, id);
    assert.deepEqual([db.rows.get("a").masterEligible, db.rows.get("b").reviewStatus], [true, "needs_admin"], "where it stands does not change");
  },

  "a change can be undone, and says who made it": async () => {
    const start = {a: shared({...mcq, answerKnown: false, correctAnswer: 0}), b: row(mcq)};
    const db = fakeDb(start);
    await ask(db, {action: "change", run: RUN, id: "a", version: 1, choice: RIGHT, byClaude: true});
    assert.equal(q(db, "a").answerKnown, undefined);
    assert.equal(q(db, "a").explanation, mcq.explanation, "a marking guide changes only when asked");
    const {changes} = await ask(db, {action: "changed"});
    assert.deepEqual(changes, [{run: RUN, id: "a", at: 1000, mine: true, byClaude: true, batch: null, copies: 2, from: 0, to: RIGHT, noneBefore: true}]);
    const {rows, changedSince} = await ask(db, {action: "undo", run: RUN});
    assert.deepEqual([rows.length, changedSince], [2, 0]);
    for (const id of ["a", "b"]) {
      assert.deepEqual(q(db, id), JSON.parse(start[id].data));
      for (const field of ["answerLog", "answerRun", "answerChangedAt", "answerCheck"]) assert.equal(db.rows.get(id)[field], undefined, field);
    }
  },

  "undo leaves an answer that was changed again since, and then the first change can be undone": async () => {
    const db = fakeDb({a: shared(mcq)});
    await ask(db, {action: "change", run: RUN, id: "a", version: 1, choice: 1});
    await ask(db, {action: "change", run: "run-00002", id: "a", version: 2, choice: RIGHT});
    assert.deepEqual((await ask(db, {action: "undo", run: RUN})).rows, []);
    assert.equal(q(db, "a").correctAnswer, RIGHT);
    await ask(db, {action: "undo", run: "run-00002"});
    await ask(db, {action: "undo", run: RUN});
    assert.deepEqual(q(db, "a"), mcq);
  },

  "keeping the marked answer settles it, for a copy that marks another one too": async () => {
    const db = fakeDb({a: shared(mcq), b: row({...mcq, correctAnswer: RIGHT})});
    await ask(db, {action: "check", groups: [["a", "b"]]}, reader([says(1), says(1)]));
    assert.equal((await ask(db, {action: "plan"})).found.length, 1);
    await ask(db, {action: "change", run: RUN, id: "a", version: 1, choice: 0});
    assert.deepEqual([q(db, "a").correctAnswer, q(db, "b").correctAnswer], [0, 0]);
    assert.deepEqual((await ask(db, {action: "plan"})).found, []);
    // A copy that comes in later with another answer is shown beside what was chosen.
    db.rows.set("z", row({...mcq, correctAnswer: 1}));
    const [late] = (await ask(db, {action: "plan"})).found;
    assert.deepEqual([late.id, late.choice, late.yours], ["z", 0, true]);
    await ask(db, {action: "undo", run: RUN});
    assert.ok((await ask(db, {action: "plan"})).found.some((f) => !f.yours), "undone, Claude's answer is shown again");
  },

  "a written answer and a number can be changed, and other kinds cannot": async () => {
    const written = {type: "short_answer", text: "Name one.", options: [], correctAnswer: "Fat", passage: null};
    const db = fakeDb({a: row(written), b: row({...written, type: "numeric", correctAnswer: 4}), c: row({type: "matching", text: "Match."})});
    await ask(db, {action: "change", run: RUN, id: "a", version: 1, written: " Protein "});
    await ask(db, {action: "change", run: RUN, id: "b", version: 1, written: "5"});
    assert.deepEqual([q(db, "a").correctAnswer, q(db, "b").correctAnswer], ["Protein", 5]);
    for (const data of [{id: "b", version: 2, written: "five"}, {id: "c", version: 1, written: "x"}, {id: "a", version: 2, written: " "}, {id: "a", version: 1, written: "x"}, {id: "no", version: 1, choice: 0}]) {
      await assert.rejects(ask(db, {action: "change", run: RUN, ...data}), /question|answer/i);
    }
  },

  "a run that may correct changes an answer only when both readers surely chose the same other one": async () => {
    const html = {...mcq, explanation: "<p>Fats repair tissues.</p>"};
    const start = {a: shared(html), b: row({...html, options: ["Proteins", "Fats", "Vitamins"], correctAnswer: 1}), m: row(html, {reviewStatus: "merged"}), d: row(html, {ownerId: "other", reviewStatus: "private_saved"})};
    const db = fakeDb(start);
    const claude = reader([says(RIGHT), says(RIGHT, {explanation: "Proteins, not fats & sugars."})]);
    const out = await ask(db, {action: "check", groups: [["a", "b"]], correct: "batch-0001"}, claude);
    assert.deepEqual([out.done, out.corrected, out.findings, out.rows.map((r) => [r.id, r.fixed, r.settled])], [1, 1, 0, [["a", true, false], ["b", true, false], ["m", true, false]]]);
    assert.equal(claude.asked.length, 2, "twice, and neither was told what is marked");
    assert.deepEqual(claude.asked[0].messages, claude.asked[1].messages);
    assert.deepEqual(["a", "b", "m", "d"].map((id) => q(db, id).correctAnswer), [RIGHT, 0, RIGHT, 0], "another teacher's own row stays");
    assert.equal(q(db, "a").explanation, "<p>Proteins, not fats &amp; sugars.</p>", "the guide no longer explains the old answer");
    const plan = await ask(db, {action: "plan"});
    assert.deepEqual([plan.questions, plan.found, plan.checked], [[], [], 1]);
    // Each can be put back by itself, and is then a person's to decide.
    const [change] = (await ask(db, {action: "changed"})).changes;
    assert.deepEqual([change.batch, change.byClaude, change.copies, change.from, change.to], ["batch-0001", true, 3, 0, RIGHT]);
    await ask(db, {action: "undo", run: change.run});
    for (const id of ["a", "b", "m"]) assert.deepEqual(q(db, id), JSON.parse(start[id].data));
    const back = await ask(db, {action: "plan"});
    assert.deepEqual([back.questions.length, back.found.map((f) => [f.id, f.state, f.choice])], [0, [["a", "differs", RIGHT]]]);
  },

  "what Claude is not sure of, or a person decided, is not changed by a run": async () => {
    const cases = {
      "the two disagree": [[says(1), says(RIGHT)]],
      "the first is not sure": [[says(RIGHT, {confidence: 80}), says(RIGHT)]],
      "the second is not sure": [[says(RIGHT), says(RIGHT, {confidence: 80})]],
      "more than one is right": [[says([1, 2]), says([1, 2])]],
      "none is right": [[says([]), says([])]],
      "something is missing": [[says(RIGHT, {needsMore: true}), says(RIGHT, {needsMore: true})]],
      "nobody has marked one": [[says(RIGHT), says(RIGHT)], {a: row({...mcq, answerKnown: false})}],
      "a guide for the old answer, and none to replace it": [[says(RIGHT, {explanation: ""}), says(RIGHT, {explanation: ""})]],
      "a person chose it for a copy that was put away": [[says(RIGHT), says(RIGHT)], {a: row(mcq), z: row(mcq, {reviewStatus: "merged", version: 2, answerCheck: {settled: 2}})}],
      "a person chose it, and its words were edited since": [[says(RIGHT), says(RIGHT)], {a: row(mcq, {version: 3, answerCheck: {settled: 2}, answerLog: [{run: RUN, by: "admin", from: "{}", to: JSON.stringify({correctAnswer: 0})}]})}],
      "a person chose between two answers in the Copies box": [[says(RIGHT), says(RIGHT)], {a: shared(mcq), z: row({...mcq, correctAnswer: RIGHT}, {reviewStatus: "merged", duplicateOf: "a"})}],
      "and the other one was another teacher's": [[says(RIGHT), says(RIGHT)], {a: shared(mcq), z: row({...mcq, correctAnswer: RIGHT}, {ownerId: "other", reviewStatus: "private_saved", reviewNotes: "Another answer to this question was chosen."})}],
    };
    for (const [why, [replies, bank = {a: row(mcq)}]] of Object.entries(cases)) {
      const db = fakeDb(bank);
      const out = await ask(db, {action: "check", groups: [["a"]], correct: "batch-0001"}, reader(replies));
      assert.deepEqual([out.done, out.corrected, out.rows], [1, 0, []], why);
      for (const [id, was] of Object.entries(bank)) assert.equal(db.rows.get(id).data, was.data, why);
    }
    // One a person chose is not even asked about, and without `correct` nothing is changed.
    const settled = fakeDb({a: row(mcq, {version: 2, answerCheck: {settled: 2}})});
    const nobody = reader([]);
    await ask(settled, {action: "check", groups: [["a"]], correct: "batch-0001"}, nobody);
    assert.equal(nobody.asked.length, 0);
    const db = fakeDb({a: row(mcq)});
    const out = await ask(db, {action: "check", groups: [["a"]]}, reader([says(RIGHT), says(RIGHT)]));
    assert.deepEqual([out.corrected, out.findings, q(db, "a")], [0, 1, mcq]);
  },

  "a whole run can be put back, but not an answer a person changed since": async () => {
    const texts = ["One?", "Two?", "Three?"];
    const db = fakeDb(Object.fromEntries(texts.map((text, i) => [`q${i}`, row({...mcq, text})])));
    await ask(db, {action: "check", groups: [["q0"], ["q1"], ["q2"]], correct: "batch-0001"}, reader(() => says(RIGHT)));
    assert.equal(new Set((await ask(db, {action: "changed"})).changes.map((c) => c.run)).size, 3);
    await ask(db, {action: "change", run: RUN, id: "q1", version: 2, choice: 1});
    assert.equal(db.rows.get("q1").answerBatch, null);
    const out = await ask(db, {action: "undoAll", batch: "batch-0001"});
    assert.deepEqual([out.rows.map((r) => r.id), out.failed, out.more], [["q0", "q2"], 0, false]);
    assert.deepEqual(["q0", "q1", "q2"].map((id) => q(db, id).correctAnswer), [0, 1, 0]);
    assert.deepEqual((await ask(db, {action: "undoAll", batch: "batch-0001"})).rows, [], "nothing is left of it");
    // The person's own change undone, Claude's is there again and still belongs to its run.
    await ask(db, {action: "undo", run: RUN});
    assert.deepEqual([q(db, "q1").correctAnswer, db.rows.get("q1").answerBatch], [RIGHT, "batch-0001"]);
    await ask(db, {action: "undoAll", batch: "batch-0001"});
    assert.deepEqual(q(db, "q1"), {...mcq, text: "Two?"});
  },

  "a guide is written in the shape the old one had": () => {
    assert.equal(core.guideInShapeOf("Old", "3 < 5"), "3 < 5");
    assert.equal(core.guideInShapeOf("<p>Old</p>", "3 < 5"), "<p>3 &lt; 5</p>");
    assert.equal(core.guideInShapeOf(doc({type: "text", text: "Old"}), "New"), doc({type: "text", text: "New"}));
  },

  "only known actions, and only so many at once": async () => {
    const db = fakeDb({});
    await assert.rejects(ask(db, {action: "delete"}), /Unknown/);
    await assert.rejects(ask(db, {action: "change", run: "x"}), /name/);
    await assert.rejects(ask(db, {action: "check", groups: [["a"]], correct: true}), /name/);
    await assert.rejects(ask(db, {action: "check", groups: Array.from({length: LIMITS.groupsPerCall + 1}, (_, i) => [`q${i}`])}), /Send 1/);
  },

  "the most a check can cost is never less than what it uses": () => {
    const long = {...mcq, passage: {text: "word ".repeat(1500), imageUrl: pic(1)}};
    assert.ok(core.mostUsd(long) > core.mostUsd(mcq) + 0.005);
    const {first, second} = core.READERS;
    assert.ok(core.mostUsd(mcq) >= (700 * (first.output + second.output)) / 1e6);
  },
};

(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    await fn();
    console.log(`  ok  ${name}`);
  }
  console.log(`\n✓ ${Object.keys(tests).length} question bank answer tests passed.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
