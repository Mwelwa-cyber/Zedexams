/**
 * The Android "Question of the day" widget's server rules (quizWidgetCore.js).
 *
 *   node functions/dailyQuiz/quizWidgetCore.test.js   (npm run test:quiz-widget-core)
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./quizWidgetCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

(async () => {
  const {toPlainText} = await import("../shared/text/richPlainText.js");
  const plain = (v) => (v === null || v === undefined ? "" : toPlainText(v));

  console.log("quiz widget core");

  test("a key is 43 url-safe characters and only its hash is the stored id", () => {
    const key = core.newKey();
    assert.ok(core.isKeyShaped(key), key);
    assert.equal(core.hashKey(key).length, 64);
    assert.notEqual(core.hashKey(key), key);
    assert.equal(core.hashKey(key), core.hashKey(key));
    assert.notEqual(core.newKey(), key, "two keys are never the same");
    for (const bad of ["", "short", null, undefined, 42, `${key}x`, `${key.slice(0, 42)}/`]) {
      assert.equal(core.isKeyShaped(bad), false, String(bad));
    }
  });

  test("a key row stands for its learner until it expires", () => {
    const now = Date.UTC(2026, 11, 21, 16, 0);
    const exp = core.expiryFor(now);
    assert.equal(exp - now, core.KEY_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
    assert.equal(core.keyOwner({uid: "u1", expiresAt: exp}, now), "u1");
    assert.equal(core.keyOwner({uid: "u1", expiresAt: {toMillis: () => exp}}, now), "u1");
    assert.equal(core.keyOwner({uid: "u1", expiresAt: now}, now), null, "expired at the instant");
    assert.equal(core.keyOwner({uid: "u1", expiresAt: now - 1}, now), null);
    assert.equal(core.keyOwner({uid: "", expiresAt: exp}, now), null);
    assert.equal(core.keyOwner({uid: "u1"}, now), null, "no expiry is not forever");
    assert.equal(core.keyOwner(null, now), null);
    assert.ok(core.REISSUE_AFTER_DAYS < core.KEY_LIFETIME_DAYS, "the app replaces a key before it runs out");
  });

  test("a plain four-answer question is answerable on the widget, in plain words", () => {
    const q = core.widgetQuestion({
      id: "pp~quiz1~q4",
      subject: "Integrated Science",
      source: "2019 past paper",
      type: "mcq",
      text: "<p>Which part of a plant makes food for the plant?</p>",
      options: ["Roots", "Stem", "<b>Leaves</b>", "Flowers"],
    }, plain);
    assert.equal(q.answerable, true);
    assert.equal(q.text, "Which part of a plant makes food for the plant?");
    assert.deepEqual(q.options, ["Roots", "Stem", "Leaves", "Flowers"]);
    assert.equal(q.source, "2019 past paper");
  });

  test("anything the widget cannot show whole goes to the app instead", () => {
    const base = {id: "q", type: "mcq", text: "Pick one", options: ["A", "B", "C"]};
    assert.equal(core.widgetQuestion(base, plain).answerable, true, "three answers fit");
    const cases = {
      "not multiple choice": {...base, type: "short_answer"},
      "five answers": {...base, options: ["1", "2", "3", "4", "5"]},
      "one answer": {...base, options: ["only"]},
      "a blank answer": {...base, options: ["A", "", "C"]},
      "a long answer": {...base, options: ["A", "x".repeat(core.MAX_OPTION_CHARS + 1), "C"]},
      "a long question": {...base, text: "y".repeat(core.MAX_QUESTION_CHARS + 1)},
      "no question": {...base, text: ""},
    };
    for (const [why, q] of Object.entries(cases)) {
      const out = core.widgetQuestion(q, plain);
      assert.equal(out.answerable, false, why);
      assert.deepEqual(out.options, [], `${why}: no half-drawn answers`);
    }
  });

  test("a question the widget's lines would cut off is answered in the app", () => {
    const text = "Read each statement about soil with care and then choose the one that is true. ".repeat(3).trim().slice(0, 180);
    const long = core.widgetQuestion({
      id: "q", type: "mcq", text, options: ["Roots", "Stem", "Leaves", "Flowers"],
    }, plain);
    assert.equal(long.answerable, false);
    assert.equal(long.text, text, "its words are still shown beside the button to the app");
    const same = "The plant loses water through its leaves by ";
    assert.equal(core.widgetQuestion({
      id: "q", type: "mcq", text: "Pick one", options: [`${same}day`, `${same}night`],
    }, plain).answerable, false, "answers that differ only at the end");
  });

  test("the payload carries no answer key for an unanswered question", () => {
    const out = core.widgetPayload({
      date: "2026-12-21",
      ranked: true,
      grade: "7",
      seed: "secret-seed",
      questions: [
        {id: "q1", type: "mcq", text: "One?", options: ["a", "b"], correctAnswer: 1, explanation: "why"},
        {id: "q2", type: "mcq", text: "Two?", options: ["c", "d"]},
      ],
      alreadyPlayed: true,
      result: {
        credited: 1, total: 5, points: 10, ranked: true, submittedAt: null,
        perQuestion: [{questionId: "q1", chosen: 1, correct: true, correctAnswer: 1, explanation: "<p>Because.</p>"}],
      },
    }, plain);
    assert.equal(out.date, "2026-12-21");
    assert.equal(out.ranked, true);
    assert.equal(out.questions.length, 2);
    const json = JSON.stringify(out.questions);
    assert.ok(!json.includes("correctAnswer") && !json.includes("explanation"), json);
    assert.ok(!JSON.stringify(out).includes("secret-seed"));
    assert.deepEqual(out.answered, [{
      questionId: "q1", chosen: 1, correct: true, correctIndex: 1, explanation: "Because.", voided: false,
    }]);
    assert.deepEqual(out.result, {credited: 1, total: 5, points: 10, ranked: true, finished: false});
  });

  test("a marked answer comes back as the widget draws it", () => {
    const wrong = core.widgetAnswer({
      questionId: "q1", chosen: 1, correct: false, correctAnswer: "2",
      explanation: "Leaves make food by photosynthesis.", answeredCount: 1, total: 5,
    }, null, plain);
    assert.equal(wrong.correct, false);
    assert.equal(wrong.chosen, 1);
    assert.equal(wrong.correctIndex, 2, "a numeric string key is read as an index");
    assert.equal(wrong.answeredCount, 1);
    assert.equal(wrong.result, null);

    const last = core.widgetAnswer({
      questionId: "q5", chosen: 0, correct: true, correctAnswer: 0, answeredCount: 5, total: 5,
      finalised: true,
      result: {credited: 4, total: 5, points: 40, ranked: true, submittedAt: "2026-12-21T16:40:00Z"},
    }, null, plain);
    assert.deepEqual(last.result, {credited: 4, total: 5, points: 40, ranked: true, finished: true});

    const odd = core.widgetAnswer({questionId: "q", chosen: 0, correct: true, correctAnswer: "Leaves"}, null, plain);
    assert.equal(odd.correctIndex, null, "a key that is not an index highlights nothing rather than a guess");
  });

  test("the callables are wired and the key is checked before anything is read", () => {
    const index = fs.readFileSync(path.join(__dirname, "..", "index.js"), "utf8");
    assert.match(index, /exports\.issueQuizWidgetKey = onCall\(/);
    assert.match(index, /exports\.quizWidget = onCall\(/);
    const fns = fs.readFileSync(path.join(__dirname, "quizWidgetFns.js"), "utf8");
    assert.match(fns, /issueQuizWidgetKeyHandler = async \(request\) => \{\n {2}const uid = await assertVerifiedAuth\(request\);/,
        "only a verified, signed-in account gets a key");
    const handler = fns.slice(fns.indexOf("exports.quizWidgetHandler"));
    assert.ok(handler.indexOf("widgetLearner(") < handler.indexOf("getTodaysQuizHandler"),
        "the key is resolved before the quiz is read");
    const write = fns.slice(fns.indexOf("tx.set(db.collection(core.COLLECTION)"), fns.indexOf("tx.set(ownerRef"));
    assert.ok(write.includes("uid,") && !/\bkey\b/.test(write), "the stored row holds the uid, never the raw key");
  });

  console.log(`\nquiz widget core: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
