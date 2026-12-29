/**
 * The paper quiz handlers, run against a small in-memory Firestore.
 *
 *   • two hand-ins of one attempt at the same moment count its topics once;
 *   • the explanation drafter sends the CBC context as TEXT and validates the
 *     model's draft, not the wrapper callClaude returns it in.
 *
 * Run: node functions/paperQuiz/paperQuizFns.test.js  (test:paper-quiz-fns)
 */
"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

// ── fakes ────────────────────────────────────────────────────────────────
const store = new Map();
const topicWrites = [];
const isInc = (v) => v && typeof v === "object" && "__inc" in v;

function applySet(path, data, merge) {
  const next = merge ? {...(store.get(path) || {})} : {};
  Object.entries(data).forEach(([k, v]) => {
    next[k] = isInc(v) ? (Number(next[k]) || 0) + v.__inc : v;
  });
  store.set(path, next);
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const snapOf = (path) => {
  const data = store.get(path);
  return {id: path.split("/").pop(), exists: data !== undefined, data: () => ({...data})};
};
function docRef(path) {
  return {
    path,
    collection: (name) => colRef(`${path}/${name}`),
    get: async () => {
      const snap = snapOf(path);
      await tick();
      return snap;
    },
    set: async (data, opts) => applySet(path, data, opts?.merge),
    update: async (data) => applySet(path, data, true),
  };
}
function colRef(path) {
  const q = {
    doc: (id) => docRef(`${path}/${id}`),
    where: () => q, orderBy: () => q, limit: () => q,
    get: async () => {
      const depth = path.split("/").length + 1;
      const docs = [...store.keys()]
          .filter((k) => k.startsWith(`${path}/`) && k.split("/").length === depth).map(snapOf);
      return {docs, empty: docs.length === 0, size: docs.length};
    },
  };
  return q;
}
// Transactions run one after another, as contending ones do.
let txQueue = Promise.resolve();
const fakeDb = {
  collection: colRef,
  doc: docRef,
  runTransaction: (fn) => {
    const run = txQueue.then(async () => {
      const writes = [];
      const out = await fn({
        get: (ref) => ref.get(),
        update: (ref, data) => writes.push([ref.path, data, true]),
        set: (ref, data, opts) => writes.push([ref.path, data, opts?.merge]),
        delete: (ref) => writes.push([ref.path, null]),
      });
      writes.forEach((w) => (w[1] === null ? store.delete(w[0]) : applySet(...w)));
      return out;
    });
    txQueue = run.catch(() => {});
    return run;
  },
  batch: () => {
    const writes = [];
    return {
      set: (ref, data, opts) => writes.push([ref.path, data, opts?.merge]),
      commit: async () => writes.forEach((w) => {
        topicWrites.push(w[0]);
        applySet(...w);
      }),
    };
  },
};
const firestoreFn = () => fakeDb;
firestoreFn.FieldValue = {
  serverTimestamp: () => "TS", increment: (n) => ({__inc: n}), delete: () => undefined,
};

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const boarded = [];
let boardResult = {written: true, points: 66};
const claude = {calls: [], reply: null};
const stubs = {
  ...modularAdminModules({firestore: firestoreFn}),
  "firebase-functions/v2/https": {HttpsError},
  "../authGuard": {assertVerifiedAuth: async (r) => r.auth.uid},
  "../papersLeaderboard/rollup": {
    boardPaperAttempt: async (a) => {
      boarded.push(a.attemptId);
      return boardResult;
    },
  },
  "../aiService": {
    getUserRole: async () => "admin", isAdminRole: (r) => r === "admin", // Shaped like the real one: it reads the secret it is handed. A stand-in that
    // ignored its argument hid a drafter that never passed one.
    getAnthropicApiKey: (secret) => secret.value(),
  },
  "../teacherTools/anthropicClient": {
    callClaude: async (key, args) => {
      claude.calls.push({...args, key});
      // The real tool-mode shape: the answer sits under `parsed`.
      return {parsed: claude.reply, text: "", usage: {}, stopReason: "tool_use", model: "m"};
    },
  },
  "../teacherTools/cbcKnowledge": {
    resolveCbcContext: async () => ({contextBlock: "<cbc>notes</cbc>", kbMatch: null, kbWarning: null}),
  },
  "../teacherTools/generatorRateLimit": {assertGeneratorRateLimit: async () => {}},
};
const load = Module._load;
Module._load = function(request, ...rest) {
  return Object.prototype.hasOwnProperty.call(stubs, request) ? stubs[request] : load.call(this, request, ...rest);
};

const {submitAttemptHandler, startAttemptHandler, abandonAttemptHandler} = require("./paperQuizFns");
const {draftPaperExplanationsHandler, paperExplanationQueueHandler} = require("./explanationFns");

// ── tests ────────────────────────────────────────────────────────────────
function seed(attempt = {}) {
  store.clear();
  topicWrites.length = 0;
  boarded.length = 0;
  claude.calls.length = 0;
  store.set("pastPapers/p1", {status: "published", quizId: "z1", subject: "Science", grade: "7"});
  store.set("quizzes/z1", {passages: []});
  [0, 1].forEach((i) => store.set(`quizzes/z1/questions/q${i}`, {
    order: i, type: "mcq", text: "Pick one.", options: ["a", "b"], correctAnswer: 0, topic: "Plants",
  }));
  store.set("paperQuizAttempts/a1", {
    learnerId: "u1", paperId: "p1", mode: "exam", status: "in_progress",
    startedAtMs: Date.now() - 60000, expiresAtMs: Date.now() + 600000, answers: {q0: 0}, ...attempt,
  });
}
const topicRow = () => [...store.entries()].find(([k]) => k.startsWith("learnerTopicStats/"))?.[1];
const submit = (answers) => submitAttemptHandler({auth: {uid: "u1"}, data: {attemptId: "a1", answers}});

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

(async () => {
  await test("one hand-in marks the paper and counts its topic", async () => {
    seed();
    const res = await submit({q1: 1});
    assert.equal(res.status, "submitted");
    assert.deepEqual(res.score, {right: 1, total: 2, percent: 50});
    assert.equal(topicRow().seen, 2);
    assert.equal(topicRow().wrong, 1);
  });

  await test("a marked exam stores its topic marks and paper details, practice does not", async () => {
    seed();
    store.set("pastPapers/p1", {...store.get("pastPapers/p1"), title: "2019 Science", source: "ecz"});
    await submit({q1: 1});
    const a = store.get("paperQuizAttempts/a1");
    assert.deepEqual(a.topicScores, {Plants: {correct: 1, total: 2}});
    assert.deepEqual([a.subject, a.grade, a.paperTitle, a.paperSource, a.paperIsOfficial],
        ["Science", "7", "2019 Science", "ecz", true]);
    // The same details come out of Home's own reader.
    const {paperAttemptResults} = await import("../../src/features/learnerHome/lib/paperResultsCore.js");
    const [row] = paperAttemptResults([{id: "a1", ...a}]);
    assert.deepEqual(row.topicScores, a.topicScores);
    assert.equal(row.quizTitle, "2019 Science");
    assert.equal(row.subject, "Science");

    seed({mode: "practice", expiresAtMs: null});
    await submit({q1: 1});
    assert.equal("topicScores" in store.get("paperQuizAttempts/a1"), false);
  });

  await test("the hand-in says the board points it earned, only when the board wrote them", async () => {
    seed();
    assert.equal((await submit({q1: 1})).boardPoints, 66);
    seed();
    boardResult = {written: false, reason: "not-first-try"};
    const again = await submit({q1: 1});
    assert.equal(again.boardPoints, null);
    assert.equal(again.boardNote, "not-first-try");
    boardResult = {written: true, points: 66};
  });

  await test("two hand-ins at the same moment count the topic once", async () => {
    seed();
    const [a, b] = await Promise.all([submit({q1: 1}), submit({q1: 1})]);
    assert.deepEqual(a.score, b.score);
    assert.equal(b.status, "submitted");
    assert.equal(topicWrites.length, 1);
    assert.equal(topicRow().seen, 2);
    assert.deepEqual(boarded, ["a1"]);
  });

  await test("leaving at the same moment as handing in keeps the result", async () => {
    seed();
    const [, left] = await Promise.all([
      submit({q1: 1}),
      new Promise((resolve, reject) => setImmediate(() =>
        abandonAttemptHandler({auth: {uid: "u1"}, data: {attemptId: "a1"}}).then(resolve, reject))),
    ]);
    assert.equal(left.status, store.get("paperQuizAttempts/a1").status);
    // Whichever closed it first stands; the other never writes over it.
    assert.equal(topicWrites.length, left.status === "submitted" ? 1 : 0);
  });

  await test("two starts closing one timed-out exam count its topics once", async () => {
    seed({expiresAtMs: Date.now() - 600000});
    const start = () => startAttemptHandler({auth: {uid: "u1"}, data: {paperId: "p1", mode: "practice"}});
    await Promise.all([start(), start()]);
    const closed = store.get("paperQuizAttempts/a1");
    assert.equal(closed.status, "expired");
    assert.equal(topicWrites.length, 1);
    // Only q0 was answered; the blank counts as wrong, as it does in the score.
    assert.deepEqual(closed.topicScores, {Plants: {correct: 1, total: 2}});
    assert.equal(closed.subject, "Science");
  });

  await test("an exam opened and left blank closes with no result and no topic marks", async () => {
    seed({
      expiresAtMs: Date.now() - 600000, answers: {},
      score: {right: 0, total: 2, percent: 0}, bySection: [], weakTopics: [],
    });
    await startAttemptHandler({auth: {uid: "u1"}, data: {paperId: "p1", mode: "practice"}});
    const closed = store.get("paperQuizAttempts/a1");
    assert.equal(closed.status, "expired");
    assert.equal(topicWrites.length, 0);
    assert.equal(topicRow(), undefined);
    assert.equal("topicScores" in closed, false);
    assert.deepEqual(closed.bySection, []);
    // So neither the Papers list nor Home counts it.
    const {isMarkedExam} = await import("../../src/features/learnerHome/lib/paperResultsCore.js");
    assert.equal(isMarkedExam({id: "a1", ...closed}), false);
  });

  await test("a free learner may sit the exam exactly when the cover offers it", async () => {
    // The cover asks the browser's rule and this call asks the server's. They
    // disagreed on a short paper that declares no free set: the exam was
    // offered on the cover and refused once tapped.
    const {resolveFreeSet} = await import("../../src/services/entitlements/freeSet.js");
    const {resolveExamAccess} = await import("../../src/features/papers/quiz/lib/examAccess.js");
    const cases = [[2, undefined], [2, 2], [2, 1], [30, undefined], [31, undefined], [31, 31]];
    const seen = [];
    for (const [count, toQuestion] of cases) {
      seed({status: "abandoned"});
      store.set("users/u1", {role: "learner"});
      const paper = {...store.get("pastPapers/p1"), ...(toQuestion ? {freeSet: {toQuestion}} : {})};
      store.set("pastPapers/p1", paper);
      for (let i = 0; i < count; i += 1) {
        store.set(`quizzes/z1/questions/q${i}`, {
          order: i, type: "mcq", text: "Pick one.", options: ["a", "b"], correctAnswer: 0,
        });
      }
      const offered = resolveExamAccess({
        signedIn: true, unlocked: false, freeSet: resolveFreeSet(paper, count), totalQuestions: count,
      }).allowed;
      const allowed = await startAttemptHandler({auth: {uid: "u1"}, data: {paperId: "p1", mode: "exam"}})
          .then(() => true, (err) => {
            assert.equal(err.code, "permission-denied");
            return false;
          });
      assert.equal(allowed, offered, `${count} questions, free set ${toQuestion}`);
      seen.push(allowed);
    }
    assert.deepEqual(seen, [true, true, false, true, false, true]);
  });

  await test("practice after an exam carries on from the unfinished practice run", async () => {
    const start = () => startAttemptHandler({auth: {uid: "u1"}, data: {paperId: "p1", mode: "practice"}});
    seed({status: "abandoned"});
    const progress = "practiceProgress/u1_p1";
    store.set(progress, {learnerId: "u1", paperId: "p1", answered: {q0: 1, stray: 0}, finished: false});
    const carried = await start();
    assert.deepEqual(carried.attempt.answers, {q0: 1});
    assert.equal(carried.resumed, true);
    // A finished run, or one from a build that could not say, starts blank.
    for (const over of [{finished: true}, {finished: undefined}]) {
      seed({status: "abandoned"});
      store.set(progress, {learnerId: "u1", paperId: "p1", answered: {q0: 1}, ...over});
      const fresh = await start();
      assert.deepEqual(fresh.attempt.answers, {});
      assert.equal(fresh.resumed, false);
    }
  });

  const draft = () => draftPaperExplanationsHandler(
      {auth: {uid: "adm"}, data: {paperId: "p1"}}, {value: () => "fake-key"},
  );

  await test("the drafter sends the context as text and stores the model's draft", async () => {
    seed();
    claude.reply = {
      why: "Plants make their own food from sunlight.",
      distractors: {B: "Animals eat food, they do not make it."},
      example: "A maize plant in the sun.",
      confident: true,
    };
    const res = await draft();
    assert.equal(claude.calls[0].key, "fake-key");
    assert.equal(claude.calls[0].cbcContextBlock, "<cbc>notes</cbc>");
    assert.deepEqual([res.drafted, res.refused, res.failed], [2, 0, 0]);
    const q = store.get("quizzes/z1/questions/q0");
    assert.equal(q.why, claude.reply.why);
    assert.equal(q.explanationStatus, "ai_draft");
  });

  await test("a model that is not confident is a refusal, not a failure", async () => {
    seed();
    claude.reply = {confident: false, concern: "The key looks wrong."};
    const res = await draft();
    assert.deepEqual([res.drafted, res.refused, res.failed], [0, 2, 0]);
  });

  await test("a second run for the same paper is refused while one is going, then allowed", async () => {
    seed();
    claude.reply = {confident: false, concern: "x"};
    const both = await Promise.allSettled([draft(), draft()]);
    assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(both.find((r) => r.status === "rejected").reason.code, "failed-precondition");
    assert.equal(claude.calls.length, 2);
    await draft();
    assert.equal(claude.calls.length, 4);
  });

  await test("a paper not published yet is drafted through its pending quiz", async () => {
    seed();
    store.set("pastPapers/p1", {status: "draft", quizId: null, pendingQuizId: "z1", subject: "Science", grade: "7"});
    claude.reply = {confident: false, concern: "x"};
    assert.equal((await draft()).refused, 2);
  });

  await test("a question whose answer nobody has chosen is never explained", async () => {
    seed();
    applySet("quizzes/z1/questions/q0", {answerKnown: false}, true);
    claude.reply = {confident: false, concern: "x"};
    const res = await draft();
    assert.equal(claude.calls.length, 1);
    assert.equal(res.results.find((r) => r.questionId === "q0").outcome, "no_key");
    const queue = await paperExplanationQueueHandler({auth: {uid: "adm"}, data: {paperId: "p1"}});
    assert.deepEqual(queue.questions.map((q) => q.correctIndex), [null, 0]);
  });

  await test("every caller of getAnthropicApiKey hands it the secret, and index.js hands it to the drafter", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const root = path.join(__dirname, "..");
    const bare = fs.readdirSync(root, {recursive: true}).map(String)
        .filter((f) => f.endsWith(".js") && !f.endsWith(".test.js") && !f.includes("node_modules"))
        .filter((f) => /getAnthropicApiKey\(\s*\)/.test(fs.readFileSync(path.join(root, f), "utf8")));
    assert.deepEqual(bare, []);
    assert.match(
        fs.readFileSync(path.join(root, "index.js"), "utf8"),
        /draftPaperExplanationsHandler\(request, anthropicApiKey\)/,
    );
  });

  console.log(`paperQuizFns: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
