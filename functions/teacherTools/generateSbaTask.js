/**
 * generateSbaTask — HTTPS callable Cloud Function.
 *
 * Generates ONE ECZ-compliant School Based Assessment task with
 * its marking scheme — old curriculum (2013 OBC, Grades 5–7) or new curriculum
 * (2023 CBC, Grades 4–5, `curriculum: 'cbc'`) — grounded on the verified
 * syllabus context. Persists to
 * `aiGenerations` with `tool: 'sba_task'`. The marking artefact follows the
 * task's marking style (answer key / oral observation / method marks /
 * experiment / project / competence / criteria rubric).
 *
 *   const fn = httpsCallable(functions, 'generateSbaTask');
 *   await fn({ grade: 'G5', subject: 'english', taskType: 'reading_comprehension',
 *             term: 'Term 1', topic: 'The environment', bloomLevel: 'Comprehension',
 *             language: 'english' });
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("../authGuard");
const {assertGeneratorRateLimit} = require("./generatorRateLimit");

const {
  getAnthropicApiKey,
  getUserRole,
  isStaffRole,
} = require("../aiService");
const {callClaude} = require("./anthropicClient");
const {describeAiError} = require("./aiErrorDetail");

const {resolveCbcContext} = require("./cbcKnowledge");
const {validateSbaTask, settleMarks} = require("./sbaTaskSchema");
const {writeCheckedTask, sbaOutputBudget} = require("./sbaCheckedTask");
const {
  PROMPT_VERSION,
  PROMPT_VERSION_CBC,
  SYSTEM_PROMPT,
  SYSTEM_PROMPT_CBC,
  buildUserPrompt,
} = require("./sbaTaskPrompt");
const {assertAndIncrement, refundGeneration} = require("./usageMeter");
const {chargeWithLookups, refundOperationOnThrow} = require("./operationPreflight");
const {requireAndReserveAiOperation, completeAiOperation, failAiOperation} =
  require("../aiOperations");
const {
  CTS_COMPONENT_LABELS,
  BLOOM_LEVELS,
  isSbaSubject,
  isSbaGrade,
  resolveSbaTaskMeta,
  ctsComponentToKbSubject,
  normalizeCurriculum,
  subjectLabelFor,
  gradeLabelFor,
  cbcSubjectToKbSubject,
  cbcScheduleMarks,
} = require("./sbaTaxonomy");

const SBA_MODEL = process.env.SBA_MODEL || "claude-sonnet-4-6";

const SBA_TOOL_SCHEMA = {
  type: "object",
  description: "A single ECZ-compliant School Based Assessment task with its marking scheme.",
  additionalProperties: true,
  properties: {
    header: {type: "object", additionalProperties: true},
  },
};

const ALLOWED_LANGUAGES = new Set([
  "english", "bemba", "nyanja", "tonga", "lozi", "kaonde", "lunda", "luvale",
]);

// Strip stray NUL bytes from inputs without putting a literal NUL in source.
const NUL = String.fromCharCode(0);

function sanitizeInputs(raw = {}) {
  const s = (v, max) => (typeof v === "string" ?
    v.split(NUL).join("").trim().slice(0, max) : "");

  const grade = s(raw.grade, 10).toUpperCase().replace(/\s+/g, "");
  const subject = s(raw.subject, 48).toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const taskType = s(raw.taskType, 48).toLowerCase().replace(/[^a-z_]/g, "_");
  const component = s(raw.component, 48).toLowerCase().replace(/[^a-z_]/g, "_");
  const language = s(raw.language || "english", 20).toLowerCase();
  const bloomLevel = s(raw.bloomLevel, 20);
  // Which SBA instrument: the new 2023 CBC one (Grades 4–5) or the old 2013
  // OBC one (Grades 5–7). Unknown values mean the old one, as before.
  const curriculum = normalizeCurriculum(s(raw.curriculum, 8).toLowerCase());
  const isCbc = curriculum === "cbc";
  // New curriculum: the exact marks of the schedule slot the teacher picked.
  const marksNum = Number(raw.marks);
  const marks = isCbc && Number.isInteger(marksNum) && marksNum >= 1 && marksNum <= 100 ?
    marksNum : 0;

  return {
    curriculum,
    marks,
    grade,
    subject,
    taskType,
    component: Object.prototype.hasOwnProperty.call(CTS_COMPONENT_LABELS, component) ?
      component : "",
    term: s(raw.term, 20),
    topic: s(raw.topic, 160),
    outcome: s(raw.outcome, 200),
    bloomLevel: BLOOM_LEVELS.has(bloomLevel) ? bloomLevel : "",
    language: ALLOWED_LANGUAGES.has(language) ? language : "english",
    instructions: s(raw.instructions, 500),
    // The old SBA (Grades 5–7) sits on the 2013 outcome-based (OBC) curriculum;
    // the new SBA (Grades 4–5) on the 2023 CBC. Ground on the matching one.
    framework: isCbc ? "2023" : "2013",
  };
}

function validateInputs(inputs) {
  const errs = [];
  const isCbc = inputs.curriculum === "cbc";
  if (!isSbaGrade(inputs.grade, inputs.curriculum)) {
    errs.push(isCbc ?
      "New-curriculum SBA tasks are for Grades 4 and 5 only." :
      "SBA tasks are for Grades 5, 6 and 7 only.");
  }
  if (!isSbaSubject(inputs.subject, inputs.curriculum)) {
    errs.push("Please select a supported SBA subject.");
  }
  const meta = isSbaSubject(inputs.subject, inputs.curriculum) ?
    resolveSbaTaskMeta(inputs.subject, inputs.taskType, inputs.curriculum) : null;
  if (!meta) {
    errs.push("Please select a valid task type for this subject.");
  } else if (isCbc && isSbaGrade(inputs.grade, "cbc") && cbcScheduleMarks &&
      !cbcScheduleMarks(inputs.grade, inputs.subject, inputs.taskType)) {
    // The task type exists for the subject, but not in THIS grade's schedule
    // (e.g. a Grade 4 Mathematics project) — it could never be recorded.
    errs.push("That task type is not in this grade's SBA schedule for the subject.");
  } else if (inputs.marks && isCbc && cbcScheduleMarks &&
      cbcScheduleMarks(inputs.grade, inputs.subject, inputs.taskType) &&
      !cbcScheduleMarks(inputs.grade, inputs.subject, inputs.taskType).includes(inputs.marks)) {
    errs.push("Those marks are not in this grade's SBA schedule for the task.");
  } else if (meta.needsComponent && !inputs.component) {
    errs.push("Please choose a CTS component (Expressive Arts, Home Economics or Technology Studies).");
  }
  return {errs, meta};
}

/**
 * Reconstruct the client-facing response for an idempotency key that already
 * completed (§7 — a duplicate/retried request must return the existing result,
 * never call the provider again). Reads the persisted aiGenerations doc rather
 * than re-deriving anything. Mirrors generateWorksheet's resume path.
 */
