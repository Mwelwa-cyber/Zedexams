/**
 * generateSecondarySbaTask — HTTPS callable Cloud Function.
 *
 * Generates ONE School Based Assessment task for Form 2 or Form 3 of the
 * ECSEOL language subjects (English, Literature in English, French, Chinese,
 * Zambian Languages, Literature in Zambian Languages), with its marking scheme.
 *
 * It is the secondary sibling of `generateSbaTask` (Grades 5–7) and deliberately
 * a separate callable: the primary one is hard-wired to the 2013 outcome-based
 * curriculum, three grades and six subjects, and bending it to cover Forms,
 * Elements of Construct and the revised Bloom's Taxonomy would have put a branch
 * on every line of it. What they SHARE is the output shape — the result passes
 * through the same `validateSbaTask` and is saved as `tool: 'sba_task'` — so a
 * secondary task renders, exports and sits in the library exactly like a
 * primary one.
 *
 * The specification (task counts, marks, which task types a subject offers, the
 * marking style each carries) is `functions/shared/sbaSecondary/spec.js`, the
 * same module the studio reads. It is ESM and this file is CommonJS, so it is
 * loaded with `await import(...)` inside the handler, never at the top.
 *
 *   const fn = httpsCallable(functions, 'generateSecondarySbaTask');
 *   await fn({ subject: 'english', form: 'F2', taskType: 'role_play',
 *              term: 'Term 1', marks: 17, eoc: 'EoC2', idempotencyKey });
 *
 * NOT grounded on a stored syllabus: the 2024 CDC secondary syllabi are not in
 * the knowledge base, so no curriculum context block is sent and the result
 * carries `kbGrounded: false`. The studio says so; the teacher is the check.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("../authGuard");
const {assertGeneratorRateLimit} = require("./generatorRateLimit");

const {getAnthropicApiKey, getUserRole, isStaffRole} = require("../aiService");
const {callClaude} = require("./anthropicClient");
const {describeAiError} = require("./aiErrorDetail");
const {validateSbaTask, settleMarks} = require("./sbaTaskSchema");
const {writeCheckedTask, sbaOutputBudget} = require("./sbaCheckedTask");
const {
  PROMPT_VERSION, SYSTEM_PROMPT, buildUserPrompt,
} = require("./sbaSecondaryPrompt");
const {assertAndIncrement, refundGeneration} = require("./usageMeter");
const {failOperationOnThrow, refundOperationOnThrow} = require("./operationPreflight");
const {requireAndReserveAiOperation, completeAiOperation, failAiOperation} =
  require("../aiOperations");
// One model constant for both SBA generators — declared once, in the primary.
const {SBA_MODEL} = require("./generateSbaTask");

const SBA_SECONDARY_TOOL_SCHEMA = {
  type: "object",
  description: "A single ECSEOL School Based Assessment task with its marking scheme.",
  additionalProperties: true,
  properties: {
    header: {type: "object", additionalProperties: true},
  },
};

// Strip stray NUL bytes without putting a literal NUL in source.
const NUL = String.fromCharCode(0);

function clean(v, max) {
  return typeof v === "string" ? v.split(NUL).join("").trim().slice(0, max) : "";
}

/** Loaded once per instance; the spec is ESM, this file is CommonJS. */
let specPromise = null;
function loadSpec() {
  if (!specPromise) specPromise = import("../shared/sbaSecondary/spec.js");
  return specPromise;
}

/**
 * Everything the teacher can change, normalised. This object — not the raw
 * request — is the idempotency fingerprint, so replaying one key with different
 * inputs is refused rather than answered with the first result.
 */
function sanitizeInputs(raw = {}) {
  const bloom = Array.isArray(raw.bloomLevels) ?
    raw.bloomLevels.map((b) => clean(b, 20)).slice(0, 6) : [];
  const marks = Number(raw.marks);
  return {
    subject: clean(raw.subject, 48).toLowerCase(),
    variant: clean(raw.variant, 24).toLowerCase(),
    form: clean(raw.form, 4).toUpperCase(),
    taskType: clean(raw.taskType, 48).toLowerCase(),
    eoc: clean(raw.eoc, 8),
    term: clean(raw.term, 20),
    marks: Number.isFinite(marks) ? Math.round(marks) : 0,
    bloomLevels: bloom,
    topic: clean(raw.topic, 160),
    setText: clean(raw.setText, 3000),
    slotLabel: clean(raw.slotLabel, 80),
    instructions: clean(raw.instructions, 500),
    level: "secondary",
  };
}

