/**
 * suggestQuestionTopics in notes-only mode (the subject tagging page), run
 * through the real handler body with injected fakes.
 *
 *   - the topic list is read from published notes of the paper's grade and
 *     every lower primary grade, never from the caller;
 *   - an answer that is not one of those note topics is dropped;
 *   - a subject with no notes is refused BEFORE the daily limit is charged;
 *   - without notesOnly the Quiz Editor path is untouched (no notes read).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const {buildQuizAiHandlers} = require("../quizAiHandlers");

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function makeDeps({notes = [], reply = "{}", indexTopics = []} = {}) {
  const calls = {lessonQueries: [], dailyLimit: 0, anthropic: [], indexReads: 0};
  const lessonsQuery = (filters = []) => ({
    where(field, op, value) {
      return lessonsQuery([...filters, [field, op, value]]);
    },
    limit() {
      return this;
    },
    async get() {
      calls.lessonQueries.push(filters);
      const want = Object.fromEntries(filters.map(([f, , v]) => [f, v]));
      const docs = notes
          .filter((n) => n.isPublished === want.isPublished && n.grade === want.grade && n.subject === want.subject)
          .map((n) => ({get: (k) => n[k]}));
      return {docs};
    },
  });
  const db = {
    collection(name) {
      if (name === "lessons") return lessonsQuery();
      return {doc: () => ({get: async () => ({exists: false})})};
    },
    doc() {
      calls.indexReads += 1;
      return {get: async () => ({exists: true, data: () => ({topics: indexTopics})})};
    },
  };
  const deps = {
    HttpsError,
    LIMITS: {subject: 80, grade: 10},
    anthropicApiKey: {},
    assertCallableRateLimit: async () => {},
    assertDailyLimit: async () => {
      calls.dailyLimit += 1;
    },
    assertVerifiedAuth: async () => "u1",
    callAnthropic: async (_key, opts) => {
      calls.anthropic.push(opts);
      return reply;
    },
    cleanAiString: (v, max) => String(v || "").trim().slice(0, max),
    getAnthropicApiKey: () => "k",
    getFirestore: () => db,
    getUserRole: async () => "admin",
    isStaffRole: () => true,
    recordAppCheckCallable: () => {},
  };
  return {handlers: buildQuizAiHandlers(deps), calls};
}

const NOTES = [
  {isPublished: true, grade: "7", subject: "Integrated Science", title: "4.2 Pollination"},
  {isPublished: true, grade: "5", subject: "Integrated Science", title: "3.1 Seed Dispersal"},
  {isPublished: true, grade: "7", subject: "Integrated Science", title: "How to Study Science"},
  {isPublished: false, grade: "7", subject: "Integrated Science", title: "9.9 Draft Topic"},
];
const QUESTIONS = [
  {id: "qz1__a", text: "Which part of a flower makes pollen?", options: ["Anther", "Petal"]},
  {id: "qz1__b", text: "How are coconut seeds spread?", options: ["Water", "Wind"]},
  {id: "qz1__c", text: "Name a capital city.", options: []},
];
const request = (data) => ({auth: {uid: "u1"}, data});

test("reads the notes of grades 7 down to 4 and keeps only note topics", async () => {
  const reply = JSON.stringify({suggestions: [
    {id: "qz1__a", topic: "pollination"},
    {id: "qz1__b", topic: "Seed Dispersal"},
    {id: "qz1__c", topic: "Capital Cities"},
  ]});
  const {handlers, calls} = makeDeps({notes: NOTES, reply});
  const out = await handlers.suggestQuestionTopics(request({
    subject: "science", grade: "7", questions: QUESTIONS, notesOnly: true,
  }));

  assert.deepEqual(calls.lessonQueries.map((f) => f.find(([k]) => k === "grade")[2]), ["7", "6", "5", "4"]);
  for (const f of calls.lessonQueries) {
    assert.ok(f.some(([k, , v]) => k === "subject" && v === "Integrated Science"));
    assert.ok(f.some(([k, , v]) => k === "isPublished" && v === true));
  }
  assert.equal(calls.indexReads, 0, "notes-only does not read the topic quiz index");
  assert.equal(calls.dailyLimit, 1);
  assert.deepEqual(out.suggestions.map((s) => [s.id, s.topic]), [
    ["qz1__a", "Pollination"],
    ["qz1__b", "Seed Dispersal"],
  ]);
  assert.deepEqual(out.noteTopics, [
    {label: "Pollination", grade: "7"},
    {label: "Seed Dispersal", grade: "5"},
  ]);
  const prompt = JSON.stringify(calls.anthropic[0].messages);
  assert.match(prompt, /Pollination/);
  assert.doesNotMatch(prompt, /How to Study/);
  assert.doesNotMatch(prompt, /Draft Topic/);
});

test("refuses a subject with no notes before charging the daily limit", async () => {
  const {handlers, calls} = makeDeps({notes: []});
  await assert.rejects(
      handlers.suggestQuestionTopics(request({
        subject: "english", grade: "7", questions: QUESTIONS, notesOnly: true,
      })),
      (err) => err.code === "failed-precondition" && /no published English notes/.test(err.message),
  );
  assert.equal(calls.dailyLimit, 0);
  assert.equal(calls.anthropic.length, 0);
});

test("without notesOnly the Quiz Editor path reads no notes", async () => {
  const reply = JSON.stringify({suggestions: [{id: "qz1__a", topic: "Flowers"}]});
  const {handlers, calls} = makeDeps({notes: NOTES, reply});
  const out = await handlers.suggestQuestionTopics(request({
    subject: "science", grade: "7", questions: QUESTIONS,
  }));
  assert.equal(calls.lessonQueries.length, 0);
  assert.equal(out.noteTopics, undefined);
  assert.equal(out.suggestions[0].topic, "Flowers", "a new topic is still allowed in the editor");
});