async function buildResumedSbaResponse(operation) {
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
    kbGrounded: Boolean(genData && genData.kbVersion),
    resumed: true,
  };
}

async function runSbaTask({uid, rawInputs, apiKey, idempotencyKey}) {
  const inputs = sanitizeInputs(rawInputs || {});
  const {errs, meta} = validateInputs(inputs);
  if (errs.length > 0) {
    throw new HttpsError("invalid-argument", errs.join(" "));
  }

  // Idempotency reservation (§6/§7/§8), UNCONDITIONAL. A request without a
  // valid key is refused here — before the usage meter, before the provider,
  // before any result document exists. `inputs` is the canonical fingerprint
  // (every teacher-changeable field is already in there), so replaying one key
  // with different inputs is rejected rather than quietly answered with the
  // first result.
  const reservation = await requireAndReserveAiOperation({
    idempotencyKey,
    userId: uid,
    operationType: "generate_sba_task",
    inputFingerprint: inputs,
  });
  if (reservation.status === "completed") {
    return buildResumedSbaResponse(reservation.operation);
  }
  if (reservation.status === "processing") {
    return {status: "processing", operationId: idempotencyKey};
  }
  // "created" or "retrying" — one task is written below (asked for a second
  // time only when its sheet has a fault).
  // "failed" and "cancelled" already threw inside the helper.

  const isCbc = inputs.curriculum === "cbc";
  // New curriculum: honour `marks` only if it is a real schedule value for
  // this task type, otherwise fall back to the default slot.
  const allowed = isCbc ?
    (cbcScheduleMarks(inputs.grade, inputs.subject, inputs.taskType) || []) : [];
  const totalMarks = allowed.includes(inputs.marks) ? inputs.marks : meta.defaultMarks;
  const subjectLabel = subjectLabelFor(inputs.subject, inputs.curriculum);
  const gradeLabel = gradeLabelFor(inputs.grade, inputs.curriculum);
  const componentLabel = inputs.component ?
    CTS_COMPONENT_LABELS[inputs.component] : "";

  // Ground on the 2013 OBC syllabus for the topic so tasks aren't invented
  // from thin air. CTS has no syllabus of its own; its components (Expressive
  // Arts / Home Economics / Design & Technology) are the KB subjects, so
  // ground on the chosen component — matching the topic/outcome the studio's
  // 2013 picker drew from it.
  let groundingSubject = inputs.subject;
  if (isCbc) {
    groundingSubject = cbcSubjectToKbSubject(inputs.subject);
  } else if (inputs.subject === "creative_and_technology_studies" && inputs.component) {
    groundingSubject = ctsComponentToKbSubject(inputs.component);
  }
  const [{contextBlock, kbMatch, kbWarning, kbVersion}, usage] = await chargeWithLookups({idempotencyKey, uid, tool: "sba_task", refundGeneration}, [
    resolveCbcContext({
      grade: inputs.grade,
      subject: groundingSubject,
      topic: inputs.topic || meta.label,
      subtopic: inputs.outcome,
      framework: inputs.framework,
      ownerUid: uid,
    }),
  ], assertAndIncrement(uid, "sba_task"));

  // Deterministic doc id (= the idempotency key), always. A retry of the SAME
  // logical request re-set()s this exact doc instead of creating a sibling, and
  // the resumed-completed path reads it straight back by id. The auto-id branch
  // that used to sit here is deleted rather than bypassed: a reservation that
  // settles onto an auto-id document cannot be resumed.
  const genRef = getFirestore().collection("aiGenerations").doc(idempotencyKey);
  await refundOperationOnThrow({idempotencyKey, uid, usage, tool: "sba_task", refundGeneration}, genRef.set({
    ownerUid: uid,
    tool: "sba_task",
    inputs,
    output: null,
    outputText: "",
    modelUsed: SBA_MODEL,
    promptVersion: isCbc ? PROMPT_VERSION_CBC : PROMPT_VERSION,
    kbVersion,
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

  const userPrompt = buildUserPrompt({
    gradeLabel,
    subjectLabel,
    taskTypeLabel: meta.label,
    marking: meta.marking,
    component: componentLabel,
    skill: meta.skill,
    term: inputs.term,
    topic: inputs.topic,
    outcome: inputs.outcome,
    bloomLevel: inputs.bloomLevel,
    totalMarks,
    language: inputs.language,
    instructions: inputs.instructions,
    curriculum: inputs.curriculum,
  });

  // What the teacher chose is never the model's to change: the subject, grade
  // and task type head the printed sheet and file it in the library.
  const finish = (parsed) => {
    const validation = validateSbaTask(parsed);
    const task = validation.value;
    if (!task) return {validation, task: null};
    task.header.subject = subjectLabel;
    task.header.grade = gradeLabel;
    task.header.taskType = meta.label;
    task.header.component = componentLabel;
    // No term asked for means no term printed.
    task.header.term = inputs.term;
    task.markingScheme.style = meta.marking;
    settleMarks(task, totalMarks);
    // New curriculum: the task's COMPUTED marks (the schedule slot) are what the
    // tracker records, saved and printed. A rubric task whose raw rubric total
    // differs keeps that total in header.rubricTotal for the weighting note.
    if (isCbc && task.questions.length === 0 &&
        totalMarks > 0 && Number(task.header.totalMarks) !== totalMarks) {
      task.header.rubricTotal = Number(task.header.totalMarks) || 0;
      task.header.totalMarks = totalMarks;
    }
    task.header.askedMarks = totalMarks;
    return {validation, task};
  };

  let written = null;
  let raw = "";
  let usageInfo = {inputTokens: 0, outputTokens: 0};
  let modelUsed = SBA_MODEL;
  try {
    written = await writeCheckedTask({
      userPrompt,
      marks: totalMarks,
      finish,
      ask: (prompt) => callClaude(apiKey, {
        track: {uid, tool: "sbaTask"},
        systemPrompt: isCbc ? SYSTEM_PROMPT_CBC : SYSTEM_PROMPT,
        cbcContextBlock: contextBlock,
        messages: [{role: "user", content: prompt}],
        maxTokens: sbaOutputBudget(totalMarks),
        temperature: 0.4,
        model: SBA_MODEL,
        mode: "tool",
        toolName: "emit_sba_task",
        toolDescription:
          "Emit the complete SBA task as a single structured object. Do not " +
          "include any prose or commentary outside this tool call.",
        toolInputSchema: SBA_TOOL_SCHEMA,
      }),
    });
    raw = written.response.text || "";
    usageInfo = written.usage;
    modelUsed = written.response.model || modelUsed;
  } catch (err) {
    await genRef.update({
      status: "failed",
      errorMessage: describeAiError(err),
    });
    // No usable task was returned — roll the counter back so the teacher is not
    // charged for a transient failure. Best-effort: must not mask the original
    // error. (Matches generateWorksheet.js.)
    try {
      await refundGeneration(uid, usage, "sba_task");
    } catch (refundErr) {
      console.error("[generateSbaTask] refund failed after generation error",
          {uid, generationId: genRef.id, usage}, refundErr);
    }
    try {
      await failAiOperation({idempotencyKey, err, usageCharged: 0});
    } catch (opErr) {
      console.error("[generateSbaTask] failAiOperation failed after generation error",
          {uid, generationId: genRef.id}, opErr);
    }
    throw err;
  }

  const {validation, task} = written;

  const tokensIn = Number(usageInfo.inputTokens || 0);
  const tokensOut = Number(usageInfo.outputTokens || 0);
  // Sonnet pricing: ~$3/M input, $15/M output.
  const costUsdCents = Math.round(
    ((tokensIn / 1e6) * 300) + ((tokensOut / 1e6) * 1500),
  );

  if (!validation.ok) {
    await genRef.update({
      status: "flagged",
      errorMessage: `Schema errors: ${validation.errors.join("; ")}`,
      output: task,
      outputText: String(raw || "").slice(0, 20000),
      completedAt: FieldValue.serverTimestamp(),
      tokensIn,
      tokensOut,
      costUsdCents,
      modelUsed,
    });
    // A "flagged" task is still a real result the teacher already got and was
    // billed for — a completion for idempotency purposes, not a failure.
    try {
      await completeAiOperation({idempotencyKey, resultDocumentId: genRef.id, usageCharged: 1});
    } catch (opErr) {
      console.error("[generateSbaTask] completeAiOperation failed (flagged)",
          {uid, generationId: genRef.id}, opErr);
    }
    return {
      generationId: genRef.id,
      task,
      usage,
      warning: [
        "Some fields were incomplete — please review.",
        kbWarning,
      ].filter(Boolean).join(" "),
      kbGrounded: Boolean(kbMatch),
    };
  }

  await genRef.update({
    status: "complete",
    output: task,
    outputText: String(raw || "").slice(0, 20000),
    tokensIn,
    tokensOut,
    costUsdCents,
    modelUsed,
    completedAt: FieldValue.serverTimestamp(),
  });
  try {
    await completeAiOperation({idempotencyKey, resultDocumentId: genRef.id, usageCharged: 1});
  } catch (opErr) {
    console.error("[generateSbaTask] completeAiOperation failed",
        {uid, generationId: genRef.id}, opErr);
  }

  return {
    generationId: genRef.id,
    task,
    usage,
    warning: kbWarning || null,
    kbGrounded: Boolean(kbMatch),
  };
}

function createGenerateSbaTask(anthropicApiKeySecret) {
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
      return runSbaTask({uid, rawInputs: request.data, apiKey, idempotencyKey});
    },
  );
}

module.exports = {createGenerateSbaTask, runSbaTask, sanitizeInputs, SBA_MODEL};
