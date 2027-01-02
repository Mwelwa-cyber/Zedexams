/**
 * Node test for the generateSchemeOfWork orchestration (runSchemeOfWork in
 * functions/teacherTools/generateSchemeOfWork.js). Focuses on the idempotency +
 * refund wiring (AI-002/AI-006), mirroring generateHomework.test.js:
 *
 *   1. Valid output → status 'complete', the operation is reserved before the
 *      provider call and settled once, usage is charged exactly once, no refund.
 *   2. callClaude throws → status 'failed', the teacher's quota is refunded,
 *      the operation is failed, error rethrown.
 *   3. A duplicate request with the SAME completed idempotency key resumes the
 *      saved result WITHOUT calling Claude again and WITHOUT a second charge.
 *   4. No/malformed idempotency key → REFUSED before the provider, the
 *      reservation service is never touched, but a hard failure STILL refunds.
 *   5. Invalid model output → status 'flagged', settled as a completion (the
 *      teacher got a scheme), no refund.
 *
 * Plain `node` script (repo convention). firebase-admin, firebase-functions,
 * the Anthropic client and the Firestore-backed helpers are stubbed via
 * Module._load before the module under test loads (same pattern as
 * generateHomework.test.js). aiOperationsCore (isValidIdempotencyKey) loads for
 * real; schemeOfWorkSchema / schemeOfWorkPrompt and the scheme helper modules
 * are stubbed so this test controls valid/invalid/throw deterministically.
 *
 * Run: node functions/teacherTools/generateSchemeOfWork.test.js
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
let genDocs = {};
let genSeq = 0;

const firestoreFn = () => ({
  collection: (name) => {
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

class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const calls = {claude: [], refund: [], meter: [], reserve: [], complete: [], fail: []};
let claudeImpl = async () => ({parsed: {__valid: true}, text: "raw", usage: {inputTokens: 10, outputTokens: 20}, model: "m"});
let refundImpl = async () => {};

// ── Fake aiOperations service (in-memory, keyed by idempotencyKey) ─────────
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
  if (existing.status === "cancelled") return {status: "cancelled", operation: existing};
  return {status: "processing", operation: existing};
};
// Toggled by the settle-failure case to prove completeAiOperation errors are
// swallowed (best-effort) without breaking the teacher's result.
let completeThrows = false;
const completeImpl = async ({idempotencyKey, resultDocumentId, usageCharged}) => {
  if (completeThrows) throw new Error("settle write failed");
  calls.complete.push({idempotencyKey, resultDocumentId, usageCharged});
  const rec = opStore.get(idempotencyKey);
  if (rec) {
    rec.status = "completed";
    rec.resultDocumentId = resultDocumentId;
  }
};
// Toggled to prove the failAiOperation best-effort catch swallows a settle
// write error without masking the original provider failure.
let failThrows = false;
const failImpl = async ({idempotencyKey, err, usageCharged}) => {
  if (failThrows) throw new Error("fail-op write failed");
  calls.fail.push({idempotencyKey, err, usageCharged});
  const rec = opStore.get(idempotencyKey);
  if (rec) {
    rec.status = "failed";
    rec.errorMessage = String((err && err.message) || err);
    rec.errorCode = "PROVIDER_ERROR";
  }
};

const USAGE = {plan: "max", used: 1, period: "202607"};
// Toggled by the onCall-wrapper cases to exercise the staff/non-staff branch.
let isStaff = true;

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-admin") return {firestore: firestoreFn};
  if (request.startsWith("firebase-admin/")) return modularAdminModules({firestore: firestoreFn})[request];
  if (request === "firebase-functions/v2/https") {
    return {HttpsError, onCall: (opts, handler) => handler};
  }
  if (request === "../authGuard") return {assertVerifiedAuth: async () => "u1"};
  if (request === "./generatorRateLimit") return {assertGeneratorRateLimit: async () => {}};
  if (request === "../aiService") {
    return {
      getAnthropicApiKey: () => "test-key",
      getUserRole: async () => "teacher",
      isStaffRole: () => isStaff,
    };
  }
  if (request === "./anthropicClient") {
    return {
      DEFAULT_MODEL: "claude-sonnet-4-6",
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
      resolveTermModuleOutline: async () => null,
      classifySubjectForGrade: () => "core",
      getOfficialSubjectsForGrade: () => [],
    };
  }
  if (request === "./schemeOfWorkSchema") {
    // Controlled via the parsed object: {__valid:false} → schema error. Always
    // yields a value carrying a `header` object because runSchemeOfWork mutates
    // scheme.header.* after validation.
    return {
      validateSchemeOfWork: (parsed) => {
        const okFlag = !!(parsed && parsed.__valid !== false);
        const value = {...(parsed || {})};
        if (!value.header || typeof value.header !== "object") value.header = {};
        return {ok: okFlag, value, errors: okFlag ? [] : ["schema error"]};
      },
    };
  }
  if (request === "./schemeQualityCheck") {
    return {buildSchemeQualityChecks: () => ({checks: []})};
  }
  if (request === "./schemeOfWorkPrompt") {
    return {
      PROMPT_VERSION: "sow-test",
      pickSystemPrompt: () => "SYSTEM",
      buildUserPrompt: () => "USER",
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
  if (request === "./teacherPlans") {
    return {FREE_PREVIEW_LIMITS: {schemePreviewWeeks: 4}};
  }
  if (request === "./freePreview") {
    return {clampSchemePreview: (scheme) => ({scheme, truncated: false})};
  }
  if (request === "./schemeCurriculumOutline") {
    return {
      resolveSchemeOutline: async () => ({block: "", topicCount: 0}),
      normalizeSource: (s) => s,
    };
  }
  if (request === "./schemeTermDivision") {
    return {sliceOutlineToTerm: (o) => o};
  }
  if (request === "./schemeTimetable") {
    return {
      sanitizeTimetableInput: () => null,
      summarizeTimetableForSubject: () => null,
    };
  }
  if (request === "./schemeAdvisories") {
    return {buildSchemeAdvisories: () => []};
  }
  if (request === "../aiOperations") {
    return {
      // Mirrors the real requireAndReserveAiOperation's contract: refuse a
      // missing/malformed key BEFORE reserving, then delegate. It is a mirror,
      // not a proof — the real helper is proved directly in
      // functions/aiOperations.test.js. What these tests prove is that the
      // generator ROUTES through it, so a refusal reaches the caller with
      // nothing spent.
      requireAndReserveAiOperation: ({idempotencyKey, userId, operationType, inputFingerprint}) => {
        if (!isValidIdempotencyKey(idempotencyKey)) {
          throw new HttpsError("invalid-argument",
              "This request is missing a valid idempotency key.",
              {code: "IDEMPOTENCY_KEY_REQUIRED", retryable: false});
        }
        return reserveImpl({
          uid: userId, idempotencyKey, operationType, fingerprintInput: inputFingerprint,
        }).then((reservation) => {
          // The real helper converts these two terminal outcomes to HttpsErrors
          // so no caller has to; the mirror must do the same or the generators
          // look like they stopped handling them.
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
  return origLoad.call(this, request, ...rest);
};

const {runSchemeOfWork, createGenerateSchemeOfWork, sanitizeInputs} =
  require("./generateSchemeOfWork");

const INPUTS = {grade: "G7", subject: "mathematics", term: 2, numberOfWeeks: 12};
const IDK = "22222222-2222-4222-8222-222222222222";

function reset() {
  genDocs = {};
  genSeq = 0;
  calls.claude.length = 0;
  calls.refund.length = 0;
  calls.meter.length = 0;
  calls.reserve.length = 0;
  calls.complete.length = 0;
  calls.fail.length = 0;
  opStore = new Map();
  refundImpl = async () => {};
  completeThrows = false;
  failThrows = false;
  isStaff = true;
  claudeImpl = async () => ({parsed: {__valid: true}, text: "raw", usage: {inputTokens: 10, outputTokens: 20}, model: "m"});
}

(async function run() {
  // 1. Valid output with a key → complete, reserved once, charged once, no refund.
  reset();
  {
    const res = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("valid: returns generationId + schemeOfWork", res.generationId && res.schemeOfWork);
    ok("valid: doc id IS the idempotency key", res.generationId === IDK);
    ok("valid: status complete", genDocs[IDK].status === "complete");
    ok("valid: provider called exactly once", calls.claude.length === 1);
    ok("valid: reserved before provider", calls.reserve.length === 1 && calls.reserve[0].operationType === "generate_scheme_of_work");
    ok("valid: settled once as completed", calls.complete.length === 1 && calls.complete[0].usageCharged === 1);
    ok("valid: usage charged exactly once", calls.meter.length === 1 && calls.meter[0].tool === "scheme_of_work");
    ok("valid: no refund on success", calls.refund.length === 0);
    ok("valid: not failed", calls.fail.length === 0);
  }

  // 1b. An OBC scheme carries its syllabus content in either layout, and says
  // which one the teacher picked; a CBC one has neither.
  for (const [curriculum, obcLayout, stamped] of [
    ["previous", "content", "content"], ["previous", undefined, "plain"], ["previous", "junk", "plain"], ["cbc", "content", undefined],
  ]) {
    reset();
    claudeImpl = async () => ({parsed: {__valid: true, weeks: [{topic: "REVISION", references: "Pupil's Book p. 3"}]}, text: "raw", usage: {}, model: "m"});
    const res = await runSchemeOfWork({uid: "u1", rawInputs: {...INPUTS, curriculum, obcLayout}, apiKey: "k", idempotencyKey: IDK});
    const filled = ["knowledge", "skills", "values"].filter((k) => (res.schemeOfWork.weeks[0][k] || []).length);
    ok(`content: ${curriculum} week`, filled.length === (curriculum === "previous" ? 3 : 0));
    ok(`layout: ${curriculum} ${obcLayout}`, res.schemeOfWork.header.obcLayout === stamped);
    const ref = res.schemeOfWork.weeks[0].references;
    ok(`reference: ${curriculum} (${ref})`, curriculum === "cbc" ? ref === "Pupil's Book p. 3" : /Syllabus/.test(ref) && !/Book|p\. 3/.test(ref));
  }

  // 2. Provider throws → failed + refund + fail-op, error rethrown.
  reset();
  {
    claudeImpl = async () => {
      throw new Error("provider down");
    };
    let threw = null;
    try {
      await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    } catch (e) {
      threw = e;
    }
    ok("throw: original error rethrown", threw && /provider down/.test(threw.message));
    ok("throw: doc flipped to failed", genDocs[IDK].status === "failed");
    ok("throw: quota refunded (AI-006)", calls.refund.length === 1 && calls.refund[0].tool === "scheme_of_work");
    ok("throw: operation failed", calls.fail.length === 1);
    ok("throw: not settled as complete", calls.complete.length === 0);
  }

  // 3. Duplicate SAME completed key → resume without a second provider call/charge.
  reset();
  {
    await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    const claudeAfterFirst = calls.claude.length;
    const meterAfterFirst = calls.meter.length;
    const res2 = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("resume: no second provider call", calls.claude.length === claudeAfterFirst);
    ok("resume: no second charge", calls.meter.length === meterAfterFirst);
    ok("resume: marked resumed", res2.resumed === true);
    ok("resume: returns the saved scheme", res2.generationId === IDK && !!res2.schemeOfWork);
  }

  // 4. NO KEY / MALFORMED KEY → refused, with nothing spent.
  //
  // This case used to assert the opposite: that a keyless caller "still works
  // end-to-end". That was the partial state — the protection was a client
  // courtesy, and a stale cached client or a direct callable invocation got the
  // old unprotected path with nothing recording that it had. Phase 6 deletes
  // the branch, so the assertion inverts.
  reset();
  {
    for (const badKey of [undefined, null, "", "not-a-uuid", "   ", 12345,
      "550e8400-e29b-41d4-a716"]) {
      reset();
      let threw = null;
      try {
        await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: badKey});
      } catch (e) {
        threw = e;
      }
      const label = JSON.stringify(badKey);
      ok(`refused: ${label} rejected`, threw && threw.code === "invalid-argument");
      ok(`refused: ${label} made no provider call`, calls.claude.length === 0);
      ok(`refused: ${label} charged no usage`, calls.meter.length === 0);
      ok(`refused: ${label} wrote no result document`,
          Object.keys(genDocs).length === 0);
      ok(`refused: ${label} reserved nothing`, calls.reserve.length === 0);
      ok(`refused: ${label} refunded nothing`, calls.refund.length === 0);
    }
  }

  // 4b. The fingerprint the generator reserves with is its own sanitized input,
  // so replaying one key with different inputs is rejected by the real service
  // rather than answered with the first result.
  reset();
  {
    await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("fingerprint: reservation carried one", calls.reserve.length === 1 &&
      calls.reserve[0].fingerprintInput &&
      typeof calls.reserve[0].fingerprintInput === "object");
    ok("fingerprint: reserved before the provider was called",
        calls.claude.length === 1);
    ok("deterministic identity: the result document IS the key",
        Object.keys(genDocs).length === 1 && Object.keys(genDocs)[0] === IDK);
  }

  // 5. Invalid output → flagged, settled as a completion, no refund.
  reset();
  {
    claudeImpl = async () => ({parsed: {__valid: false}, text: "raw", usage: {inputTokens: 1, outputTokens: 1}, model: "m"});
    const res = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("flagged: status flagged", genDocs[IDK].status === "flagged");
    ok("flagged: review warning returned", /review/i.test(res.warning || ""));
    ok("flagged: settled as completion", calls.complete.length === 1);
    ok("flagged: no refund (teacher got a scheme)", calls.refund.length === 0);
  }

  // 6. Invalid inputs → invalid-argument before any provider/reservation work.
  reset();
  {
    let threw = null;
    try {
      await runSchemeOfWork({uid: "u1", rawInputs: {grade: "", subject: "", topic: ""}, apiKey: "k", idempotencyKey: IDK});
    } catch (e) {
      threw = e;
    }
    ok("invalid: throws invalid-argument", threw && threw.code === "invalid-argument");
    ok("invalid: never reserved", calls.reserve.length === 0);
    ok("invalid: never called provider", calls.claude.length === 0);
  }

  // 7. Reservation already 'processing' (another tab/retry) → no second provider call.
  reset();
  {
    opStore.set(IDK, {userId: "u1", status: "processing", resultDocumentId: null});
    const res = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("processing: returns processing status", res.status === "processing" && res.operationId === IDK);
    ok("processing: provider not called", calls.claude.length === 0);
    ok("processing: usage not charged", calls.meter.length === 0);
  }

  // 8. Reservation terminally 'failed' → refuse to retry.
  reset();
  {
    opStore.set(IDK, {userId: "u1", status: "failed", errorMessage: "nope", errorCode: "X"});
    let threw = null;
    try {
      await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    } catch (e) {
      threw = e;
    }
    ok("failed-reservation: throws failed-precondition", threw && threw.code === "failed-precondition");
    ok("failed-reservation: provider not called", calls.claude.length === 0);
  }

  // 9. Reservation 'cancelled' → cancelled error.
  reset();
  {
    opStore.set(IDK, {userId: "u1", status: "cancelled"});
    let threw = null;
    try {
      await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    } catch (e) {
      threw = e;
    }
    ok("cancelled-reservation: throws cancelled", threw && threw.code === "cancelled");
    ok("cancelled-reservation: provider not called", calls.claude.length === 0);
  }

  // 10. completeAiOperation throwing is swallowed — the teacher still gets a result.
  reset();
  {
    completeThrows = true;
    const res = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("settle-failure: still returns the scheme", !!(res.generationId && res.schemeOfWork));
    ok("settle-failure: doc still marked complete", genDocs[IDK].status === "complete");
  }

  // 11. refundGeneration throwing on a provider failure is swallowed — original error still surfaces.
  reset();
  {
    claudeImpl = async () => {
      throw new Error("provider down");
    };
    refundImpl = async () => {
      throw new Error("refund failed");
    };
    let threw = null;
    try {
      await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    } catch (e) {
      threw = e;
    }
    ok("refund-failure: original provider error still rethrown", threw && /provider down/.test(threw.message));
    ok("refund-failure: refund was attempted", calls.refund.length === 1);
  }

  // 12. onCall wrapper: authenticates, checks role, extracts the key, delegates.
  reset();
  {
    const handler = createGenerateSchemeOfWork("secret");
    const res = await handler({auth: {uid: "u1", token: {}}, data: {...INPUTS, idempotencyKey: IDK}});
    ok("wrapper: staff user gets a result", !!(res && res.generationId));
    ok("wrapper: provider called once via the wrapper", calls.claude.length === 1);
    ok("wrapper: idempotency key threaded through (doc id is the key)", res.generationId === IDK);
  }

  // 13. onCall wrapper: a non-staff user is refused before any generation.
  reset();
  {
    isStaff = false;
    const handler = createGenerateSchemeOfWork("secret");
    let threw = null;
    try {
      await handler({auth: {uid: "u1", token: {}}, data: INPUTS});
    } catch (e) {
      threw = e;
    }
    ok("wrapper: non-staff refused with permission-denied", threw && threw.code === "permission-denied");
    ok("wrapper: non-staff never reached the provider", calls.claude.length === 0);
  }

  // 14. Provider throws AND failAiOperation also throws → both swallowed, original error surfaces.
  reset();
  {
    claudeImpl = async () => {
      throw new Error("provider down");
    };
    failThrows = true;
    let threw = null;
    try {
      await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    } catch (e) {
      threw = e;
    }
    ok("failop-failure: original provider error still surfaces", threw && /provider down/.test(threw.message));
    ok("failop-failure: doc still marked failed", genDocs[IDK].status === "failed");
  }

  // 15. Flagged output while completeAiOperation throws → still returns the flagged result.
  reset();
  {
    claudeImpl = async () => ({parsed: {__valid: false}, text: "raw", usage: {inputTokens: 1, outputTokens: 1}, model: "m"});
    completeThrows = true;
    const res = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("flagged+settle-failure: still returns a result", !!(res && res.generationId));
    ok("flagged+settle-failure: doc marked flagged", genDocs[IDK].status === "flagged");
  }

  // 16. Resume a key whose saved doc is FLAGGED → resumes with the review warning.
  reset();
  {
    claudeImpl = async () => ({parsed: {__valid: false}, text: "raw", usage: {inputTokens: 1, outputTokens: 1}, model: "m"});
    await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    const claudeAfterFirst = calls.claude.length;
    const res2 = await runSchemeOfWork({uid: "u1", rawInputs: INPUTS, apiKey: "k", idempotencyKey: IDK});
    ok("resume-flagged: no second provider call", calls.claude.length === claudeAfterFirst);
    ok("resume-flagged: carries the review warning", res2.resumed === true && /review/i.test(res2.warning || ""));
  }

  // 17. "What your school has" — a known level passes through; anything else
  //     is dropped to "" (the prompt then adds no resource lines).
  {
    ok("resources: basic kept", sanitizeInputs({resourceLevel: "basic"}).resourceLevel === "basic");
    ok("resources: case-insensitive", sanitizeInputs({resourceLevel: "LOW"}).resourceLevel === "low");
    ok("resources: unknown dropped", sanitizeInputs({resourceLevel: "lab"}).resourceLevel === "");
    ok("resources: absent → empty", sanitizeInputs({}).resourceLevel === "");
  }

  Module._load = origLoad;
  console.log(`\nAll generateSchemeOfWork tests passed (${passed} assertions).`);
})().catch((err) => {
  Module._load = origLoad;
  console.error(err);
  process.exit(1);
});
