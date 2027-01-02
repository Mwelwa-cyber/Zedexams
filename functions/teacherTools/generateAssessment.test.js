/**
 * Node test for the generateAssessment orchestration (runAssessment in
 * functions/teacherTools/generateAssessment.js). The schema, prompt and
 * quality-check sub-pieces have their own tests; this covers the wiring
 * between them, which was previously untested end-to-end:
 *
 *   1. callClaude throws → the aiGenerations doc flips to 'failed', the
 *      teacher's quota is refunded, and the original error is rethrown —
 *      including when the refund itself fails (best-effort must never mask
 *      the real error).
 *   2. Invalid model output → status 'flagged', a review warning is returned,
 *      and NO refund happens (the teacher still got a paper).
 *   3. Valid output → status 'complete' with the validated paper.
 *   4. Master-Bank-sourced questions are merged into the returned sections
 *      and reported in the sourcing summary.
 *
 * Plain `node` script (repo convention). firebase-admin, firebase-functions,
 * the Anthropic client and the Firestore-backed helpers are stubbed via
 * Module._load before the module under test loads (same pattern as
 * usageMeter.test.js); assessmentSchema / assessmentQualityCheck /
 * masterBankSourcingCore / assessmentPromptV9 load for real.
 *
 * Constraint of that pattern: the stubs must be installed BEFORE the first
 * require of generateAssessment.js (Node caches the module with whatever its
 * dependencies resolved to at that moment), and the test must never
 * re-require it after restoring Module._load.
 *
 * Run: node functions/teacherTools/generateAssessment.test.js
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

// ── In-memory aiGenerations store ────────────────────────────────────────
const SERVER_TS = Symbol("serverTimestamp");
let genDocs = {}; // id -> merged doc data
let genSeq = 0;
// Controls the stubbed classifySubjectForGrade (combination validation).
let classifyResult = "unknown";
// Curriculum coverage for the grade+subject under test. `count: 0` is what
// triggers the refusal to generate.
const COVERED = {
  topics: ["Fractions", "Decimals"],
  outcomesByTopic: {Fractions: ["Add fractions with the same denominator"]},
  competencies: ["Number sense"],
  count: 2,
};
let coverageResult = COVERED;

// Every topicMisconceptions document the harvest wrote (§3.3), by doc id. The
// store starts empty, which is the realistic first-paper-on-a-topic state and
// exercises the "nothing known, say nothing in the prompt" path.
let misconceptionDocs = {};

const firestoreFn = () => ({
  // getAll is how the misconception store reads several topics at once. Nothing
  // is seeded, so every snapshot is a miss.
  getAll: async (...refs) => refs.map((ref) => ({
    exists: ref.id in misconceptionDocs,
    id: ref.id,
    data: () => misconceptionDocs[ref.id],
  })),
  // The harvest runs in a transaction per topic. The fake just executes the body
  // against the same in-memory store — real transaction semantics are not what
  // this test is about.
  runTransaction: async (fn) => fn({
    get: async (ref) => ({
      exists: ref.id in misconceptionDocs,
      data: () => misconceptionDocs[ref.id],
    }),
    set: (ref, data) => {
      misconceptionDocs[ref.id] = {...(misconceptionDocs[ref.id] || {}), ...data};
    },
  }),
  collection: (name) => {
    // assessmentBands is READ (never written) to resolve the band governing the
    // paper's level. An empty collection is the realistic pre-seed state, and
    // exercises the fallback to the published defaults.
    if (name === "assessmentBands") {
      return {get: async () => ({forEach: () => {}})};
    }
    // topicMisconceptions is read before generating and written after, so the
    // NEXT paper on these topics has real learner errors to build distractors
    // from. Doc refs only need an id here; reads/writes go through getAll and
    // runTransaction above.
    if (name === "topicMisconceptions") {
      return {doc: (id) => ({id})};
    }
    assert.strictEqual(name, "aiGenerations", "only aiGenerations is written");
    return {
      doc: (suppliedId) => {
        const id = suppliedId || `gen_${++genSeq}`;
        return {
          id,
          set: async (data) => {
            genDocs[id] = {...data};
          },
          update: async (data) => {
            genDocs[id] = {...(genDocs[id] || {}), ...data};
          },
          get: async () => ({
            exists: id in genDocs,
            data: () => genDocs[id],
          }),
        };
      },
    };
  },
});
firestoreFn.FieldValue = {
  serverTimestamp: () => SERVER_TS,
  increment: (n) => ({__inc: n}),
};

// ── Controllable stubs ───────────────────────────────────────────────────
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

let budgetRefuses = false;
const calls = {held: [], claude: [], refund: [], meter: [], sourced: [], reserve: [], complete: [], fail: []};
let claudeImpl = async () => {
  throw new Error("claudeImpl not set");
};
let refundImpl = async () => {};
let sourcedImpl = async () => ({questions: [], fromBank: 0, marks: 0, scanned: 0});

// ── Fake aiOperations service (in-memory, keyed by idempotencyKey) ─────────
// A deliberately simplified stand-in for functions/aiOperations.js — real
// reservation-transaction semantics (concurrency, fingerprint mismatch,
// retry backoff) are covered by aiOperations.test.js. This fake only needs
// to prove that generateAssessment.js WIRES the service correctly: reserve
// before the provider call, resume a completed key without re-calling
// Claude, refuse a terminally-failed key, and settle on success/flagged.
let opStore = new Map();
const reserveImpl = async ({uid, idempotencyKey, operationType, fingerprintInput}) => {
  calls.reserve.push({uid, idempotencyKey, operationType, fingerprintInput});
  const existing = opStore.get(idempotencyKey);
  if (!existing) {
    const record = {userId: uid, status: "processing", resultDocumentId: null, errorMessage: null, errorCode: null};
    opStore.set(idempotencyKey, record);
    return {status: "created", operation: record};
  }
  if (existing.status === "completed") return {status: "completed", operation: existing};
  if (existing.status === "failed") return {status: "failed", operation: existing};
  return {status: "processing", operation: existing};
};
const completeImpl = async ({idempotencyKey, resultDocumentId, usageCharged}) => {
  calls.complete.push({idempotencyKey, resultDocumentId, usageCharged});
  const rec = opStore.get(idempotencyKey);
  if (rec) {
    rec.status = "completed";
    rec.resultDocumentId = resultDocumentId;
  }
};
const failImpl = async ({idempotencyKey, err, usageCharged}) => {
  calls.fail.push({idempotencyKey, err, usageCharged});
  const rec = opStore.get(idempotencyKey);
  if (rec) {
    rec.status = "failed";
    rec.errorMessage = String((err && err.message) || err);
    rec.errorCode = "PROVIDER_ERROR";
  }
};
// Max plan so the general-behaviour tests run unclamped; the free-preview
// clamps get their own dedicated block at the end of the suite (flip
// USAGE.plan to "free" there and restore it after).
const USAGE = {plan: "max", used: 1, period: "202607"};

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-admin") return {firestore: firestoreFn};
  if (request.startsWith("firebase-admin/")) return modularAdminModules({firestore: firestoreFn})[request];
  if (request === "firebase-functions/v2/https") {
    return {HttpsError, onCall: (opts, handler) => handler};
  }
  if (request === "../aiService") {
    return {
      getAnthropicApiKey: () => "test-key",
      getUserRole: async () => "teacher",
      isStaffRole: () => true,
    };
  }
  if (request === "./anthropicClient") {
    return {
      holdBudgetForAll: async (wanted) => {
        calls.held.push(wanted);
        if (budgetRefuses) {
          throw new HttpsError("resource-exhausted", "The AI is resting until 1 January.");
        }
        return wanted.map((w, i) => ({allowed: true, reservation: {id: `hold-${i}`}}));
      },
      callClaude: (apiKey, opts) => {
        calls.claude.push({apiKey, opts});
        return claudeImpl(apiKey, opts);
      },
    };
  }
  if (request === "./cbcKnowledge") {
    return {
      resolveCbcContext: async () => ({
        contextBlock: "CBC CONTEXT",
        kbMatch: true,
        kbWarning: null,
        kbVersion: "kb-test",
      }),
      getActiveKbVersion: async () => "kb-test",
      // Controllable per assertion via `classifyResult`; defaults to the
      // fail-open "unknown" so the existing valid-input runs are untouched.
      classifySubjectForGrade: () => classifyResult,
      // What the verified curriculum carries for this grade+subject. Controlled
      // per assertion via `coverageResult` so the "no approved syllabus content"
      // refusal (§3.5) can be exercised; defaults to a covered subject so the
      // existing runs are untouched.
      resolveGradeSubjectCoverage: async () => {
        if (coverageResult instanceof Error) throw coverageResult;
        return coverageResult;
      },
    };
  }
  if (request === "./usageMeter") {
    return {
      assertAndIncrement: async (uid, tool) => {
        calls.meter.push({uid, tool});
        return {...USAGE};
      },
      refundGeneration: async (uid, usage, tool) => {
        calls.refund.push({uid, usage, tool});
        return refundImpl(uid, usage, tool);
      },
    };
  }
  if (request === "../aiOperations") {
    return {
      // Mirrors the real requireAndReserveAiOperation. It is a mirror, not a
      // proof — the real helper is proved in functions/aiOperations.test.js.
      requireAndReserveAiOperation: ({idempotencyKey, userId, operationType, inputFingerprint}) => {
        if (!isValidIdempotencyKey(idempotencyKey)) {
          throw new HttpsError("invalid-argument",
              "This request is missing a valid idempotency key.",
              {code: "IDEMPOTENCY_KEY_REQUIRED", retryable: false});
        }
        return Promise.resolve(reserveImpl({
          uid: userId, idempotencyKey, operationType, fingerprintInput: inputFingerprint,
        })).then((reservation) => {
          if (reservation.status === "failed") {
            throw new HttpsError("failed-precondition",
                reservation.operation.errorMessage ||
                  "This request already failed and cannot be retried automatically.",
                {code: reservation.operation.errorCode, retryable: false});
          }
          if (reservation.status === "cancelled") {
            throw new HttpsError("cancelled", "This request was cancelled.");
          }
          return reservation;
        });
      },
      reserveAiOperation: (args) => reserveImpl(args),
      completeAiOperation: (args) => completeImpl(args),
      failAiOperation: (args) => failImpl(args),
    };
  }
  if (request === "./masterBankSourcing") {
    return {
      sourceAssessmentFromBank: async (params) => {
        calls.sourced.push(params);
        return sourcedImpl(params);
      },
    };
  }
  if (request === "./assessmentFormats") {
    // Real module (ASSESSMENT_TYPES, normalizeQuestionTypes, type labels are
    // load-bearing), with only the Firestore-backed format resolver stubbed.
    const real = origLoad.call(this, request, ...rest);
    return {
      ...real,
      resolveAssessmentFormatContext: async () => ({
        formatBlock: "",
        formatProfileId: null,
        formatSource: "none",
      }),
    };
  }
  return origLoad.call(this, request, ...rest);
};

const {runAssessment} = require("./generateAssessment");

// ── Fixtures ─────────────────────────────────────────────────────────────
const INPUTS = {
  grade: "G7",
  subject: "mathematics",
  topic: "Fractions",
  totalMarks: 20,
  durationMinutes: 40,
  assessmentType: "topic_test",
};

function validPaper() {
  return {
    header: {
      title: "Fractions Topic Test",
      grade: "G7",
      subject: "Mathematics",
      topic: "Fractions",
      durationMinutes: 40,
      totalMarks: 4,
      instructions: "Answer ALL questions.",
    },
    sections: [{
      title: "Multiple choice",
      instructions: "Circle the correct answer.",
      questions: [
        {
          type: "multiple_choice",
          prompt: "What is 1/2 + 1/4?",
          options: ["3/4", "1/2", "2/6", "1/8"],
          marks: 2,
          answer: "3/4",
          markingGuide: "2 marks for 3/4.",
        },
        {
          type: "short_answer",
          prompt: "Write 0.5 as a fraction in its simplest form.",
          marks: 2,
          answer: "1/2",
          markingGuide: "2 marks for 1/2.",
        },
      ],
    }],
    markingScheme: {notes: "Standard marking."},
  };
}

// Every test call site shares one fixed, valid idempotency key — reset()
// clears the fake operation store between tests, and each test's own
// aiGenerations doc id is deterministically THIS key (generateAssessment.js
// now uses `.doc(idempotencyKey)` — see the "deterministic result ids"
// comment in generateAssessment.js).
const IDK = "11111111-1111-4111-8111-111111111111";
// A SECOND valid key, not a mutation of the first. `${IDK}-2` used to work
// because the reservation stub never validated the key; the canonical helper
// does, and a UUID with a suffix is not a UUID.
const IDK2 = "33333333-3333-4333-8333-333333333333";

function reset() {
  coverageResult = COVERED;
  misconceptionDocs = {};
  genDocs = {};
  genSeq = 0;
  calls.claude.length = 0;
  calls.held.length = 0;
  calls.refund.length = 0;
  calls.meter.length = 0;
  calls.sourced.length = 0;
  calls.reserve.length = 0;
  calls.complete.length = 0;
  calls.fail.length = 0;
  opStore = new Map();
  refundImpl = async () => {};
  sourcedImpl = async () => ({questions: [], fromBank: 0, marks: 0, scanned: 0});
  classifyResult = "unknown";
}

async function caught(promise) {
  try {
    await promise;
    return null;
  } catch (err) {
    return err;
  }
}

(async () => {
  console.log("runAssessment — input validation");
  reset();
  const eBad = await caught(runAssessment({
    uid: "t1", rawInputs: {...INPUTS, grade: "G99"}, apiKey: "k", idempotencyKey: IDK,
  }));
  ok("invalid grade throws invalid-argument", eBad instanceof HttpsError && eBad.code === "invalid-argument");
  ok("invalid input never reaches the usage meter", calls.meter.length === 0);
  ok("invalid input never reaches the idempotency reservation", calls.reserve.length === 0);
  ok("invalid input writes no aiGenerations doc", Object.keys(genDocs).length === 0);

  // Defensive validation (the fix for the "Examination silently generates as
  // Mock Examination" bug): an unrecognised assessmentType must be REJECTED,
  // never silently coerced to a different type.
  reset();
  const eBadType = await caught(runAssessment({
    uid: "t1", rawInputs: {...INPUTS, assessmentType: "not_a_real_type"}, apiKey: "k", idempotencyKey: IDK,
  }));
  ok("unsupported assessmentType throws invalid-argument",
    eBadType instanceof HttpsError && eBadType.code === "invalid-argument");
  ok("the rejection names the bad value", String(eBadType.message).includes("not_a_real_type"));
  ok("an unsupported assessmentType never reaches the usage meter", calls.meter.length === 0);

  // Regression: every examination-category type must reach the saved
  // aiGenerations doc UNCHANGED — none of them collapse to 'mock_exam'.
  for (const type of ["mock_exam", "examination", "final_exam"]) {
    reset();
    claudeImpl = async () => validPaper();
    await runAssessment({uid: "t1", rawInputs: {...INPUTS, assessmentType: type}, apiKey: "k", idempotencyKey: IDK});
    ok(`assessmentType "${type}" is persisted unchanged`,
      genDocs[IDK] && genDocs[IDK].inputs.assessmentType === type);
  }

  console.log("\nrunAssessment — AI failure → failed + refund + rethrow");
  reset();
  claudeImpl = async () => {
    throw new Error("anthropic exploded");
  };
  const eFail = await caught(runAssessment({uid: "t1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK}));
  ok("the original error is rethrown", eFail && eFail.message === "anthropic exploded");
  ok("the generation doc flips to failed", genDocs[IDK] && genDocs[IDK].status === "failed");
  ok("the failure message is persisted", String(genDocs[IDK].errorMessage).includes("anthropic exploded"));
  ok("the quota is refunded once", calls.refund.length === 1);
  ok("refund carries uid + usage + tool", calls.refund[0].uid === "t1" &&
    calls.refund[0].tool === "assessment" && calls.refund[0].usage.period === USAGE.period);
  ok("the operation record is marked failed", calls.fail.length === 1 && calls.fail[0].idempotencyKey === IDK);

  // The refund is best-effort: a refund failure must be swallowed (and logged)
  // so the ORIGINAL generation error is what the caller sees.
  reset();
  claudeImpl = async () => {
    throw new Error("anthropic exploded");
  };
  refundImpl = async () => {
    throw new Error("refund also exploded");
  };
  const origErr = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.map(String).join(" "));
  const eBoth = await caught(runAssessment({uid: "t1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK}));
  console.error = origErr;
  ok("a failing refund does not mask the generation error",
      eBoth && eBoth.message === "anthropic exploded");
  ok("the failed refund is logged for tracing",
      logged.some((line) => line.includes("refund failed")));

  console.log("\nrunAssessment — invalid output → flagged, NO refund");
  reset();
  claudeImpl = async () => ({
    parsed: {header: {}, sections: []}, // no title/grade/subject/topic, no questions
    text: "{}",
    usage: {inputTokens: 10, outputTokens: 20},
    model: "claude-test",
  });
  const flagged = await runAssessment({uid: "t2", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
  ok("invalid output resolves (no throw)", Boolean(flagged && flagged.generationId));
  ok("the generation doc is flagged", genDocs[IDK].status === "flagged");
  ok("schema errors are persisted", String(genDocs[IDK].errorMessage).startsWith("Schema errors:"));
  ok("a review warning is returned to the studio",
      String(flagged.warning).includes("incomplete"));
  ok("NO refund on flagged (the teacher still got a paper)", calls.refund.length === 0);
  ok("a flagged paper still completes the operation record (billed once, not retried)",
      calls.complete.length === 1 && calls.complete[0].idempotencyKey === IDK);

  console.log("\nrunAssessment — valid output → complete");
  reset();
  claudeImpl = async () => ({
    parsed: validPaper(),
    text: JSON.stringify(validPaper()),
    usage: {inputTokens: 100, outputTokens: 500},
    model: "claude-test",
  });
  const done = await runAssessment({uid: "t3", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
  ok("returns the validated assessment", done.assessment &&
    done.assessment.header.title === "Fractions Topic Test");
  ok("the generation doc completes", genDocs[IDK].status === "complete");
  ok("token usage + cost are persisted", genDocs[IDK].tokensIn === 100 &&
    genDocs[IDK].tokensOut === 500 && genDocs[IDK].costUsdCents > 0);
  ok("sourcing summary reports a pure-AI paper", done.sourcing.fromBank === 0 &&
    done.sourcing.generated === 2 && done.sourcing.aiCalled === true);
  ok("no refund on success", calls.refund.length === 0);
  // The reply gave its multiple choice question 2 marks and the written one 2.
  ok("marks are recomputed from the questions, with 1 for multiple choice",
      done.assessment.header.totalMarks === 3);
  ok("the operation is reserved exactly once", calls.reserve.length === 1);
  ok("the operation completes with the aiGenerations doc id + one usage charge",
      calls.complete.length === 1 && calls.complete[0].resultDocumentId === IDK &&
      calls.complete[0].usageCharged === 1);
  // Validation framework wiring (Prompt 14 §31/§35): a clean paper records a
  // "validated" acceptance status and a version-provenance quadruple.
  ok("a clean paper is marked acceptanceStatus 'validated'",
      genDocs[IDK].acceptanceStatus === "validated");
  ok("provenance stamps the prompt/schema/validator quadruple",
      genDocs[IDK].provenance && genDocs[IDK].provenance.promptVersion &&
      genDocs[IDK].provenance.schemaVersion && genDocs[IDK].provenance.validatorVersion);
  ok("no curriculum issues on a matching paper",
      Array.isArray(genDocs[IDK].curriculumIssues) && genDocs[IDK].curriculumIssues.length === 0);

  // Curriculum guard (§7–9): a valid-SHAPE paper that echoes the WRONG grade is
  // flagged for review, never saved as a clean "complete" — defence in depth
  // against a response that contradicts the teacher's selected context.
  console.log("\nrunAssessment — wrong-curriculum response → flagged by the guard");
  reset();
  claudeImpl = async () => {
    const wrong = validPaper();
    wrong.header.grade = "G3"; // teacher asked for G7
    return {parsed: wrong, text: "{}", usage: {inputTokens: 10, outputTokens: 20}, model: "claude-test"};
  };
  const guarded = await runAssessment({uid: "t9", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
  ok("wrong-grade response resolves (no throw)", Boolean(guarded && guarded.generationId));
  ok("wrong-grade response is flagged, not completed", genDocs[IDK].status === "flagged");
  ok("the flag names the curriculum mismatch",
      String(genDocs[IDK].errorMessage).includes("Curriculum mismatch"));
  ok("acceptanceStatus is 'rejected' for a curriculum mismatch (non-repairable)",
      genDocs[IDK].acceptanceStatus === "rejected");
  ok("the curriculum issue is recorded with a GRADE_MISMATCH code",
      genDocs[IDK].curriculumIssues.some((i) => i.code === "GRADE_MISMATCH"));
  ok("a guard-flagged paper still bills once, never refunds", calls.refund.length === 0 && calls.complete.length === 1);

  console.log("\nrunAssessment — Master Bank questions are merged + reported");
  reset();
  sourcedImpl = async () => ({
    questions: [
      {type: "multiple_choice", prompt: "Bank Q1", options: ["a", "b", "c", "d"],
        answer: "a", markingGuide: "1 mark", marks: 2},
      {type: "true_false", prompt: "Bank Q2", options: ["True", "False"],
        answer: "True", markingGuide: "1 mark", marks: 2},
      {type: "multiple_choice", prompt: "Bank Q3", options: ["e", "f", "g", "h"],
        answer: "e", markingGuide: "1 mark", marks: 2},
      // The plan has two multiple-choice slots, taken by Bank Q1 and Q3.
      {type: "multiple_choice", prompt: "Bank Q4", options: ["i", "j", "k", "l"],
        answer: "i", markingGuide: "1 mark", marks: 2},
    ],
    topics: ["Fractions", "Fractions", "Fractions", "Fractions"],
    fromBank: 4,
    marks: 8,
    scanned: 40,
  });
  claudeImpl = async () => ({
    parsed: validPaper(),
    text: "",
    usage: {inputTokens: 100, outputTokens: 500},
    model: "claude-test",
  });
  const mixed = await runAssessment({uid: "t4", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
  const prompts = mixed.assessment.sections
      .flatMap((s) => s.questions).map((q) => q.prompt);
  ok("bank questions land in the paper", prompts.includes("Bank Q1") && prompts.includes("Bank Q2"));
  ok("AI questions are still present", prompts.includes("What is 1/2 + 1/4?"));
  ok("sourcing summary counts the bank share", mixed.sourcing.fromBank === 3 &&
    mixed.sourcing.marks === 3 && mixed.sourcing.scanned === 40);
  ok("generated count excludes the bank questions",
      mixed.sourcing.generated === prompts.length - 3);
  ok("a bank question with no slot in the plan is not added on top",
      !prompts.includes("Bank Q4"));
  const mixedPrompt = calls.claude[0].opts.messages[0].content;
  ok("the model is asked for the rest of the plan only, not the whole paper",
      mixedPrompt.includes("Total: 8 questions, 17 marks") &&
    genDocs[IDK].blueprint.totalMarks === 20);
  ok("the bank share shrinks the AI marks budget",
      calls.sourced[0].marksBudget === 10); // 50% of the 20 requested marks
  ok("questions are renumbered globally across the merge",
      mixed.assessment.sections.flatMap((s) => s.questions)
          .every((q, i) => q.number === i + 1));

  // Opting out of smart sourcing must skip the bank entirely.
  reset();
  claudeImpl = async () => ({
    parsed: validPaper(), text: "",
    usage: {inputTokens: 1, outputTokens: 1}, model: "claude-test",
  });
  await runAssessment({uid: "t5", rawInputs: {...INPUTS, useQuestionBank: false}, apiKey: "k", idempotencyKey: IDK});
  ok("useQuestionBank:false never queries the bank", calls.sourced.length === 0);

  // ── Free preview (§12–13): marks clamp + hard 5-question cap ─────────
  console.log("\nrunAssessment — free-preview clamps");
  reset();
  USAGE.plan = "free";
  const bigQ = (n) => ({
    type: "short_answer", prompt: `Preview Q${n}`, marks: 2,
    answer: `A${n}`, markingGuide: "2 marks.",
  });
  claudeImpl = async () => ({
    // Model overshoots the preview: 8 questions across two sections.
    parsed: {
      header: {...validPaper().header, totalMarks: 16},
      sections: [
        {title: "A", instructions: "Answer.",
          questions: [bigQ(1), bigQ(2), bigQ(3), bigQ(4), bigQ(5), bigQ(6)]},
        {title: "B", instructions: "Answer.", questions: [bigQ(7), bigQ(8)]},
      ],
    },
    text: "",
    usage: {inputTokens: 100, outputTokens: 500},
    model: "claude-test",
  });
  const freeRun = await runAssessment(
      {uid: "t6", rawInputs: {...INPUTS, useQuestionBank: false}, apiKey: "k", idempotencyKey: IDK});
  const freeQs = freeRun.assessment.sections.flatMap((s) => s.questions);
  ok("free preview never returns more than 5 questions", freeQs.length === 5);
  ok("free preview drops emptied sections",
      freeRun.assessment.sections.length === 1);
  ok("free preview restamps header marks from kept questions",
      freeRun.assessment.header.totalMarks === 10);
  ok("free preview marker is returned to the studio",
      freeRun.preview && freeRun.preview.maxQuestions === 5 &&
      freeRun.preview.truncated === true);
  ok("paid runs carry no preview marker", mixed.preview === null);
  ok("a free preview plans no more questions than it keeps",
      /Total: 5 questions/.test(calls.claude[0].opts.messages[0].content));
  USAGE.plan = "max";

  // ── A long paper is written in parts ────────────────────────────────────
  console.log("\nrunAssessment — 40 multiple choice questions come back whole");
  reset();
  claudeImpl = async (_key, {messages, maxTokens}) => {
    const text = messages[0].content;
    const slots = [...text.matchAll(/^ {2}Q(\d+) · .*sub-topic: ([^·\n]+)/gm)];
    return {
      parsed: {
        header: {...validPaper().header, totalMarks: slots.length},
        sections: [{title: "SECTION A", instructions: "Answer ALL.", questions: slots.map((m) => ({
          type: "multiple_choice", prompt: `${m[2].trim()} question ${m[1]} of ${maxTokens}`,
          // The reply still says 2 marks; the paper must not.
          marks: 2, options: ["a", "b", "c", "d"], answer: "a", markingGuide: "a",
          topic: "Fractions", bloomLevel: "remember", difficulty: "recall",
          activityType: "multiple_choice", learningOutcome: "",
        }))}],
      },
      text: "", usage: {inputTokens: 100, outputTokens: 500}, model: "claude-test",
    };
  };
  const longRun = await runAssessment({
    uid: "t10", apiKey: "k", idempotencyKey: IDK,
    rawInputs: {...INPUTS, grade: "G7", totalMarks: 40, questionTypes: ["multiple_choice"],
      requestedBandTypes: ["multiple_choice"], subtopic: "Adding; Subtracting; Comparing",
      useQuestionBank: false},
  });
  const longQs = longRun.assessment.sections.flatMap((s) => s.questions);
  ok("a 40 mark multiple choice paper has 40 questions", longQs.length === 40);
  ok("…each worth 1 mark, and 40 in the header", longQs.every((q) => q.marks === 1) &&
    longRun.assessment.header.totalMarks === 40);
  ok("…written by two calls, charged to the teacher once",
      calls.claude.length === 2 && calls.meter.length === 1);
  ok("…with no part so long that its reply is cut off",
      calls.claude.every((c) => /Total: (1[5-9]|2[0-4]) questions/.test(c.opts.messages[0].content) &&
        c.opts.maxTokens >= 15000));
  ok("…each told it is a part and what the other covers",
      /PART 1 OF 2/.test(calls.claude[0].opts.messages[0].content) &&
      /PART 2 OF 2/.test(calls.claude[1].opts.messages[0].content));
  ok("…in the order of the plan, sub-topics taking turns",
      ["Adding", "Subtracting", "Comparing", "Adding"]
          .every((t, i) => longQs[i].prompt.startsWith(t)));
  ok("…with the money for both parts held before either is written",
      calls.held.length === 1 && calls.held[0].length === 2 &&
      calls.claude.every((c, i) => c.opts.budgetHold.reservation.id === `hold-${i}` &&
        c.opts.maxTokens === calls.held[0][i].maxTokens));
  ok("…in one section, and both calls' cost is counted",
      longRun.assessment.sections.length === 1 && genDocs[IDK].tokensOut === 1000);

  // ── No question is asked twice ──────────────────────────────────────────
  console.log("\nrunAssessment — a question asked twice is written again");
  const writeParts = claudeImpl;
  const askRadio = (wording) => ({prompt: wording, answer: "sound energy",
    options: ["sound energy", "light energy", "heat energy", "kinetic energy"]});
  const withRadioTwice = (rewrite) => async (key, opts) => {
    if (opts.toolName === "emit_replacements") return rewrite(opts);
    const reply = await writeParts(key, opts);
    const second = /PART 2 OF 2/.test(opts.messages[0].content);
    reply.parsed.header.instructions = `There are ${reply.parsed.sections[0].questions.length} ` +
      "questions in this paper. Answer ALL of them.";
    Object.assign(reply.parsed.sections[0].questions[3], askRadio(second ?
      "A radio converts electrical energy into …" :
      "When Mutinta switches on a radio, electrical energy is converted into …"));
    return reply;
  };
  const longInputs = {...INPUTS, grade: "G7", totalMarks: 40, questionTypes: ["multiple_choice"],
    requestedBandTypes: ["multiple_choice"], subtopic: "Adding; Subtracting; Comparing",
    useQuestionBank: false};
  reset();
  claudeImpl = withRadioTwice(async () => ({
    parsed: {questions: [{replaces: 1, prompt: "Which energy does a stretched rubber band store?",
      options: ["Sound", "Elastic potential energy", "Light", "Heat"],
      answer: "Elastic potential energy", markingGuide: "Elastic"}]},
    usage: {inputTokens: 10, outputTokens: 50}, model: "claude-test",
  }));
  const noTwins = await runAssessment({uid: "t12", apiKey: "k", idempotencyKey: IDK, rawInputs: longInputs});
  const twinQs = noTwins.assessment.sections.flatMap((s) => s.questions);
  ok("the radio is asked about once, in a paper that still has 40 questions of 1 mark",
      twinQs.length === 40 && twinQs.filter((q) => /radio/.test(q.prompt)).length === 1 &&
      twinQs.some((q) => /rubber band/.test(q.prompt)) && twinQs.every((q) => q.marks === 1));
  ok("…with one small extra call, counted in the cost, and no second charge",
      calls.claude.length === 3 && calls.claude[2].opts.maxTokens < 3000 &&
      calls.meter.length === 1 && genDocs[IDK].tokensOut === 1050);
  ok("…and nothing left to warn about", noTwins.quality.checks.noDuplicates.ok);
  ok("the cover counts the whole paper, not one part",
      /There are 40 questions in this paper/.test(noTwins.assessment.header.instructions));

  reset();
  claudeImpl = withRadioTwice(async () => {
    throw new HttpsError("resource-exhausted", "The AI is resting until 1 January.");
  });
  const twins = await runAssessment({uid: "t13", apiKey: "k", idempotencyKey: IDK, rawInputs: longInputs});
  ok("when no new one can be written the teacher still gets the whole paper",
      twins.assessment.sections.flatMap((s) => s.questions).length === 40 && calls.refund.length === 0);
  ok("…and is told which two are alike",
      twins.quality.warnings.some((w) => /^Questions \d+ and \d+ ask nearly the same thing/.test(w)));

  // Near the month's limit the paper is refused whole: no part is paid for.
  reset();
  budgetRefuses = true;
  const overLimit = await runAssessment({
    uid: "t11", apiKey: "k", idempotencyKey: IDK,
    rawInputs: {...INPUTS, grade: "G7", totalMarks: 40, questionTypes: ["multiple_choice"],
      requestedBandTypes: ["multiple_choice"], useQuestionBank: false},
  }).catch((err) => err);
  budgetRefuses = false;
  ok("a long paper the month's limit cannot cover starts no part at all",
      overLimit.code === "resource-exhausted" && calls.claude.length === 0);
  ok("…and the teacher's credit is given back", calls.refund.length === 1);

  // ── Idempotency wiring (request-locking / duplicate-billing initiative) ──
  console.log("\nrunAssessment — idempotency: resume, block-duplicate, refuse-retry");

  // A second call with the SAME idempotencyKey after the first has already
  // completed must resume the existing result WITHOUT calling Claude again
  // or charging usage again.
  reset();
  claudeImpl = async () => ({
    parsed: validPaper(), text: "", usage: {inputTokens: 10, outputTokens: 10}, model: "claude-test",
  });
  const first = await runAssessment({uid: "t7", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
  ok("first call reaches the provider", calls.claude.length === 1);
  ok("first call charges usage once", calls.meter.length === 1);
  const resumed = await runAssessment({uid: "t7", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
  ok("a duplicate call with a completed key does NOT call the provider again", calls.claude.length === 1);
  ok("a duplicate call with a completed key does NOT charge usage again", calls.meter.length === 1);
  ok("a duplicate call does NOT write a second aiGenerations doc",
      Object.keys(genDocs).length === 1);
  ok("the resumed response is marked resumed", resumed.resumed === true);
  ok("the resumed response returns the SAME assessment", resumed.assessment &&
      resumed.assessment.header.title === first.assessment.header.title);
  ok("the resumed response carries the same generationId", resumed.generationId === first.generationId);

  // Two calls with the same key fired without waiting for the first to
  // settle: the second must see "processing" and must not call the provider
  // a second time (real cross-request/cross-tab concurrency is covered by
  // aiOperations.test.js's transaction test — this proves generateAssessment
  // ACTS on that "processing" status correctly rather than plowing ahead).
  reset();
  claudeImpl = async () => ({
    parsed: validPaper(), text: "", usage: {inputTokens: 10, outputTokens: 10}, model: "claude-test",
  });
  const [raceA, raceB] = await Promise.all([
    runAssessment({uid: "t8", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK}),
    runAssessment({uid: "t8", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK}),
  ]);
  ok("only one of the two racing calls reaches the provider", calls.claude.length === 1);
  ok("only one of the two racing calls charges usage", calls.meter.length === 1);
  const raceOutcomes = [raceA, raceB].map((r) => (r.status === "processing" ? "processing" : "assessment"));
  ok("one racer gets the assessment, the other gets a processing status",
      raceOutcomes.sort().join(",") === "assessment,processing");

  // A key that already failed terminally must not be retried automatically.
  reset();
  claudeImpl = async () => {
    throw new Error("anthropic exploded");
  };
  await caught(runAssessment({uid: "t9", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK}));
  ok("the first attempt reached the provider", calls.claude.length === 1);
  const eRetry = await caught(runAssessment({uid: "t9", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK}));
  ok("a duplicate call after a terminal failure is rejected, not retried",
      eRetry instanceof HttpsError && eRetry.code === "failed-precondition");
  ok("the provider is NOT called again for an already-failed key", calls.claude.length === 1);

  // ── Combination validation: curriculum + level + subject ─────────────
  console.log("\nvalidateInputs — curriculum/level/subject combination");
  reset();
  const {validateInputs, gradeLabelFor, subjectLabelFor} =
    require("./generateAssessment");
  // Fail-open: an unverified pair (classify → 'unknown') passes through so
  // valid teaching combos without a digitised syllabus are never blocked.
  classifyResult = "unknown";
  ok("unknown combination is allowed (fail-open)",
      validateInputs({grade: "G5", subject: "integrated_science", topic: "x",
        framework: "2023"}).length === 0);
  // A definitively-invalid CBC pair is rejected with the exact guidance.
  classifyResult = "not_in_grade";
  const comboErrs = validateInputs({grade: "G10", subject: "integrated_science",
    topic: "x", framework: "2023"});
  ok("invalid CBC combination is rejected", comboErrs.some((e) =>
    e.includes("is not available for") &&
    e.includes("valid curriculum, level and subject combination")));
  ok("rejection names the subject + level (Form, not Grade)",
      comboErrs.some((e) =>
        e.startsWith("Integrated Science is not available for Form 3")));
  // The 2013 framework has no authoritative CBC map — never blocked on combo.
  ok("previous-curriculum combos are not blocked by the CBC check",
      validateInputs({grade: "G10", subject: "integrated_science", topic: "x",
        framework: "2013"}).length === 0);
  // Label helpers: a Form is never relabelled a Grade.
  ok("gradeLabelFor keeps forms as forms",
      gradeLabelFor("G8") === "Form 1" && gradeLabelFor("G4") === "Grade 4");
  // The two ECE age bands are Nursery and Reception (the ladder in
  // src/config/educationLevels.js). Retired spellings still label as Nursery so
  // an old record reads sensibly rather than showing a raw code.
  ok("gradeLabelFor maps ECE bands",
      gradeLabelFor("ECE_N") === "Nursery" &&
      gradeLabelFor("ECE_R") === "Reception" &&
      gradeLabelFor("ECE_B") === "Nursery" &&
      gradeLabelFor("ECE") === "Nursery");
  ok("subjectLabelFor humanises keys",
      subjectLabelFor("integrated_science") === "Integrated Science");
  classifyResult = "unknown";

  // ── Assessment bands (Phase 2) ─────────────────────────────────────────
  // The band governing the paper's level must reach the model, and must be a
  // CEILING the client cannot lift: the picker already filters its chips, but
  // a stale or hostile client asking Nursery for an essay must not get one.
  reset();
  claudeImpl = async () => validPaper();
  await runAssessment({
    uid: "t1",
    rawInputs: {...INPUTS, grade: "ECE_N", subject: "numeracy", questionTypes: ["essay", "counting"]},
    apiKey: "k",
    idempotencyKey: IDK,
  });
  const ecePrompt = calls.claude[0].opts.messages[0].content;
  ok("the band's rules reach the prompt",
      ecePrompt.includes("BAND RULES") && ecePrompt.includes("Nursery"));
  ok("Early Childhood is told the learner cannot be assumed to read",
      ecePrompt.includes("CANNOT be assumed to read"));
  ok("a type the band forbids is dropped before the model sees it",
      !/ALLOWED QUESTION TYPES[^\n]*essay/.test(ecePrompt));
  // "counting" is a TASK; structurally it is a short-answer question. The
  // directive names the task, the schema line names the structure — the model
  // needs both to write a counting item rather than a sentence to read.
  ok("a task the band permits is named in its own words",
      /PERMITTED TASKS[^\n]*counting/.test(ecePrompt));
  ok("the task is structured as something the schema can validate",
      /ALLOWED QUESTION TYPES[^\n]*short answer/.test(ecePrompt));
  ok("no early-years task leaks out as a raw schema type",
      !/"type"\s*:\s*"counting"/.test(ecePrompt));
  // Early years (2026-12): the figures those papers are made of, and the oral
  // item contract, reach an early-childhood prompt — and ONLY that one.
  ok("an early-years paper is told about the early-years figures",
      ecePrompt.includes("EARLY YEARS FIGURES") && ecePrompt.includes("early_trace_text") &&
      ecePrompt.includes("early_picture_sum"));
  ok("an early-years paper is told how to write an oral item",
      ecePrompt.includes("ORAL ITEMS") && ecePrompt.includes("teacherScript"));
  reset();
  claudeImpl = async () => validPaper();
  await runAssessment({uid: "t1", rawInputs: {...INPUTS}, apiKey: "k", idempotencyKey: "00000000-0000-4000-8000-0000000000a7"});
  const upperPrompt = calls.claude[0].opts.messages[0].content;
  ok("a primary paper's prompt carries none of it",
      !upperPrompt.includes("EARLY YEARS FIGURES") && !upperPrompt.includes("early_trace_text"));

  // ── Paper terminology (§4.1) ────────────────────────────────────────────
  // The words the paper may use are graded by level, and offering a term to the
  // model is how it reaches the page. So a Nursery paper is told to speak, and
  // is NOT told what a denominator is.
  ok("the level's instruction register reaches the prompt",
      ecePrompt.includes("INSTRUCTION REGISTER") && ecePrompt.includes("Share equally"));
  // Scoped to the block the terminology config controls. A quoted SYLLABUS
  // OUTCOME may legitimately say "denominator" even at a level whose paper must
  // not use the word — the outcome is what the syllabus wrote, and asserting
  // over the whole prompt would be asserting against the curriculum.
  ok("a Nursery paper is never taught fraction vocabulary",
      !ecePrompt.includes("MATHEMATICAL VOCABULARY"));
  ok("and never given examination phrasing",
      !/significant figures|Justify/i.test(ecePrompt));
  ok("our own internal terms are forbidden by name",
      ecePrompt.includes("Never write any of our internal terms")
      && ecePrompt.includes("LaTeX") && ecePrompt.includes("raster fallback"));

  // A senior paper gets its own band, not the early-years one.
  reset();
  claudeImpl = async () => validPaper();
  await runAssessment({
    uid: "t1",
    rawInputs: {...INPUTS, grade: "G11", subject: "mathematics", questionTypes: ["essay"]},
    apiKey: "k",
    idempotencyKey: IDK,
  });
  const seniorPrompt = calls.claude[0].opts.messages[0].content;
  ok("Forms 3-5 get the examination register",
      seniorPrompt.includes("BAND RULES") && seniorPrompt.includes("Form 4"));
  ok("essay survives where the band permits it",
      /ALLOWED QUESTION TYPES[^\n]*essay/.test(seniorPrompt));
  ok("the early-years reading rule is NOT applied to a senior paper",
      !seniorPrompt.includes("CANNOT be assumed to read"));
  // The other end of the terminology ladder: a senior maths paper gets the full
  // vocabulary and the examination register.
  ok("a senior maths paper gets the fraction vocabulary",
      /MATHEMATICAL VOCABULARY[^\n]*numerator[^\n]*denominator/i.test(seniorPrompt));
  ok("…and the examination register, not the spoken one",
      /INSTRUCTION REGISTER: examination register/.test(seniorPrompt)
      && !/Share equally/.test(seniorPrompt));
  ok("CBC's word for crossing a place value is the one it is given",
      /call it "regroup"/.test(seniorPrompt) && !/call it "borrow"/.test(seniorPrompt));

  // The OTHER curriculum gets the other word. The generator passes a framework
  // YEAR, so this is the assertion that proves the year actually reaches the
  // wording rather than falling through to the CBC default.
  reset();
  claudeImpl = async () => validPaper();
  await runAssessment({
    uid: "t1",
    rawInputs: {...INPUTS, grade: "G11", subject: "mathematics", framework: "2013"},
    apiKey: "k",
    idempotencyKey: IDK,
  });
  const obcPrompt = calls.claude[0].opts.messages[0].content;
  ok("an OBC paper is told to say \"borrow\", not \"regroup\"",
      /call it "borrow"/.test(obcPrompt) && !/call it "regroup"/.test(obcPrompt));

  // A Master Bank question whose activity the band forbids must be REJECTED,
  // not adapted. The bank is shared across grades, so a stored essay could
  // otherwise reach a Nursery paper by the back door.
  {
    const {bandPermitsActivity, ASSESSMENT_BAND_SEED} = require("./assessmentBands");
    const ece = ASSESSMENT_BAND_SEED.early_childhood;
    ok("a bank essay is refused for Early Childhood",
        bandPermitsActivity(ece, "essay") === false);
    ok("a bank question tagged with its activity is refused when forbidden",
        bandPermitsActivity(ece, "extended_response") === false);
    ok("a bank question the band permits is kept",
        bandPermitsActivity(ece, "picture_matching") === true);
    // A stored question carrying only its render type is permitted when some
    // allowed activity is carried by that structure — that is what a plain
    // multiple-choice question is.
    ok("a plain multiple_choice question is permitted via its structure",
        bandPermitsActivity(ece, "multiple_choice") === true);
    ok("no band means no opinion", bandPermitsActivity(null, "essay") === true);
  }

  // The activity identity must survive onto the SAVED paper: a mapped activity
  // must not become indistinguishable from the structure that carries it.
  reset();
  claudeImpl = async () => {
    const paper = validPaper();
    // "Circle the correct picture" really IS a multiple-choice question — the
    // structure is faithful, but which activity the teacher asked for is not
    // recoverable from the structure alone.
    paper.sections[0].questions[0].activityType = "circling";
    return {parsed: paper};
  };
  await runAssessment({
    uid: "t1",
    rawInputs: {...INPUTS, grade: "ECE_N", subject: "numeracy"},
    apiKey: "k",
    idempotencyKey: IDK,
  });
  {
    const q = genDocs[IDK].output.sections[0].questions[0];
    ok("the saved question keeps its activity identity", q.activityType === "circling");
    ok("…while still being multiple_choice for the renderers",
        q.type === "multiple_choice");
  }

  // The schema itself is what guarantees this, including for the activities with
  // no faithful layout yet.
  {
    const {validateAssessment} = require("./assessmentSchema");
    const paper = validPaper();
    paper.sections[0].questions[0].activityType = "tracing";
    paper.sections[0].questions[1].activityType = "not_a_real_activity";
    const res = validateAssessment(paper);
    const qs = res.value.sections[0].questions;
    ok("a limited-support activity is preserved verbatim",
        qs[0].activityType === "tracing");
    ok("an unrecognised activity falls back to the render type, never dropping the question",
        qs[1].activityType === "short_answer");
  }

  // ── Never invent syllabus content (§3.5) ───────────────────────────────
  // A grade+subject the verified curriculum has no approved topics for must be
  // REFUSED, not filled in from the model's general knowledge.
  reset();
  coverageResult = {topics: [], outcomesByTopic: {}, competencies: [], count: 0};
  claudeImpl = async () => ({parsed: validPaper()});
  const eNoCurriculum = await caught(runAssessment({
    uid: "t1", rawInputs: {...INPUTS}, apiKey: "k", idempotencyKey: IDK,
  }));
  ok("no approved syllabus content throws failed-precondition",
      eNoCurriculum instanceof HttpsError &&
    eNoCurriculum.code === "failed-precondition");
  ok("the refusal names the subject and level",
      /Integrated Science|Mathematics/.test(String(eNoCurriculum.message)) &&
    /Grade 7/.test(String(eNoCurriculum.message)));
  ok("the refusal tells the teacher what to do",
      /administrator|another curriculum/i.test(String(eNoCurriculum.message)));
  ok("the model is NEVER called when there is no curriculum",
      calls.claude.length === 0);
  ok("the teacher is refunded when the curriculum refuses",
      calls.refund.length === 1);

  // A read that fails after the charge and before the model: the slot goes back
  // and the operation is closed, or the teacher's retry waits on nothing.
  reset();
  coverageResult = new Error("syllabus read failed");
  const eRead = await caught(runAssessment({
    uid: "t1", rawInputs: {...INPUTS}, apiKey: "k", idempotencyKey: IDK,
  }));
  ok("a failed syllabus read reaches the teacher", eRead && eRead.message === "syllabus read failed");
  ok("… refunds the slot", calls.refund.length === 1);
  ok("… and closes the operation", calls.fail.length === 1 && calls.fail[0].usageCharged === 0);
  coverageResult = COVERED;

  // ── The blueprint constrains the model (§3.1/§3.2) ─────────────────────
  reset();
  claudeImpl = async () => ({parsed: validPaper()});
  await runAssessment({
    uid: "t1", rawInputs: {...INPUTS, totalMarks: 40}, apiKey: "k", idempotencyKey: IDK,
  });
  const bpPrompt = calls.claude[0].opts.messages[0].content;
  ok("the blueprint reaches the prompt as a hard constraint",
      bpPrompt.includes("PAPER BLUEPRINT") && bpPrompt.includes("Fill EVERY slot"));
  ok("every slot names its marks and thinking level",
      /Q1 · \[\d+ marks?\]/.test(bpPrompt) && /thinking: /.test(bpPrompt));
  ok("the blueprint quotes a real learning outcome from the curriculum",
      bpPrompt.includes("Add fractions with the same denominator"));
  {
    const saved = genDocs[IDK];
    ok("the blueprint is saved WITH the paper",
        saved.blueprint && saved.blueprint.version === "blueprint.v1");
    // Marks reconcile by construction — this is the acceptance criterion
    // "marks in the header always equal the sum of question marks".
    const items = saved.blueprint.sections.flatMap((sec) => sec.items);
    ok("the blueprint's item marks sum to its total",
        items.reduce((n, i) => n + i.marks, 0) === saved.blueprint.totalMarks);
    ok("every planned item carries a topic and a thinking level",
        items.every((i) => i.topic && i.bloomLevel && i.difficulty));
  }

  // A teacher's difficulty-mix override reaches the plan.
  reset();
  claudeImpl = async () => ({parsed: validPaper()});
  await runAssessment({
    uid: "t1",
    rawInputs: {
      ...INPUTS, totalMarks: 20,
      difficultyMix: {recall: 1, understanding: 0, analysis: 0, challenge: 0},
    },
    apiKey: "k",
    idempotencyKey: IDK,
  });
  ok("a teacher difficulty override is honoured in the plan",
      genDocs[IDK].blueprint.coverage.difficulty.recall ===
    genDocs[IDK].blueprint.itemCount);

  // ── Distractor quality: the misconception store (§3.3) ─────────────────
  // A paper's distractor rationales are recorded per topic, and the NEXT paper on
  // that topic is told about them. Nothing is invented: a topic nothing is known
  // about contributes nothing to the prompt.
  reset();
  claudeImpl = async () => ({parsed: {
    ...validPaper(),
    sections: [{
      title: "Multiple choice",
      questions: [{
        type: "multiple_choice",
        prompt: "What is 1/2 + 1/4?",
        options: ["3/4", "1/2", "2/6", "1/8"],
        marks: 4,
        answer: "3/4",
        markingGuide: "4 marks for 3/4.",
        topic: "Fractions",
        distractorRationale: [
          "", "1/2: learners take the larger fraction and ignore the other",
          "2/6: learners add the numerators and the denominators",
          "1/8: learners multiply instead of adding",
        ],
      }],
    }],
  }});
  await runAssessment({
    uid: "t1", rawInputs: {...INPUTS, totalMarks: 20}, apiKey: "k", idempotencyKey: IDK,
  });
  {
    const firstPrompt = calls.claude[0].opts.messages[0].content;
    ok("a topic nothing is known about adds no misconceptions to the prompt",
        !firstPrompt.includes("KNOWN LEARNER MISCONCEPTIONS"));
    const stored = Object.values(misconceptionDocs);
    ok("the paper's distractor rationales are recorded for next time",
        stored.length >= 1 &&
      stored.some((d) => (d.misconceptions || [])
          .some((m) => /add the numerators and the denominators/.test(m.text))));
    ok("…filed under the question's own topic",
        stored.every((d) => d.topic === "Fractions"));
    ok("…with the wrong answer it explains",
        stored.some((d) => (d.misconceptions || []).some((m) => m.wrongAnswer === "2/6")));
    ok("…and nothing recorded for the CORRECT option's empty rationale",
        stored.every((d) => (d.misconceptions || []).every((m) => m.text)));
  }

  // The next paper on the same topic is told what learners get wrong.
  {
    const kept = misconceptionDocs;
    reset();
    misconceptionDocs = kept;
    claudeImpl = async () => ({parsed: validPaper()});
    await runAssessment({
      uid: "t1", rawInputs: {...INPUTS, totalMarks: 20}, apiKey: "k", idempotencyKey: IDK2,
    });
    const secondPrompt = calls.claude[0].opts.messages[0].content;
    ok("the NEXT paper on that topic is told what learners get wrong",
        secondPrompt.includes("KNOWN LEARNER MISCONCEPTIONS") &&
      /add the numerators and the denominators/.test(secondPrompt));
    ok("…as material to draw on, not a requirement",
        /Do not force one in where it does not fit/.test(secondPrompt));
  }

  // Room to finish. A 20-mark primary paper needs more than the 5,600 tokens
  // the old sum gave it, and the wait has to outlast the biggest one.
  {
    const {
      assessmentOutputBudget: budget, ASSESSMENT_TIMEOUT_SECONDS: seconds,
      STREAM_RESTART_WINDOW_MS: restartMs,
    } = require("./generateAssessment");
    const {STALE_IN_FLIGHT_MS} = require("../aiOperationsCore");
    ok("a 20-mark paper has room for over 200 tokens a mark plus its frame",
        budget(20) >= 10000);
    ok("bigger papers get more room, up to the cap",
        budget(40) > budget(20) && budget(100) === 20000);
    ok("a paper with no marks still gets a budget", budget(undefined) > 6000);
    ok("the call asks for exactly that budget",
        calls.claude[0].opts.maxTokens <= 20000 && calls.claude[0].opts.maxTokens > 6000);
    ok("a live paper is never treated as abandoned", seconds * 1000 < STALE_IN_FLIGHT_MS);
    ok("a second try fits inside the time limit", restartMs * 2 < seconds * 1000);
  }

  Module._load = origLoad;
  console.log(`\n${passed} passed`);
})().catch((err) => {
  Module._load = origLoad;
  console.error(err);
  process.exit(1);
});