async function buildResumedResponse(operation) {
  const genId = operation.resultDocumentId;
  const genSnap = genId ?
    await getFirestore().collection("aiGenerations").doc(genId).get() : null;
  const genData = genSnap && genSnap.exists ? genSnap.data() : null;
  return {
    generationId: genId,
    task: genData ? genData.output : null,
    usage: null,
    warning: genData && genData.status === "flagged" ?
      "Some fields were incomplete — please review." : null,
    kbGrounded: false,
    resumed: true,
  };
}

/**
 * Whatever the model said about WHO this task is for is overwritten with what
 * was actually requested. The header drives the printed banner, the filename
 * and the library filing; a model that wrote "Grade 9" or the wrong subject
 * must not be able to mislabel a document.
 */
function pinHeader(task, spec) {
  const header = task.header;
  header.subject = spec.subjectLabel;
  header.grade = spec.formLabel;
  header.taskType = spec.taskTypeLabel;
  header.eoc = spec.eoc;
  header.term = spec.term || header.term || "";
  if (!header.skill) header.skill = spec.taskTypeLabel;
  task.markingScheme.style = spec.marking;
  return task;
}

/**
 * Sanitise, then resolve against the shared spec — the same gate the studio runs
 * before enabling Generate. Throws `invalid-argument` BEFORE anything is
 * reserved, called or charged. This is also what pins the curriculum: subject,
 * Form, task type and Element of Construct are accepted only as the scheme
 * defines them, so the model is never told something the teacher did not pick.
 */
async function validateSecondaryInputs(rawInputs) {
  const specModule = await loadSpec();
  const inputs = sanitizeInputs(rawInputs || {});
  const resolved = specModule.resolveSecondaryRequest(inputs);
  if (!resolved.ok) {
    throw new HttpsError("invalid-argument", resolved.errors.join(" "));
  }
  return {inputs, spec: resolved.value};
}

