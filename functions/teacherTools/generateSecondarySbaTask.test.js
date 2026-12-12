/**
 * generateSecondarySbaTask orchestration (runSecondarySbaTask).
 *
 * Unlike generateSbaTask.test.js this runs the REAL spec, prompt and task
 * schema — only the platform edges (Firestore, auth, the Anthropic client, the
 * usage meter and the idempotency service) are faked. The point of the secondary
 * generator is that spec → prompt → validated task agree, and a stub of any of
 * the three would hide the seam between them.
 *
 *   1. A good request: reserved once, charged once, saved under the idempotency
 *      key, header pinned to what was asked, no refund.
 *   2. The prompt carries the form, EoC, marking style, language and MCQ rule.
 *   3. A provider failure refunds the teacher and rethrows.
 *   4. A completed key resumes without a second provider call or charge.
 *   5. A missing/malformed key is refused with nothing spent.
 *   6. A request the spec rejects (primary grade, wrong task type, missing
 *      Zambian language) is refused BEFORE the reservation.
 *   7. The model lying about who the task is for is overwritten, and a task whose
 *      marks don't match the slot is flagged rather than silently accepted.
 *
 * Run: node functions/teacherTools/generateSecondarySbaTask.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");
const {isValidIdempotencyKey} = require("../aiOperationsCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

const SERVER_TS = Symbol("serverTimestamp");
let genDocs = {};
const firestoreFn = () => ({
  collection: (name) => {
    assert.strictEqual(name, "aiGenerations");
    return {
      doc: (id) => ({
        id,
        set: async (data) => { genDocs[id] = {...data}; },
        update: async (data) => { genDocs[id] = {...(genDocs[id] || {}), ...data}; },
        get: async () => ({exists: id in genDocs, data: () => genDocs[id]}),
      }),
    };
  },
});
firestoreFn.FieldValue = {serverTimestamp: () => SERVER_TS, increment: (n) => ({__inc: n})};

class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const calls = {claude: [], refund: [], meter: [], reserve: [], complete: [], fail: []};
let opStore = new Map();
let claudeImpl;

const goodTask = (over = {}) => ({
  header: {
    title: "Form 2 English Language — Role Play (SBA Task)",
    subject: "Physics", grade: "Grade 9", taskType: "x", term: "Term 1",
    totalMarks: 17, bloomLevels: ["Applying", "Creating", "Knowledge"],
    eoc: "EoC9", keyCompetences: ["Communication", "Collaboration"],
    ...over.header,
  },
  instructions: "In groups of three, act out the scene.",
  administration: "Give groups 5 minutes to prepare.",
  stimulus: "A new learner arrives at your school in Kitwe and needs directions.",
  questions: [],
  markingScheme: {
    style: "answer_key",
    notes: "Confirm against the ECZ SBA Guidelines.",
    criteria: [
      {name: "Content and ideas", maxMarks: 6, descriptor: "Relevant, developed"},
      {name: "Fluency and delivery", maxMarks: 6, descriptor: "Clear, audible"},
      {name: "Accuracy", maxMarks: 5, descriptor: "Few errors"},
    ],
    ...over.markingScheme,
  },
});

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-admin") return {firestore: firestoreFn};
  if (request.startsWith("firebase-admin/")) return modularAdminModules({firestore: firestoreFn})[request];
  if (request === "firebase-functions/v2/https") return {HttpsError, onCall: (opts, handler) => handler};
  if (request === "../authGuard") return {assertVerifiedAuth: async () => "u1"};
  if (request === "./generatorRateLimit") return {assertGeneratorRateLimit: async () => {}};
  if (request === "../aiService") {
    return {getAnthropicApiKey: () => "k", getUserRole: async () => "teacher", isStaffRole: () => true};
  }
  if (request === "./anthropicClient") {
    return {callClaude: (apiKey, opts) => { calls.claude.push(opts); return claudeImpl(opts); }};
  }
  if (request === "./generateSbaTask") return {SBA_MODEL: "claude-sonnet-4-6"};
  if (request === "./usageMeter") {
    return {
      assertAndIncrement: async (uid, tool) => { calls.meter.push({uid, tool}); return {plan: "max", used: 1}; },
      refundGeneration: async (uid, usage, tool) => { calls.refund.push({uid, tool}); },
    };
  }
  if (request === "../aiOperations") {
    return {
      requireAndReserveAiOperation: async ({idempotencyKey, userId, operationType, inputFingerprint}) => {
        if (!isValidIdempotencyKey(idempotencyKey)) {
          throw new HttpsError("invalid-argument", "missing key", {code: "IDEMPOTENCY_KEY_REQUIRED"});
        }
        calls.reserve.push({userId, operationType, inputFingerprint});
        const existing = opStore.get(idempotencyKey);
        if (existing && existing.status === "completed") return {status: "completed", operation: existing};
        const record = {status: "processing", resultDocumentId: null};
        opStore.set(idempotencyKey, record);
        return {status: "created", operation: record};
      },
      completeAiOperation: async ({idempotencyKey, resultDocumentId, usageCharged}) => {
        calls.complete.push({idempotencyKey, usageCharged});
        Object.assign(opStore.get(idempotencyKey), {status: "completed", resultDocumentId});
      },
      failAiOperation: async ({idempotencyKey}) => { calls.fail.push({idempotencyKey}); },
    };
  }
  return origLoad.call(this, request, ...rest);
};

const {runSecondarySbaTask, sanitizeInputs, pinHeader} = require("./generateSecondarySbaTask");

const IDK = "22222222-2222-4222-8222-222222222222";
const INPUTS = {
  subject: "english", form: "F2", taskType: "role_play", eoc: "EoC2",
  term: "Term 1", marks: 17, bloomLevels: ["Applying", "Creating"], topic: "Giving directions",
};

function reset() {
  genDocs = {};
  opStore = new Map();
  for (const k of Object.keys(calls)) calls[k].length = 0;
  claudeImpl = async () => ({parsed: goodTask(), text: "raw", usage: {inputTokens: 100, outputTokens: 200}, model: "m"});
}

(async function run() {
  // 1. Good request.
  reset();
  {
    const res = await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("good: returns the task under the idempotency key", res.generationId === IDK && res.task);
    ok("good: status complete", genDocs[IDK].status === "complete");
    ok("good: saved as the shared sba_task tool", genDocs[IDK].tool === "sba_task");
    ok("good: reserved once with the secondary operation type",
      calls.reserve.length === 1 && calls.reserve[0].operationType === "generate_secondary_sba_task");
    ok("good: provider called once", calls.claude.length === 1);
    ok("good: charged once against the shared SBA quota",
      calls.meter.length === 1 && calls.meter[0].tool === "sba_task");
    ok("good: settled once", calls.complete.length === 1 && calls.complete[0].usageCharged === 1);
    ok("good: no refund", calls.refund.length === 0);
    ok("good: honest that no syllabus grounded it", res.kbGrounded === false);
    ok("good: no warning on a clean task", res.warning === null);
    ok("good: the fingerprint is the sanitised inputs, marked secondary",
      calls.reserve[0].inputFingerprint.level === "secondary" &&
      calls.reserve[0].inputFingerprint.form === "F2");
    ok("good: no curriculum context block was sent", calls.claude[0].cbcContextBlock === undefined);
  }

  // 2. The prompt.
  reset();
  {
    await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    const p = calls.claude[0].messages[0].content;
    ok("prompt: names the form", /Level: Form 2/.test(p));
    ok("prompt: names the EoC and its title", /EoC2 — Produces ideas, thoughts and opinions through spoken language/.test(p));
    ok("prompt: oral tasks get the observation sheet", /ORAL OBSERVATION SHEET/.test(p));
    ok("prompt: English says no multiple choice", /Do NOT use multiple-choice/.test(p));
    ok("prompt: states the mark budget", /Total marks: 17/.test(p) && /total exactly 17/.test(p));
    ok("prompt: carries the topic", /Giving directions/.test(p));
    ok("prompt: asks for revised Bloom levels", /Remembering, Understanding, Applying, Analysing, Evaluating, Creating/.test(p));
    ok("prompt: forced tool call", calls.claude[0].mode === "tool" && calls.claude[0].toolName === "emit_sba_task");
  }

  // 2b. French allows MCQ, and writes in French.
  reset();
  {
    await runSecondarySbaTask({
      uid: "u1", apiKey: "k", idempotencyKey: IDK,
      rawInputs: {subject: "french", form: "F3", taskType: "listening_comprehension", marks: 18},
    });
    const p = calls.claude[0].messages[0].content;
    ok("french: multiple-choice is permitted", /multiple-choice, true\/false, matching/.test(p) && !/Do NOT use multiple-choice/.test(p));
    ok("french: task is written in French, teacher notes in English", /Language of the task: French/.test(p) && /in English so any teacher/.test(p));
  }

  // 2c. A Zambian language is named, and Literature without a set text must not reproduce one.
  reset();
  {
    await runSecondarySbaTask({
      uid: "u1", apiKey: "k", idempotencyKey: IDK,
      rawInputs: {subject: "literature_zambian_languages", variant: "icibemba", form: "F2", taskType: "compose_poem", marks: 16},
    });
    const p = calls.claude[0].messages[0].content;
    ok("zambian lit: language and code from the variant", /Icibemba \(Bemba\)/.test(p) && /code 1324/.test(p));
    ok("zambian lit: no set text → write an original extract", /original extract/i.test(p));
  }

  // 3. Provider failure.
  reset();
  {
    claudeImpl = async () => { throw new Error("provider down"); };
    let threw = null;
    try {
      await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    } catch (e) { threw = e; }
    ok("failure: original error rethrown", threw && /provider down/.test(threw.message));
    ok("failure: doc failed, quota refunded, op failed",
      genDocs[IDK].status === "failed" && calls.refund.length === 1 && calls.fail.length === 1);
    ok("failure: not settled as complete", calls.complete.length === 0);
  }

  // 4. Resume.
  reset();
  {
    await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    const res = await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("resume: marked resumed, task returned", res.resumed === true && !!res.task);
    ok("resume: no second provider call or charge", calls.claude.length === 1 && calls.meter.length === 1);
  }

  // 5. Bad keys.
  for (const bad of [undefined, null, "", "nope", 7]) {
    reset();
    let threw = null;
    try {
      await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: bad});
    } catch (e) { threw = e; }
    ok(`bad key ${JSON.stringify(bad)}: refused, nothing spent`,
      threw && threw.code === "invalid-argument" && calls.claude.length === 0 && calls.meter.length === 0);
  }

  // 6. Spec rejections happen BEFORE the reservation.
  const refusals = [
    ["a primary grade", {...INPUTS, form: "G5"}, /Form 2 and Form 3/],
    ["a non-language subject", {...INPUTS, subject: "physics"}, /language subjects/],
    ["a task type the subject lacks", {...INPUTS, taskType: "poetry_analysis"}, /not one of this subject/],
    ["Zambian Languages with no language", {subject: "zambian_languages", form: "F2", taskType: "speech", marks: 15}, /Zambian language/],
    ["zero marks", {...INPUTS, marks: 0}, /between 1 and 60/],
  ];
  for (const [label, input, re] of refusals) {
    reset();
    let threw = null;
    try {
      await runSecondarySbaTask({uid: "u1", rawInputs: input, apiKey: "k", idempotencyKey: IDK});
    } catch (e) { threw = e; }
    ok(`refuses ${label}`, threw && threw.code === "invalid-argument" && re.test(threw.message));
    ok(`refuses ${label}: before any reservation, call or charge`,
      calls.reserve.length === 0 && calls.claude.length === 0 && calls.meter.length === 0);
  }

  // 7. The model cannot mislabel a document, and a wrong total is flagged.
  reset();
  {
    const res = await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    const h = res.task.header;
    ok("pinned: subject is what was requested, not what the model wrote", h.subject === "English Language");
    ok("pinned: grade is the Form, not 'Grade 9'", h.grade === "Form 2");
    ok("pinned: task type and EoC", h.taskType === "Role play" && h.eoc === "EoC2");
    ok("pinned: marking style forced to the task type's", res.task.markingScheme.style === "oral_observation");
    ok("revised Bloom kept, primary Bloom 'Knowledge' not dropped by the schema either way",
      h.bloomLevels.includes("Applying") && h.bloomLevels.includes("Creating"));
  }
  reset();
  {
    claudeImpl = async () => ({
      parsed: goodTask({markingScheme: {criteria: [{name: "All", maxMarks: 20, descriptor: "x"}]}, header: {totalMarks: 20}}),
      text: "raw", usage: {inputTokens: 1, outputTokens: 1}, model: "m",
    });
    const res = await runSecondarySbaTask({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("marks: a 20-mark task for a 17-mark slot is flagged, not silently accepted",
      genDocs[IDK].status === "flagged" && /20 marks but 17 were requested/.test(res.warning));
    ok("marks: still a completion — the teacher got a task and was billed",
      calls.complete.length === 1 && calls.refund.length === 0);
  }

  // sanitizeInputs / pinHeader units.
  {
    const s = sanitizeInputs({subject: " ENGLISH ", form: "f2", marks: "17.4", bloomLevels: "nope", topic: "a\u0000b"});
    ok("sanitize: lower/upper-cases and trims", s.subject === "english" && s.form === "F2");
    ok("sanitize: rounds marks, drops non-array Bloom, strips NULs", s.marks === 17 && s.bloomLevels.length === 0 && s.topic === "ab");
    ok("sanitize: always tags secondary", s.level === "secondary");
    const t = pinHeader({header: {}, markingScheme: {}}, {subjectLabel: "S", formLabel: "Form 3", taskTypeLabel: "T", eoc: "EoC1", term: "", marking: "answer_key"});
    ok("pinHeader: fills a header the model left empty", t.header.grade === "Form 3" && t.header.skill === "T");
  }

  console.log(`generateSecondarySbaTask — ${passed} checks passed`);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
