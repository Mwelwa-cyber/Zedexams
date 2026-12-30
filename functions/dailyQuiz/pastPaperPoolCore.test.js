/**
 * functions/dailyQuiz/pastPaperPoolCore.test.js  →  npm run test:daily-quiz-past-papers
 *
 * Past-paper questions as a Daily Quiz source. What this pins:
 *   - only a self-contained, keyed MCQ reaches the daily runner — a question
 *     that leans on a passage, picture, table or tick-page stays on its paper;
 *   - only a paper's FREE SET is drawn from, and the free-set default mirrors
 *     the browser's (read from both files, so the two cannot drift);
 *   - the question's words travel exactly as stored;
 *   - a past-paper id round-trips and can never be mistaken for a bank id;
 *   - past-paper rows go through the SAME seeded selector as bank rows.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const core = require("./pastPaperPoolCore");
const {normalizeSubject, selectQuestions} = require("./dailyQuizCore");

let passed = 0;
function it(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

const mcq = (over = {}) => ({
  id: "q1",
  type: "mcq",
  text: "<p>What is 3 + 4?</p>",
  options: ["5", "6", "7", "8"],
  correctAnswer: 2,
  order: 0,
  ...over,
});

// ── ids ────────────────────────────────────────────────────────────────
it("a past-paper id round-trips", () => {
  const id = core.pastPaperQuestionId("quizA", "qB");
  assert.strictEqual(id, "pp~quizA~qB");
  assert.deepStrictEqual(core.parsePastPaperQuestionId(id), {quizId: "quizA", questionId: "qB"});
});

it("a bank id is never read as a past-paper id", () => {
  for (const id of ["abc123XYZ", "pp", "pp~only", "pp~~q", "xx~a~b", "", null, undefined]) {
    assert.strictEqual(core.isPastPaperQuestionId(id), false, String(id));
  }
});

// ── grade ──────────────────────────────────────────────────────────────
it("grades compare as numbers whatever their spelling", () => {
  assert.strictEqual(core.gradeKey("7"), "7");
  assert.strictEqual(core.gradeKey("Grade 7"), "7");
  assert.strictEqual(core.gradeKey(7), "7");
  assert.strictEqual(core.gradeKey("grade-07"), "7");
  assert.strictEqual(core.gradeKey("Form"), "");
});

it("papersForGrade keeps only the grade's papers that have a quiz attached", () => {
  const papers = [
    {id: "a", grade: "7", quizId: "qa"},
    {id: "b", grade: "Grade 7", quizId: "qb", quizStatus: "attached"},
    {id: "c", grade: "7", quizId: null},
    {id: "d", grade: "6", quizId: "qd"},
    {id: "e", grade: "7", quizId: "qe", quizStatus: "pending"},
  ];
  assert.deepStrictEqual(core.papersForGrade(papers, "7").map((p) => p.id), ["a", "b"]);
  assert.deepStrictEqual(core.papersForGrade(undefined, "7"), []);
});

// ── eligibility ────────────────────────────────────────────────────────
it("a plain keyed MCQ is eligible", () => {
  assert.deepStrictEqual(core.dailyEligibility(mcq()), {ok: true});
  assert.deepStrictEqual(core.dailyEligibility(mcq({correctAnswer: "3"})), {ok: true});
});

it("anything the daily runner cannot draw is refused, with its reason", () => {
  const cases = [
    [{type: "short_answer"}, "not_mcq"],
    [{requiresReview: true}, "needs_review"],
    [{text: "", textJSON: null}, "no_stem"],
    [{options: ["only one"]}, "option_count"],
    [{options: ["a", "", "c"]}, "blank_option"],
    [{correctAnswer: ""}, "no_key"],
    [{correctAnswer: 9}, "no_key"],
    [{correctAnswer: "B"}, "no_key"],
    [{passageId: "map1"}, "passage"],
    [{tickPage: {imageUrl: "x", zones: []}}, "tick_page"],
    [{imageUrl: "https://x/y.png"}, "image"],
    [{images: [{url: "x"}]}, "image"],
    [{imageDiagram: {libraryKey: "heart"}}, "image"],
    [{optionMedia: [null, {imageUrl: "x"}]}, "option_media"],
    [{tableData: {headers: ["Year"], rows: []}}, "table"],
    [{text: "<p>Which group is correct?</p><table class=\"etable\"><tbody><tr><td>A</td></tr></tbody></table>"}, "table"],
    [{textJSON: {type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Which?"}]}, {type: "table"}]}}, "table"],
    [{text: JSON.stringify({type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Which?"}]}, {type: "table"}]})}, "table"],
    [{subParts: [{text: "a"}]}, "sub_parts"],
    [{sharedInstruction: "<p>Use the map to answer questions 10 to 12.</p>"}, "stimulus"],
    [{passageJSON: {type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Read"}]}]}}, "stimulus"],
    [{text: "<p>Look at <img src=\"x\"> and answer</p>"}, "image"],
  ];
  for (const [over, reason] of cases) {
    assert.deepStrictEqual(core.dailyEligibility(mcq(over)), {ok: false, reason}, JSON.stringify(over));
  }
});

it("empty leftovers from the editor do not disqualify a question", () => {
  const q = mcq({
    sharedInstruction: "<p></p>",
    passageJSON: {type: "doc", content: [{type: "paragraph"}]},
    tableData: {headers: [], rows: []},
    optionMedia: [null, null, null, null],
    images: [],
    subParts: [],
  });
  assert.deepStrictEqual(core.dailyEligibility(q), {ok: true});
});

// ── words that point at a picture ──────────────────────────────────────
it("a stem that points at a figure is refused even with no picture attached", () => {
  const pointing = [
    "<p>Identify the stitch shown in Figure 5.</p>",
    "Name the part labelled X in fig. 2",
    "Study the diagram and name the organ.",
    "Which of the following pictures shows a mammal?",
    "Use the map to find the capital.",
    "What does the graph show about rainfall?",
    "Read the table below and answer.",
    "Which tool is shown below?",
    JSON.stringify({type: "doc", content: [{type: "paragraph", content: [
      {type: "text", text: "Identify the stitch shown in "}, {type: "text", text: "Figure 5."},
    ]}]}),
  ];
  for (const text of pointing) {
    assert.deepStrictEqual(core.dailyEligibility(mcq({text})), {ok: false, reason: "figure_reference"}, text);
  }
});

it("ordinary words are not read as a figure", () => {
  const plain = [
    "Which of these items is used to set the table?",
    "A figure of speech that compares using 'like' is a ...",
    "How many figures are in 1 204?",
    "What is 3 + 4?",
    "Which stitch is used to neaten a raw edge?",
  ];
  for (const text of plain) {
    assert.deepStrictEqual(core.dailyEligibility(mcq({text})), {ok: true}, text);
  }
});

// ── approved bank rows ─────────────────────────────────────────────────
it("a bank row the runner cannot draw is refused, with its reason", () => {
  const plain = {type: "mcq", text: "What is 3 + 4?", options: ["5", "6", "7", "8"], correctAnswer: 2};
  assert.deepStrictEqual(core.bankRowEligibility({}, plain), {ok: true});
  assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, passage: null}), {ok: true});
  for (const passage of [{text: "Read this."}, {imageUrl: "https://x/map.png"}, {imageDiagram: {libraryKey: "circle"}}]) {
    assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, passage}), {ok: false, reason: "passage"});
  }
  // The stitch question: captured from a quiz with its figure on a shared
  // section, so the row holds the words and no picture.
  assert.deepStrictEqual(
      core.bankRowEligibility({source: "quiz_studio"}, {...plain, text: "Identify the stitch shown in Figure 5."}),
      {ok: false, reason: "figure_reference"});
  assert.deepStrictEqual(core.bankRowEligibility({hasDiagram: true}, plain), {ok: false, reason: "image"});
  assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, imageUrl: "https://x/y.png"}),
      {ok: false, reason: "image"});
  assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, diagramLabels: ["A"]}),
      {ok: false, reason: "image"});
  assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, optionMedia: [{imageUrl: "x"}, null]}),
      {ok: false, reason: "option_media"});
  assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, text: "<p>Which?</p><table><tbody></tbody></table>"}),
      {ok: false, reason: "table"});
  assert.deepStrictEqual(core.bankRowEligibility({}, null), {ok: false, reason: "unreadable"});
});

it("a bank row with nothing to tap is refused", () => {
  const plain = {type: "mcq", text: "What is 3 + 4?", options: ["5", "6", "7", "8"], correctAnswer: 2};
  const cases = [
    [{type: "short_answer", options: [], correctAnswer: "7"}, "not_mcq"],
    [{type: "fill_blanks"}, "not_mcq"],
    [{options: []}, "option_count"],
    [{options: ["5", "", "7"]}, "blank_option"],
    [{correctAnswer: "seven"}, "no_key"],
    [{correctAnswer: null}, "no_key"],
    [{type: "tf", options: ["True", "False"], correctAnswer: false}, "no_key"],
    [{text: ""}, "no_stem"],
  ];
  for (const [over, reason] of cases) {
    assert.deepStrictEqual(core.bankRowEligibility({}, {...plain, ...over}), {ok: false, reason}, JSON.stringify(over));
  }
  assert.deepStrictEqual(core.bankRowEligibility({}, {
    type: "tf", text: "The sun is a star.", options: ["True", "False"], correctAnswer: 0,
  }), {ok: true});
});

it("a bank row's empty option slots are not pictures", () => {
  // sanitizeQuestionForBank strips blob: URLs and leaves the slot object.
  const q = {type: "mcq", text: "What is 3 + 4?", options: ["5", "6", "7", "8"], correctAnswer: 2,
    optionMedia: [{}, {alt: ""}, null, {}]};
  assert.deepStrictEqual(core.bankRowEligibility({}, q), {ok: true});
});

// ── free set ───────────────────────────────────────────────────────────
it("only the paper's free set is drawn from", () => {
  const questions = Array.from({length: 40}, (_, i) => mcq({id: `q${i}`, order: i}));
  const rowsDefault = core.poolRowsForPaper({
    paper: {id: "p", subject: "mathematics", grade: "7"}, quizId: "Q", questions, normalizeSubject,
  });
  assert.strictEqual(rowsDefault.length, core.DEFAULT_FREE_TO_QUESTION);
  assert.strictEqual(rowsDefault.at(-1).id, `pp~Q~q${core.DEFAULT_FREE_TO_QUESTION - 1}`);

  const rowsDeclared = core.poolRowsForPaper({
    paper: {id: "p", subject: "mathematics", grade: "7", freeSet: {toQuestion: 10}},
    quizId: "Q", questions, normalizeSubject,
  });
  assert.strictEqual(rowsDeclared.length, 10);
});

it("the free-set default mirrors the browser's", () => {
  const src = fs.readFileSync(
      path.join(__dirname, "..", "..", "src", "services", "entitlements", "freeSet.js"), "utf8");
  const m = src.match(/export const DEFAULT_FREE_TO_QUESTION = (\d+)/);
  assert.ok(m, "could not find DEFAULT_FREE_TO_QUESTION in freeSet.js");
  assert.strictEqual(Number(m[1]), core.DEFAULT_FREE_TO_QUESTION);
});

it("the bank half of the pool passes the same drawing rules, and a bank row shows no source", () => {
  // Text-level: the service needs firebase-admin, which this plain-node test
  // does not load. The stitch question ("shown in Figure 5", no picture) came
  // in through the bank, which had no drawing check, and its capture source
  // reached the card as "From the quiz_studio".
  const svc = fs.readFileSync(path.join(__dirname, "dailyQuizService.js"), "utf8");
  const bank = svc.slice(svc.indexOf("async function fetchBankPool"), svc.indexOf("async function fetchEligiblePool"));
  assert.match(bank, /pastPapers\.bankRowEligibility\(/, "fetchBankPool must filter with bankRowEligibility");
  assert.match(svc, /async function fetchEligiblePool[\s\S]{0,120}fetchBankPool\(/,
      "the practice set must use the filtered pool too");
  const learner = svc.slice(svc.indexOf("async function loadLearnerQuestions"), svc.indexOf("async function loadAnswerKey"));
  assert.match(learner, /source: pastPapers\.isPastPaperQuestionId\(row\.id\)/,
      "only a past-paper question may carry a source label");
});

it("pool rows carry the paper's subject, normalised, and skip ineligible questions", () => {
  const rows = core.poolRowsForPaper({
    paper: {id: "p", subject: "integrated-science", grade: "Grade 7"},
    quizId: "Q",
    questions: [mcq({id: "a", topic: " Plants "}), mcq({id: "b", passageId: "x"})],
    normalizeSubject,
  });
  assert.deepStrictEqual(rows, [{
    id: "pp~Q~a", subject: "Integrated Science", difficulty: "", topic: "Plants", grade: "7",
    source: "past_paper",
  }]);
  assert.deepStrictEqual(core.poolRowsForPaper({
    paper: {subject: ""}, quizId: "Q", questions: [mcq()], normalizeSubject,
  }), []);
});

// ── the words stay the paper's ─────────────────────────────────────────
it("the stem and options travel exactly as stored", () => {
  const textJSON = {type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Which is a mammal?"}]}]};
  const options = ["<p>Frog</p>", "<p>Bat</p>", "<p>Snake</p>", "<p>Fish</p>"];
  const shaped = core.toBankShape({
    question: mcq({text: "<p>old html</p>", textJSON, options, correctAnswer: 1}),
    paper: {subject: "science", year: 2019},
  });
  assert.strictEqual(shaped.question.text, JSON.stringify(textJSON));
  assert.deepStrictEqual(shaped.question.options, options);
  assert.strictEqual(shaped.question.correctAnswer, 1);
  assert.strictEqual(shaped.raw.source, "2019 past paper");

  const htmlOnly = core.toBankShape({question: mcq(), paper: {subject: "mathematics"}});
  assert.strictEqual(htmlOnly.question.text, "<p>What is 3 + 4?</p>");
  assert.strictEqual(htmlOnly.raw.source, "past paper");
});

it("coaching prose reaches the explanation only when approved", () => {
  const q = mcq({why: "Seven is three plus four.", explanation: "legacy note"});
  const allow = () => true;
  const deny = () => false;
  assert.strictEqual(core.toBankShape({question: q, paper: {}, mayShowProse: allow}).question.explanation,
      "Seven is three plus four.");
  assert.strictEqual(core.toBankShape({question: q, paper: {}, mayShowProse: deny}).question.explanation,
      "legacy note");
});

// ── one selector for both sources ──────────────────────────────────────
it("past-paper rows are picked by the same seeded selector, deterministically", () => {
  const paperQs = Array.from({length: 12}, (_, i) => mcq({id: `m${i}`}));
  const maths = core.poolRowsForPaper({
    paper: {subject: "mathematics", grade: "7"}, quizId: "QM", questions: paperQs, normalizeSubject,
  });
  const english = core.poolRowsForPaper({
    paper: {subject: "english", grade: "7"}, quizId: "QE",
    questions: paperQs.map((q) => ({...q, id: `e${q.id}`})), normalizeSubject,
  });
  const bank = [{id: "bank1", subject: "Social Studies", difficulty: "easy", grade: "7"}];
  const pool = [...bank, ...maths, ...english];
  const a = selectQuestions({pool, grade: "7", date: "2026-12-12", recentDocs: []});
  const b = selectQuestions({pool: [...pool].reverse(), grade: "7", date: "2026-12-12", recentDocs: []});
  assert.deepStrictEqual(a.questionIds, b.questionIds);
  assert.strictEqual(a.questionIds.length, 5);
  assert.ok(a.questionIds.some((id) => id.startsWith("pp~QM~")), "no maths past-paper question picked");
  assert.ok(a.questionIds.some((id) => id.startsWith("pp~QE~")), "no english past-paper question picked");
  assert.notStrictEqual(a.status, "thin");
});

console.log(`✓ pastPaperPoolCore — ${passed} assertions passed`);