async function runSecondarySbaTask({uid, rawInputs, apiKey, idempotencyKey}) {
  const {inputs, spec} = await validateSecondaryInputs(rawInputs);

  // Unconditional reservation, before the meter and the provider: a request
  // with no valid key is refused, and one key can only ever buy one generation.
  const reservation = await requireAndReserveAiOperation({
    idempotencyKey,
    userId: uid,
    operationType: "generate_secondary_sba_task",
    inputFingerprint: inputs,
  });
  if (reservation.status === "completed") {
    return buildResumedResponse(reservation.operation);
  }
  if (reservation.status === "processing") {
    return {status: "processing", operationId: idempotencyKey};
  }

  const usage = await failOperationOnThrow(
      idempotencyKey, assertAndIncrement(uid, "sba_task"));

  // Deterministic doc id (= the idempotency key): a retry re-sets this exact
  // document instead of creating a sibling.
  const genRef = getFirestore().collection("aiGenerations").doc(idempotencyKey);
  await refundOperationOnThrow({idempotencyKey, uid, usage, tool: "sba_task", refundGeneration}, genRef.set({
    ownerUid: uid,
    tool: "sba_task",
    inputs,
    output: null,
    outputText: "",
    modelUsed: SBA_MODEL,
    promptVersion: PROMPT_VERSION,
    kbVersion: null,
    tokensIn: 0,
    tokensOut: 0,
    costUsdCents: 0,
    status: "generating",
    errorMessage: null,
    createdAt: FieldValue.serverTimestamp(),
    completedAt: null,
    teacherEdited: false,
    exportedFormats: [],
    visibility: "private",
  }));

  const userPrompt = buildUserPrompt(spec, {
    topic: inputs.topic,
    setText: inputs.setText,
    instructions: inputs.instructions,
    slotLabel: inputs.slotLabel,
  });

  const finish = (parsed) => {
    const validation = validateSbaTask(parsed);
    if (!validation.value) return {validation, task: null};
    const task = settleMarks(pinHeader(validation.value, spec), spec.marks);
    task.header.askedMarks = spec.marks;
    return {validation, task};
  };

  let written = null;
  let raw = "";
  let usageInfo = {inputTokens: 0, outputTokens: 0};
  let modelUsed = SBA_MODEL;
  try {
    written = await writeCheckedTask({
      userPrompt,
      marks: spec.marks,
      finish,
      ask: (prompt) => callClaude(apiKey, {
        track: {uid, tool: "sbaTask"},
        systemPrompt: SYSTEM_PROMPT,
        messages: [{role: "user", content: prompt}],
        maxTokens: sbaOutputBudget(spec.marks, {secondary: true}),
        temperature: 0.4,
        model: SBA_MODEL,
        mode: "tool",
        toolName: "emit_sba_task",
        toolDescription:
          "Emit the complete SBA task as a single structured object. Do not " +
          "include any prose or commentary outside this tool call.",
        toolInputSchema: SBA_SECONDARY_TOOL_SCHEMA,
      }),
    });
    raw = written.response.text || "";
    usageInfo = written.usage;
    modelUsed = written.response.model || modelUsed;
  } catch (err) {
    await genRef.update({status: "failed", errorMessage: describeAiError(err)});
    // No usable task came back — give the teacher their slot back. Best-effort:
    // it must never mask the original error.
    try {
      await refundGeneration(uid, usage, "sba_task");
    } catch (refundErr) {
      console.error("[generateSecondarySbaTask] refund failed after generation error",
          {uid, generationId: genRef.id}, refundErr);
    }
    try {
      await failAiOperation({idempotencyKey, err, usageCharged: 0});
    } catch (opErr) {
      console.error("[generateSecondarySbaTask] failAiOperation failed",
          {uid, generationId: genRef.id}, opErr);
    }
    throw err;
  }

  const {validation, task} = written;

  // The scheme gives each task a mark budget; a model that wrote 18 marks for a
  // 17-mark slot has not met the brief, even though the task is internally
  // consistent. Flag it instead of silently re-pricing a task the teacher
  // planned a whole form's marks around.
  const marksMismatch = task.header.totalMarks !== spec.marks;
  const problems = [...(validation.ok ? [] : validation.errors)];
  if (marksMismatch) {
    problems.push(
      `The task adds up to ${task.header.totalMarks} marks but ${spec.marks} were requested.`);
  }

  const tokensIn = Number(usageInfo.inputTokens || 0);
  const tokensOut = Number(usageInfo.outputTokens || 0);
  // Sonnet pricing: ~$3/M input, $15/M output.
  const costUsdCents = Math.round(((tokensIn / 1e6) * 300) + ((tokensOut / 1e6) * 1500));

  const flagged = problems.length > 0;
  await genRef.update({
    status: flagged ? "flagged" : "complete",
    ...(flagged ? {errorMessage: `Review: ${problems.join("; ")}`} : {}),
    output: task,
    outputText: String(raw || "").slice(0, 20000),
    completedAt: FieldValue.serverTimestamp(),
    tokensIn,
    tokensOut,
    costUsdCents,
    modelUsed,
  });
  // A flagged task is still a real result the teacher received and was billed
  // for — a completion for idempotency purposes, not a failure.
  try {
    await completeAiOperation({idempotencyKey, resultDocumentId: genRef.id, usageCharged: 1});
  } catch (opErr) {
    console.error("[generateSecondarySbaTask] completeAiOperation failed",
        {uid, generationId: genRef.id}, opErr);
  }

  return {
    generationId: genRef.id,
    task,
    usage,
    warning: flagged ?
      `Please review before using: ${problems.join(" ")}` : null,
    kbGrounded: false,
  };
}

function createGenerateSecondarySbaTask(anthropicApiKeySecret) {
  return onCall(
    {secrets: [anthropicApiKeySecret], timeoutSeconds: 300, memory: "512MiB"},
    async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in.");
      await assertGeneratorRateLimit(request, "sba_task");
      const role = await getUserRole(uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Teacher tools are available to approved teachers only.",
        );
      }
      const apiKey = getAnthropicApiKey(anthropicApiKeySecret);
      const idempotencyKey = request.data && request.data.idempotencyKey;
      return runSecondarySbaTask({uid, rawInputs: request.data, apiKey, idempotencyKey});
    },
  );
}

module.exports = {
  createGenerateSecondarySbaTask, runSecondarySbaTask, sanitizeInputs, pinHeader,
};
