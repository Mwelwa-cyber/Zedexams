/**
 * generateAssessment — HTTPS callable Cloud Function.
 *
 * A formal graded test grounded on the verified curriculum module for the
 * selected grade + sub-topic + term. Persists to `aiGenerations` with
 * `tool: 'assessment'`. (Distinct from the quiz editor / Assessment Studio,
 * which manage the quizzes collection — this produces a saved, exportable
 * assessment document like worksheet/full-lesson.)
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
const {callClaude, holdBudgetForAll} = require("./anthropicClient");
const {describeAiError} = require("./aiErrorDetail");

const {
  resolveCbcContext, classifySubjectForGrade, resolveGradeSubjectCoverage,
} = require("./cbcKnowledge");
const {
  validateBlueprint, renderBlueprintDirective, assignSourcedToSlots, insertPlacedQuestions,
  oneMarkForPickOne,
} = require("./paperBlueprint");
const {splitIntoParts, partDirective, joinParts, withWholeCount} = require("./paperParts");
const {
  REWRITE_TOOL_SCHEMA, repeatsToRewrite, rewriteDirective, putRewrites,
} = require("./paperRepeats");
const {
  buildBlueprintForRequest, acceptClientBlueprint, splitTopicList,
  resolvePermittedActivities,
} = require("./assessmentPlanning");
const {
  gradeLabelFor, subjectLabelFor, curriculumRefusalMessage,
} = require("./assessmentLabels");
const {buildMisconceptionContext, recordMisconceptions} =
  require("./misconceptions");
const {
  ASSESSMENT_TYPES,
  resolveAssessmentFormatContext,
  normalizeQuestionTypes,
} = require("./assessmentFormats");
const {validateAssessment} = require("./assessmentSchema");
const {spreadAnswerKey} = require("./spreadAnswerKey");
const {
  answerChoiceDirective, applyAnswerChoiceCount, normalizeRequestedCount,
} = require("./assessmentChoiceCount");
const {PROMPT_VERSION, SYSTEM_PROMPT, buildUserPrompt} =
  require("./assessmentPromptV10");
const {assertAndIncrement, refundGeneration, assertPaidTeacherPlan} = require("./usageMeter");
const {chargeWithLookups, failOperationOnThrow, refundOperationOnThrow} = require("./operationPreflight");
const {requireAndReserveAiOperation, completeAiOperation, failAiOperation} = require("../aiOperations");
const {FREE_PREVIEW_LIMITS} = require("./teacherPlans");
const {clampAssessmentPreview} = require("./freePreview");
const {
  enforceNotation, applyPlainTextFloor,
} = require("./notationEnforcement");
const {LEARNING_ENVIRONMENT_VALUES} = require("./learningEnvironments");
const {sourceAssessmentFromBank} = require("./masterBankSourcing");
const {buildAvoidNote, mergeSourcedIntoSections} = require("./masterBankSourcingCore");
const {checkAssessmentQuality, interleaveSections} =
  require("./assessmentQualityCheck");
const {
  bandForGrade, buildBandDirective, bandPermitsActivity,
  ALL_QUESTION_TYPES: BAND_QUESTION_TYPES,
} = require("./assessmentBands");
const {buildProvenance} = require("../aiValidation/operationRegistry");
const {validateCurriculumContext} = require("../aiValidation/curriculumGuard");
const {buildTerminologyDirective} = require("./paperTerminology");
const {earlyYearsDirective} = require("./assessmentShapes");
const {deriveAcceptanceState} = require("../aiValidation/validationResult");

// The assessment types the Master Bank can supply (the rest — structured,
// calculation, essay, matching — stay AI-only).
const BANK_ASSESSMENT_TYPES = ["multiple_choice", "true_false", "short_answer"];
// Cap on how much of a paper (by marks) may be filled from the bank; the AI
// always authors the rest.
const BANK_MARKS_SHARE = 0.5;

const ASSESSMENT_MODEL =
  process.env.ASSESSMENT_MODEL || "claude-sonnet-4-6";
const LE_VALUES = new Set(LEARNING_ENVIRONMENT_VALUES);

// How long one paper may take. Under STALE_IN_FLIGHT_MS (aiOperationsCore.js),
// so a paper that is still being written is never started a second time, and
// under the browser's own wait (ASSESSMENT_CLIENT_TIMEOUT_MS, teacherTools.js).
const ASSESSMENT_TIMEOUT_SECONDS = 330;
// An unusable answer that comes back inside this window is asked for once more:
// the second try takes about as long as the first, so there is time for both.
const STREAM_RESTART_WINDOW_MS = 120_000;
// A question asked twice is written again only while there is time left for it,
// and the paper never waits longer than this for the new ones.
const REWRITE_BEFORE_MS = 220_000;
const REWRITE_WAIT_MS = 75_000;

/**
 * The paper's sections with a new question in the place of each one that asks
 * what another already asks: one small call for all of them. Whatever goes
 * wrong, the paper the teacher is owed comes back as it was, and the quality
 * check still points the repeat out.
 *
 * @returns {Promise<{sections: object[], usage: ?object}>}
 */
async function withoutRepeats(sections, {
  apiKey, uid, startedAt, contextBlock, paperLine, choiceDirective, fromBank,
}) {
  const targets = repeatsToRewrite(sections, new Set(fromBank));
  const asItWas = {sections, usage: null};
  if (targets.length === 0 || Date.now() - startedAt > REWRITE_BEFORE_MS) return asItWas;
  let timer = null;
  try {
    const response = await Promise.race([
      callClaude(apiKey, {
        track: {uid, tool: "assessment"},
        model: ASSESSMENT_MODEL,
        mode: "tool",
        systemPrompt: SYSTEM_PROMPT,
        cbcContextBlock: contextBlock,
        messages: [{role: "user", content: `${paperLine}\n\n` +
          rewriteDirective(sections, targets, {choices: choiceDirective})}],
        maxTokens: 1000 + targets.length * 800,
        temperature: 0.6,
        toolName: "emit_replacements",
        toolDescription: "Emit the replacement questions as one structured object.",
        toolInputSchema: REWRITE_TOOL_SCHEMA,
      }),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("took too long")), REWRITE_WAIT_MS);
      }),
    ]);
    const {sections: fresh, replaced} =
      putRewrites(sections, targets, response.parsed, validateAssessment);
    console.log("[generateAssessment] repeated questions",
        {uid, found: targets.length, replaced});
    return {sections: fresh, usage: response.usage || null};
  } catch (err) {
    console.warn("[generateAssessment] repeated questions were left in", {uid}, err);
    return asItWas;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Room for the AI to finish a paper worth `marks`, in output tokens.
 *
 * Every question carries its topic, outcome, thinking level, answer, marking
 * points and a reason for each wrong choice, which is well over 200 tokens a
 * mark on a primary paper. The old 3,000 + 130 a mark gave a 20-mark paper
 * 5,600, and in testing it was cut off every time. Tokens are billed as used, so spare room
 * costs nothing; the cap is what fits in ASSESSMENT_TIMEOUT_SECONDS.
 *
 * A 1-mark question carries all of that too, so many short questions need more
 * room than their marks say.
 */
function assessmentOutputBudget(marks, questions = 0) {
  return Math.min(20000, 6000 + Math.max(
      Math.max(1, Number(marks) || 1) * 220,
      (Number(questions) || 0) * 560,
  ));
}

// The structured contract the paper is emitted through (§3.2). Every item's
// metadata — topic, thinking level, difficulty, marks, outcome — is REQUIRED by
// the schema rather than requested in prose, so a paper cannot arrive untagged.
// See assessmentToolSchema.js for what is and is not constrained, and why.
const {ASSESSMENT_TOOL_SCHEMA} = require("./assessmentToolSchema");

const {ALLOWED_GRADES, ALLOWED_SUBJECTS} =
  require("./assessmentAllowlists");
const ALLOWED_LANGUAGES = new Set([
  "english", "bemba", "nyanja", "tonga", "lozi", "kaonde", "lunda", "luvale",
]);

function sanitizeInputs(raw = {}) {
  const str = (v, max) => (typeof v === "string" ?
    v.trim().slice(0, max) : "");
  const num = (v, def) => (Number.isFinite(Number(v)) ? Number(v) : def);

  const grade = str(raw.grade, 10).toUpperCase().replace(/\s+/g, "");
  const subject = str(raw.subject, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const language = str(raw.language || "english", 20).toLowerCase();
  const assessmentType = str(raw.assessmentType, 30).toLowerCase();

  const term = Math.round(num(raw.term, 0));
  const lessonNumber = Math.round(num(raw.lessonNumber, 0));
  const totalLessons = Math.round(num(raw.totalLessons, 0));
  const learningEnvironment = str(raw.learningEnvironment, 40)
      .toLowerCase().replace(/[^a-z_]/g, "_");

  return {
    grade,
    subject,
    topic: str(raw.topic, 240),
    subtopic: str(raw.subtopic, 300),
    term: term >= 1 && term <= 3 ? term : null,
    lessonNumber: lessonNumber >= 1 ? lessonNumber : null,
    totalLessons: totalLessons >= 1 ? totalLessons : null,
    learningEnvironment: LE_VALUES.has(learningEnvironment) ?
      learningEnvironment : "",
    totalMarks: Math.min(100, Math.max(5,
        Math.round(num(raw.totalMarks, 20)))),
    durationMinutes: Math.min(180, Math.max(10,
        Math.round(num(raw.durationMinutes, 40)))),
    language: ALLOWED_LANGUAGES.has(language) ? language : "english",
    questionTypes: normalizeQuestionTypes(raw.questionTypes),
    // The teacher's selection in the BAND's vocabulary — the early-years and
    // upper-band task names, which normalizeQuestionTypes drops because it only
    // knows the eight schema types. Kept so the band ceiling is applied to what
    // was actually asked for, then converted to schema types for the prompt.
    // The vocabulary itself is the band's (assessmentBands.js); this only
    // filters against it. Nothing outside it survives.
    requestedBandTypes: (Array.isArray(raw.questionTypes) ? raw.questionTypes : [])
        .map((v) => String(v || "").trim().toLowerCase())
        .filter((v) => BAND_QUESTION_TYPES.includes(v)),
    instructions: str(raw.instructions, 500),
    // Omitted → the safe default (topic_test), same as before. An explicit
    // but unrecognised value is kept as-is here (NOT silently coerced) so
    // validateInputs below can reject it with a clear error instead of the
    // request silently generating (and saving) a different assessment type
    // than the one the teacher actually picked.
    assessmentType: assessmentType || "topic_test",
    // Curriculum framework the teacher chose: new CBC (default) or the
    // old 2013 syllabus. resolveCbcContext grounds on the matching
    // syllabi data file.
    framework: String(raw.framework) === "2013" ? "2013" : "2023",
    // Smart sourcing is on by default; a client can opt out ("fresh
    // questions only") by sending useQuestionBank: false.
    useQuestionBank: raw.useQuestionBank !== false,
    // Optional teacher override of the band's default difficulty spread, set in
    // the pre-generation blueprint confirmation. Only the four known tiers
    // survive, and buildPaperBlueprint re-normalises them, so a malformed mix
    // degrades to the band's default rather than skewing the paper.
    difficultyMix: sanitizeDifficultyMix(raw.difficultyMix),
    // §3 — how many answer choices every multiple-choice question offers.
    // null when the client did not say, in which case the generator's output is
    // left exactly as the model wrote it: imposing a count on a caller that
    // never chose one would silently reshape papers generated by older clients.
    answerChoiceCount: normalizeRequestedCount(raw.answerChoiceCount),
  };
}

/** Keep only the four known tiers, as positive numbers. null when unusable. */
function sanitizeDifficultyMix(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  let any = false;
  for (const tier of ["recall", "understanding", "analysis", "challenge"]) {
    const n = Number(raw[tier]);
    if (Number.isFinite(n) && n > 0) {
      out[tier] = n;
      any = true;
    }
  }
  return any ? out : null;
}

function validateInputs(inputs) {
  const errs = [];
  if (!inputs.grade || !ALLOWED_GRADES.has(inputs.grade)) {
    errs.push("Please select a valid grade.");
  }
  if (!inputs.subject || !ALLOWED_SUBJECTS.has(inputs.subject)) {
    errs.push("Please select a supported subject.");
  }
  if (!inputs.topic) {
    errs.push("Please provide a topic.");
  }
  // Defensive: reject an assessment type the server doesn't recognise
  // instead of silently falling back to a different one. A client sending a
  // garbage/stale value should see a clear error, not a paper quietly
  // generated (and saved) as the wrong type. An OMITTED type is fine — that
  // already defaulted to "topic_test" in sanitizeInputs (or, for a caller
  // that hits validateInputs directly without sanitizing first, is simply
  // not this check's concern).
  if (inputs.assessmentType && !ASSESSMENT_TYPES.includes(inputs.assessmentType)) {
    errs.push(
        `"${inputs.assessmentType}" is not a supported assessment type.`,
    );
  }
  // Reject a definitively invalid curriculum/level/subject combination so bad
  // paper metadata can never be saved. Fail-OPEN: classifySubjectForGrade
  // returns 'unknown' for any grade without an authoritative subject list (and
  // for the 2013 framework), so this only blocks pairs we KNOW are wrong —
  // e.g. Integrated Science requested for a grade whose CBC syllabus omits it.
  if (
    inputs.grade && inputs.subject && inputs.framework === "2023" &&
    classifySubjectForGrade(inputs.grade, inputs.subject) === "not_in_grade"
  ) {
    errs.push(
        `${subjectLabelFor(inputs.subject, inputs.grade)} is not available for ` +
        `${gradeLabelFor(inputs.grade)} under the selected curriculum. ` +
        "Please choose a valid curriculum, level and subject combination.",
    );
  }
  return errs;
}

/**
 * Reconstruct the client-facing response for an idempotency key that already
 * completed (§7 — a duplicate/retried request must return the existing
 * result, never call the provider again). Reads the persisted aiGenerations
 * doc rather than re-deriving anything, so a resumed response is exactly
 * what the original caller would have seen.
 */
async function buildResumedAssessmentResponse(operation) {
  const genId = operation.resultDocumentId;
  const genSnap = genId ?
    await getFirestore().collection("aiGenerations").doc(genId).get() : null;
  const genData = genSnap && genSnap.exists ? genSnap.data() : null;
  return {
    generationId: genId,
    assessment: genData ? genData.output : null,
    usage: null,
    warning: genData && genData.status === "flagged" ?
      "Some fields were incomplete — please review." : null,
    kbGrounded: Boolean(genData && genData.kbVersion),
    sourcing: genData ? genData.sourcing : null,
    quality: genData ? genData.quality : null,
    preview: null,
    resumed: true,
  };
}

async function runAssessment({uid, rawInputs, apiKey, idempotencyKey}) {
  const startedAt = Date.now();
  const inputs = sanitizeInputs(rawInputs || {});
  // The plan the teacher confirmed on the pre-generation screen (§3.1), if they
  // came that way. Deliberately kept OUT of `inputs`: `inputs` is the
  // idempotency fingerprint and the persisted request record, and the blueprint
  // is derived from it (plus difficultyMix, which IS in there), so folding it in
  // would bloat both without changing what makes two requests different.
  const clientBlueprint = rawInputs && rawInputs.blueprint;
  const inputErrors = validateInputs(inputs);
  if (inputErrors.length > 0) {
    throw new HttpsError("invalid-argument", inputErrors.join(" "));
  }

  // Idempotency reservation (§6/§7/§8) — MUST happen before the CBC-context
  // resolution / usage meter / Anthropic call below, so a duplicate request
  // (double-click, rapid tap, retried timeout, a second tab) can never reach
  // the provider or the usage meter a second time for the same logical
  // generation. `inputs` doubles as the canonical fingerprint payload — any
  // field a teacher could change between two calls is already in there.
  const reservation = await requireAndReserveAiOperation({
    idempotencyKey,
    userId: uid,
    operationType: "generate_assessment",
    inputFingerprint: inputs,
  });
  if (reservation.status === "completed") {
    return buildResumedAssessmentResponse(reservation.operation);
  }
  if (reservation.status === "processing") {
    // Another call (this tab's retry, another tab, or a network resend) is
    // already running the provider call for this exact request — do not
    // start a second one. The client-side lock (useAiOperationLock) is what
    // prevents this from firing FROM the same tab in the first place; this
    // is the server-side backstop for everything else (§12/§13).
    return {status: "processing", operationId: idempotencyKey};
  }
  // "failed" and "cancelled" already threw inside the helper — every caller
  // handled them identically, so they live there now.
  // reservation.status is "created" or "retrying" — exactly one provider
  // call happens below.

  const [
    {contextBlock, kbMatch, kbWarning, kbVersion},
    {formatBlock, formatProfileId, formatSource, paperStructure},
    usage,
  ] = await chargeWithLookups({idempotencyKey, uid, tool: "assessment", refundGeneration}, [
    resolveCbcContext({
      grade: inputs.grade,
      subject: inputs.subject,
      topic: inputs.topic,
      subtopic: inputs.subtopic,
      term: inputs.term,
      lessonNumber: inputs.lessonNumber,
      totalLessons: inputs.totalLessons,
      learningEnvironment: inputs.learningEnvironment,
      framework: inputs.framework,
      ownerUid: uid,
    }),
    resolveAssessmentFormatContext({
      grade: inputs.grade,
      subject: inputs.subject,
      assessmentType: inputs.assessmentType,
      allowedTypes: inputs.questionTypes,
    }),
  ], assertAndIncrement(uid, "assessment"));

  // Free preview (§12–13): a free short test aims at a small marks budget so
  // the model authors ~FREE_PREVIEW_LIMITS.maxShortTestQuestions questions
  // (the hard question cap is enforced on the OUTPUT below — the marks clamp
  // alone is a soft lever). Everything downstream (bank marksBudget,
  // gapMarks, maxTokens, the prompt) reads inputs.totalMarks, so clamping
  // here propagates everywhere.
  // A gifted paper is a full one.
  const freePreview = usage.plan === "free" && !usage.usedGift;
  if (freePreview) {
    inputs.totalMarks = Math.min(inputs.totalMarks, FREE_PREVIEW_LIMITS.shortTestMarksCap);
    inputs.durationMinutes = Math.min(inputs.durationMinutes, 30);
  }

  // Deterministic doc id (= the idempotency key) rather than a random push
  // id: makes the result write idempotent by construction — a retry of the
  // SAME logical request (reservation.status === "retrying") re-`set()`s
  // this exact doc instead of creating a sibling, and the resumed-completed
  // path above can read it straight back by id (§10).
  const genRef = getFirestore().collection("aiGenerations").doc(idempotencyKey);
  await refundOperationOnThrow({idempotencyKey, uid, usage, tool: "assessment", refundGeneration}, genRef.set({
    ownerUid: uid,
    tool: "assessment",
    inputs,
    output: null,
    outputText: "",
    modelUsed: ASSESSMENT_MODEL,
    promptVersion: PROMPT_VERSION,
    kbVersion,
    formatProfileId,
    formatSource,
    // Version provenance (§35) — the prompt/schema/validator/catalogue
    // quadruple that produced this doc, so a later regression can be traced to
    // the exact combination. Read from the shared operation registry rather
    // than hard-coded here.
    provenance: buildProvenance("generate_assessment", {
      model: ASSESSMENT_MODEL,
      promptVersion: PROMPT_VERSION,
      curriculumVersion: kbVersion || null,
      framework: inputs.framework === "2013" ? "obc" : "cbc",
    }),
    // Acceptance-state lifecycle (§31): server-managed, never client-writable.
    acceptanceStatus: "validating",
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

  // The band governing this level — reading requirement, permitted question
  // types, structural rules, cognitive spread. Resolved BEFORE sourcing so the
  // band's ceiling applies to bank questions as well as authored ones: a Baby
  // Class paper must not be handed an essay from the Master Bank either.
  //
  // The client already filters its chips to the band, but a client is not a
  // guard — the ceiling is enforced here, where it cannot be bypassed.
  const chargedOperation = {idempotencyKey, uid, usage, tool: "assessment", refundGeneration};
  const band = await refundOperationOnThrow(chargedOperation, bandForGrade(inputs.grade));

  // ── Never invent syllabus content (§3.5) ────────────────────────────────
  // A grade+subject the verified curriculum has no approved topics for cannot
  // be generated for AT ALL. Filling the gap from the model's general knowledge
  // would produce something that looks like the Zambian curriculum and is not —
  // the single worst thing this pipeline could do. A READ FAILURE is not the
  // same as an empty catalogue, so a thrown error is allowed to propagate as a
  // transient failure rather than being reported as missing curriculum.
  const coverage = await refundOperationOnThrow(chargedOperation, resolveGradeSubjectCoverage({
    grade: inputs.grade,
    subject: inputs.subject,
    framework: inputs.framework,
  }));
  if (coverage.count === 0) {
    await genRef.update({
      status: "failed",
      errorMessage: "No approved syllabus content for this grade and subject.",
    });
    try {
      await refundGeneration(uid, usage, "assessment");
    } catch (refundErr) {
      console.error("[generateAssessment] refund failed after curriculum refusal",
          {uid, generationId: genRef.id}, refundErr);
    }
    // Before the provider, so the reservation is closed as a preflight refusal.
    return failOperationOnThrow(idempotencyKey, Promise.reject(
        new HttpsError("failed-precondition", curriculumRefusalMessage(inputs))));
  }

  // Intersect what was asked for with what the band permits, in the band's own
  // vocabulary, then convert to the schema types the generator can emit. Shared
  // with the plan step (assessmentPlanning.js) so the activities the teacher was
  // shown are exactly the activities the model is allowed to use.
  const {permitted, effectiveTypes} = resolvePermittedActivities({band, ...inputs});

  // Smart Paper Generation — fill up to ~half the marks from the Master Bank,
  // then ask the AI to author only the remainder. Best-effort: an empty/
  // unmatched bank sources nothing and the flow is identical to before.
  let sourced = {questions: [], fromBank: 0, marks: 0, scanned: 0};
  if (inputs.useQuestionBank) {
    const allowedTypes = effectiveTypes && effectiveTypes.length ?
      effectiveTypes : BANK_ASSESSMENT_TYPES;
    sourced = await sourceAssessmentFromBank({
      grade: inputs.grade,
      subject: inputs.subject,
      topic: inputs.topic,
      marksBudget: Math.round(inputs.totalMarks * BANK_MARKS_SHARE),
      allowedTypes,
      answerChoiceCount: inputs.answerChoiceCount,
    });
  }
  // A bank question whose activity the band forbids is REJECTED, not adapted.
  // sourceAssessmentFromBank is filtered by type, but the bank is shared across
  // grades and a stored question can carry an activity that is wrong for this
  // level — reusing it would put an essay on a Nursery paper by the back door.
  if (band && sourced.questions.length > 0) {
    const permittedHere = (q) => bandPermitsActivity(band, q.activityType || q.type);
    const keptQuestions = sourced.questions.filter(permittedHere);
    const rejected = sourced.questions.length - keptQuestions.length;
    if (rejected > 0) {
      const keptMarks = keptQuestions
          .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
      console.warn(
          `generateAssessment: rejected ${rejected} Master Bank question(s) ` +
        `whose activity is not permitted for band ${band.id}.`,
      );
      sourced = {
        ...sourced,
        questions: keptQuestions,
        topics: (sourced.topics || []).filter((_t, i) => permittedHere(sourced.questions[i])),
        fromBank: keptQuestions.length,
        marks: keptMarks,
      };
    }
  }

  // Marks the AI still needs to author. >= ~half by construction, so the model
  // is always called and always produces a coherent paper. Restated below once
  // the plan has decided which bank questions are actually used.
  let gapMarks = Math.max(1, inputs.totalMarks - sourced.marks);

  // The band's rules are rendered into the prompt from the resolved document
  // rather than written into the prompt file, so correcting a band in Firestore
  // changes what the model is told with no deploy and no prompt version bump. A
  // level with no band (an unrecognised grade token) contributes nothing and
  // the paper generates exactly as it did before.
  // An early-childhood paper also gets the early-years figures and the oral
  // item contract (assessmentShapes.earlyYearsDirective) — those papers are
  // mostly pictures and things said aloud, which the base band rules can ask
  // for but give the model no way to express.
  const bandDirective = [
    buildBandDirective(band, gradeLabelFor(inputs.grade)),
    band && band.id === "early_childhood" ? earlyYearsDirective() : "",
  ].filter(Boolean).join("\n");

  // The words the paper may use, rendered from the terminology config the same
  // way (§4.1). Graded twice over: the instruction register by the band's
  // formality, and the mathematical vocabulary by level AND subject — offering a
  // term to the model is how it reaches the page, so a Nursery paper is never
  // told what a denominator is. The curriculum picks its own word where CBC and
  // OBC differ ("regroup" vs "borrow"), and the directive always names our
  // internal terms as forbidden.
  const terminologyDirective = buildTerminologyDirective({
    formality: band && band.instructionFormality,
    curriculum: inputs.framework,
    subject: inputs.subject,
  });

  // ── The blueprint (§3.1/§3.2) ───────────────────────────────────────────
  // Decide the whole paper BEFORE the model runs — every slot's topic,
  // sub-topic, outcome, thinking level, difficulty tier, marks and figure
  // requirement — then hand the model slots to fill rather than a paper to
  // invent. Marks reconcile with the header by construction, and the checkers
  // that used to report "no cognitive levels tagged" now have a stated intent to
  // verify against.
  //
  // A client-supplied blueprint (the teacher confirmed and possibly adjusted one
  // via planAssessment) is honoured only if it VALIDATES and matches this
  // request's marks; otherwise it is rebuilt here. A blueprint is an input, and
  // an input is never trusted.
  const plannedMarks = freePreview ? gapMarks : inputs.totalMarks;
  //
  // Its marks can be fewer than were asked for: multiple choice is 1 mark a
  // question and a level has a question limit. The plan says so on screen.
  const derived = buildBlueprintForRequest({
    inputs, band, paperStructure, coverage,
    totalMarks: plannedMarks,
    // Only this many questions of a free preview are kept, so plan no more.
    maxQuestions: freePreview ? FREE_PREVIEW_LIMITS.maxShortTestQuestions : null,
    gradeLabel: gradeLabelFor(inputs.grade),
  });
  const confirmed = acceptClientBlueprint({
    candidate: clientBlueprint,
    inputs,
    band,
    expectedMarks: derived.totalMarks,
  });
  let blueprintSource = "derived";
  let blueprint;
  if (confirmed.accepted) {
    // The teacher saw this plan and pressed generate on it. Use it verbatim.
    blueprint = clientBlueprint;
    blueprintSource = "teacher";
  } else {
    if (clientBlueprint && confirmed.reason !== "absent") {
      // A plan arrived and was refused. That is worth a log line: it means the
      // confirmation screen and the server disagreed about this request, which
      // is a bug, not a teacher error — and the teacher still gets a paper.
      console.warn("generateAssessment: rejected client blueprint",
          {reason: confirmed.reason, uid});
      blueprintSource = "derived-after-reject";
    }
    blueprint = derived;
    const problems = validateBlueprint(blueprint);
    if (problems.length > 0) {
      // A blueprint we cannot vouch for is worse than none: it would constrain
      // the model to something incoherent. Fall back to the unconstrained path
      // and say so, rather than shipping a broken plan.
      console.error("generateAssessment: blueprint invalid, generating unconstrained",
          problems);
      blueprint = null;
      blueprintSource = "none";
    }
  }
  if (blueprint) gapMarks = blueprint.totalMarks;
  // A paid paper's plan covers the WHOLE paper, so each bank question has to
  // take one of its slots and the model is asked for the others only. (A free
  // preview's plan covers just the gap, so its bank questions are extra to it.)
  let placedSourced = [];
  let blueprintToWrite = blueprint;
  if (blueprint && !freePreview && sourced.questions.length > 0) {
    const assigned = assignSourcedToSlots(blueprint, sourced.questions, sourced.topics);
    placedSourced = assigned.placed;
    blueprintToWrite = assigned.remaining;
    sourced = {
      ...sourced,
      questions: placedSourced.map((p) => p.question),
      fromBank: placedSourced.length,
      marks: assigned.marks,
    };
    gapMarks = Math.max(1, blueprint.totalMarks - sourced.marks);
  }
  // One question a mark makes long papers, longer than one reply can hold, so a
  // big plan is written in parts side by side and joined again below.
  const parts = blueprintToWrite ? splitIntoParts(blueprintToWrite) : [null];

  // ── Distractor quality (§3.3) ───────────────────────────────────────────
  // Mistakes learners at this level have actually made on these topics, recorded
  // from earlier papers' distractor rationales. Best-effort: an unreadable or
  // empty store contributes nothing and the paper generates as before, so a brand
  // new topic is never handed invented misconceptions.
  const misconceptionDirective = await buildMisconceptionContext({
    framework: inputs.framework,
    grade: inputs.grade,
    subject: inputs.subject,
    topics: blueprint ? blueprint.topics : splitTopicList(inputs.topic),
  });

  const choiceDirective = answerChoiceDirective(inputs.answerChoiceCount);

  const promptForPart = (part, index) => buildUserPrompt({
    ...inputs, questionTypes: effectiveTypes,
    totalMarks: parts.length > 1 ? part.blueprint.totalMarks : gapMarks,
  }) +
    (choiceDirective ? `\n\n${choiceDirective}` : "") +
    (bandDirective ? `\n\n${bandDirective}` : "") +
    (terminologyDirective ? `\n\n${terminologyDirective}` : "") +
    [part && renderBlueprintDirective(part.blueprint), partDirective(parts, index)]
        .filter(Boolean).map((d) => `\n\n${d}`).join("") +
    (misconceptionDirective ? `\n\n${misconceptionDirective}` : "") +
    buildAvoidNote(sourced.questions);

  let parsed = null;
  let raw = "";
  let usageInfo = {inputTokens: 0, outputTokens: 0};
  let modelUsed = ASSESSMENT_MODEL;
  try {
    // Output budget scales with what the AI actually authors (the gap after
    // sourcing). See assessmentOutputBudget.
    const roomFor = (part) => (part ?
      assessmentOutputBudget(part.blueprint.totalMarks, part.blueprint.itemCount) :
      assessmentOutputBudget(gapMarks));
    // A part is no use without the others, so near the month's limit the paper
    // is refused before any part is written, not after some are paid for.
    const holds = parts.length > 1 ? await holdBudgetForAll(parts.map((part) => (
      {model: ASSESSMENT_MODEL, maxTokens: roomFor(part)}))) : [];
    const responses = await Promise.all(parts.map((part, index) => callClaude(apiKey, {
      track: {uid, tool: "assessment"},
      budgetHold: holds[index] || null,
      systemPrompt: SYSTEM_PROMPT,
      cbcContextBlock: contextBlock,
      formatContextBlock: formatBlock,
      messages: [{role: "user", content: promptForPart(part, index)}],
      maxTokens: roomFor(part),
      temperature: 0.4,
      model: ASSESSMENT_MODEL,
      // Streamed internally (tool deltas accumulate to the same parsed
      // object as mode:"tool"). Anthropic drops idle non-streaming
      // connections on long generations — large max_tokens without
      // streaming is exactly the case their docs warn about, and big
      // papers were dying with "AI is temporarily unavailable".
      mode: "stream",
      onToken: () => {},
      // Nobody is reading the tokens as they arrive, so an answer that comes
      // back unusable early on may be asked for again.
      restartStreamWithinMs: STREAM_RESTART_WINDOW_MS,
      toolName: "emit_assessment",
      toolDescription:
        "Emit the complete assessment as a single structured object. Do " +
        "not include any prose or commentary outside this tool call.",
      toolInputSchema: ASSESSMENT_TOOL_SCHEMA,
    })));
    parsed = joinParts(parts, responses.map((r) => r.parsed), blueprintToWrite);
    raw = responses.map((r) => r.text || "").filter(Boolean).join("\n");
    for (const {usage: used} of responses) {
      usageInfo.inputTokens += Number(used && used.inputTokens) || 0;
      usageInfo.outputTokens += Number(used && used.outputTokens) || 0;
    }
    modelUsed = responses[0].model || modelUsed;
  } catch (err) {
    await genRef.update({
      status: "failed",
      errorMessage: describeAiError(err),
    });
    // The AI call failed with a hard throw — no usable assessment was returned.
    // Refund the credit or roll back the counter so the teacher is not charged
    // for a transient failure. Best-effort: must not mask the original error,
    // but a failed refund leaves the teacher's quota silently decremented, so
    // it must at least be traceable in the logs.
    try {
      await refundGeneration(uid, usage, "assessment");
    } catch (refundErr) {
      // Include the usage object: if the refund failed because it was
      // malformed, the log has to show what refundGeneration actually saw.
      console.error("[generateAssessment] refund failed after generation error",
          {uid, generationId: genRef.id, usage}, refundErr);
    }
    try {
      await failAiOperation({idempotencyKey, err, usageCharged: 0});
    } catch (opErr) {
      // Best-effort — the original provider/refund error is what the
      // caller needs to see; a failed operation-record write just means
      // the durable audit trail is incomplete, not that anything was
      // double-charged (the meter refund above already ran).
      console.error("[generateAssessment] failAiOperation failed after generation error",
          {uid, generationId: genRef.id}, opErr);
    }
    throw err;
  }

  // Merge the Master Bank questions into the model's sections (by type), then
  // validate the combined paper — validateAssessment renumbers globally and
  // recomputes the marks totals, so the merged paper stays consistent.
  const mergedParsed = (parsed && typeof parsed === "object") ? {...parsed} : {};
  mergedParsed.sections =
    (placedSourced.length > 0 &&
      insertPlacedQuestions(mergedParsed.sections, placedSourced, blueprint)) ||
    mergeSourcedIntoSections(mergedParsed.sections, sourced.questions);

  if (!freePreview && (!band || band.id !== "early_childhood")) {
    const checked = await withoutRepeats(mergedParsed.sections, {
      apiKey, uid, startedAt, contextBlock, choiceDirective, fromBank: sourced.questions,
      paperLine: `A ${subjectLabelFor(inputs.subject, inputs.grade)} paper for ` +
        `${gradeLabelFor(inputs.grade)}, in ${inputs.language}.`,
    });
    mergedParsed.sections = checked.sections;
    usageInfo.inputTokens += Number(checked.usage && checked.usage.inputTokens) || 0;
    usageInfo.outputTokens += Number(checked.usage && checked.usage.outputTokens) || 0;
  }
  mergedParsed.header = withWholeCount(mergedParsed.header,
      (Array.isArray(mergedParsed.sections) ? mergedParsed.sections : [])
          .reduce((n, s) => n + (Array.isArray(s && s.questions) ? s.questions.length : 0), 0));

  // Assessment Quality Checker (deterministic, no LLM). If the model grouped a
  // topic into a worksheet-style block AND the questions carry topic tags,
  // re-order them so topics rotate through the paper — BEFORE validation, so
  // validateAssessment renumbers the mixed sequence cleanly. Advisory only:
  // the remaining findings surface as non-blocking warnings, never a block.
  const requestedTopics = splitTopicList(inputs.topic);
  const preCheck = checkAssessmentQuality(mergedParsed,
      {grade: inputs.grade, topics: requestedTopics});
  let didReorder = false;
  if (preCheck.clustered && preCheck.topicsTagged) {
    mergedParsed.sections = interleaveSections(mergedParsed.sections);
    didReorder = true;
  }

  // A question of the plain pick-one kinds is worth 1 mark whatever the reply or
  // the bank says. Early Childhood's "circle the answer" keeps its planned marks.
  if (!band || band.id !== "early_childhood") {
    mergedParsed.sections = oneMarkForPickOne(mergedParsed.sections);
  }

  const validation = validateAssessment(mergedParsed);
  let assessment = validation.value;

  // §3 — the answer-choice count is ENFORCED, not merely requested. The prompt
  // above states it as a hard requirement, which the model mostly honours; this
  // is the half that does not depend on the model. A surplus option is trimmed
  // (keeping the correct one, never `slice(0, 4)` — that deletes the answer
  // whenever the model put it last), and a SHORTFALL is reported rather than
  // padded: a distractor invented here would be a wrong answer with no thought
  // behind it, printed on a real test, and nothing downstream would know it was
  // ours. The export gate blocks the short question and names it.
  const choiceCountResult = applyAnswerChoiceCount(assessment, inputs.answerChoiceCount);
  assessment = choiceCountResult.assessment;
  const choiceCountReport = choiceCountResult.report;

  // After the count: trimming moves options too.
  assessment = spreadAnswerKey(assessment).assessment;

  // MATHS NOTATION enforcement (Phase 2 §3) — the half that does not depend on
  // the model. The prompt asks for printable markup; this notices when the
  // model wrote "3/5" or "x^2" anyway, repairs what has exactly one reading,
  // and flattens whatever is left to clean plain text.
  //
  // No model call is made here. A corrective regeneration is a stated Phase 3
  // item (see the PR): the repair pass already fixes the overwhelmingly common
  // violations, and spending a second full-paper call — with the answer
  // re-verification that implies — is a cost and correctness decision that
  // wants its own change rather than riding along with the conversion work.
  // `needsRetry` is computed and RECORDED so the size of that remainder is
  // known before anyone pays for it.
  let notation = {applied: false, repaired: 0, violations: [], needsRetry: false};
  try {
    notation = await enforceNotation(assessment, {subject: inputs.subject});
    if (notation.applied) {
      const floor = await applyPlainTextFloor(assessment, {subject: inputs.subject});
      notation.flattened = floor.flattened;
      if (notation.repaired || notation.flattened || notation.violations.length) {
        // Logged, not silent: notation compliance is only monitorable over
        // time if every generation says what it had to fix.
        console.log("[generateAssessment] notation", {
          uid,
          subject: inputs.subject,
          grade: inputs.grade,
          repaired: notation.repaired,
          flattened: notation.flattened,
          unresolved: notation.violations.length,
          needsRetry: notation.needsRetry,
        });
      }
    }
  } catch (err) {
    // A notation check must never cost a teacher the paper they were billed for.
    console.error("[generateAssessment] notation enforcement failed", err);
  }

  // Curriculum-context guard (§7–9): defence-in-depth against the model
  // echoing a DIFFERENT grade/subject/framework than the teacher selected, or
  // leaking framework-incompatible fields (CBC ↔ 2013/OBC). Input validation
  // (validateInputs → classifySubjectForGrade) already blocks a wrong request;
  // this catches a wrong RESPONSE. Fail-open on omitted coordinates, fail-closed
  // on contradiction. Advisory here — folded into the acceptance state below.
  const curriculumGuard = validateCurriculumContext({
    response: assessment,
    selected: {
      framework: inputs.framework,
      grade: inputs.grade,
      subject: inputs.subject,
    },
  });
  // Hard free-preview guarantee: never return more than the preview's
  // question cap, whatever the model produced (fail-closed on the revenue
  // boundary). Header marks are restamped from the kept questions.
  let previewTruncated = false;
  if (freePreview) {
    const clamped = clampAssessmentPreview(
        assessment, FREE_PREVIEW_LIMITS.maxShortTestQuestions);
    assessment = clamped.assessment;
    previewTruncated = clamped.truncated;
  }
  // Final report on the validated paper (post-reorder), persisted + returned so
  // the studio can surface the quality summary to the teacher.
  const quality = checkAssessmentQuality(assessment,
      {grade: inputs.grade, topics: requestedTopics});
  quality.reordered = didReorder;
  // §3 — what the count enforcement actually did. Surfaced rather than silent:
  // a trim that happened invisibly looks identical to a model that got it right,
  // and the difference is what someone needs when they ask why the prompt is
  // not working. A `short` entry names a question the export gate will block.
  quality.answerChoices = choiceCountReport;
  // What notation enforcement did to this paper, carried with the quality
  // summary so it is visible rather than buried in a log line.
  quality.notation = {
    applied: notation.applied,
    repaired: notation.repaired,
    flattened: notation.flattened || 0,
    unresolved: notation.violations.length,
  };
  const totalQuestions = assessment.sections
      .reduce((sum, s) => sum + (s.questions ? s.questions.length : 0), 0);
  const sourcing = {
    fromBank: sourced.fromBank,
    generated: Math.max(0, totalQuestions - sourced.fromBank),
    marks: sourced.marks,
    scanned: sourced.scanned,
    aiCalled: true,
  };

  const tokensIn = Number(usageInfo.inputTokens || 0);
  const tokensOut = Number(usageInfo.outputTokens || 0);
  const costUsdCents = Math.round(
      ((tokensIn / 1e6) * 300) + ((tokensOut / 1e6) * 1500),
  );

  // Combine the schema-validator verdict and the curriculum guard into one
  // acceptance state (§31). Schema failures are repairable errors; a curriculum
  // mismatch is a non-repairable critical (→ "rejected"). The state is recorded
  // for observability and to mark a paper that needs a human look; it never
  // relaxes the existing flagged/complete Firestore status the studio reads.
  const acceptanceIssues = [
    ...curriculumGuard.issues,
    ...(validation.ok ? [] : [{
      path: "(root)", code: "SCHEMA_INVALID",
      message: (validation.errors || []).join("; "),
      severity: "error", repairable: true,
    }]),
  ];
  const acceptanceStatus = deriveAcceptanceState({
    issues: acceptanceIssues, allowRepairReview: true,
  });
  const guardCritical = curriculumGuard.issues.some((i) => i.severity === "critical");
  // A wrong-curriculum RESPONSE must never be saved as a clean "complete" paper,
  // even if it happens to pass the shape validator — flag it for review.
  const forceFlag = guardCritical;

  if (!validation.ok || forceFlag) {
    const flagReasons = [
      validation.ok ? "" : `Schema errors: ${validation.errors.join("; ")}`,
      guardCritical ?
        `Curriculum mismatch: ${curriculumGuard.issues.map((i) => i.message).join("; ")}` : "",
    ].filter(Boolean).join(" | ");
    await genRef.update({
      status: "flagged",
      errorMessage: flagReasons,
      acceptanceStatus,
      curriculumIssues: curriculumGuard.issues,
      output: assessment,
      outputText: String(raw || "").slice(0, 20000),
      completedAt: FieldValue.serverTimestamp(),
      tokensIn,
      tokensOut,
      costUsdCents,
      modelUsed,
      sourcing,
      quality,
      // The stated intent this paper was generated against. Saved WITH the
      // paper so the studio's checkers can report drift from it instead of
      // reporting absence, and so regenerating one question later knows which
      // slot it must refill.
      blueprint,
      // Whether the teacher confirmed this plan or the server derived it.
      blueprintSource,
    });
    // A "flagged" paper is still a real result the teacher already got and
    // was already billed for — this is a completion for idempotency
    // purposes, not a failure (no retry, no refund).
    try {
      await completeAiOperation({idempotencyKey, resultDocumentId: genRef.id, usageCharged: 1});
    } catch (opErr) {
      console.error("[generateAssessment] completeAiOperation failed (flagged)",
          {uid, generationId: genRef.id}, opErr);
    }
    return {
      generationId: genRef.id,
      assessment,
      usage,
      warning: [
        "Some fields were incomplete — please review.",
        kbWarning,
      ].filter(Boolean).join(" "),
      kbGrounded: Boolean(kbMatch),
      sourcing,
      quality,
      blueprint,
      blueprintSource,
    };
  }

  await genRef.update({
    status: "complete",
    acceptanceStatus,
    curriculumIssues: curriculumGuard.issues,
    output: assessment,
    outputText: String(raw || "").slice(0, 20000),
    tokensIn,
    tokensOut,
    costUsdCents,
    modelUsed,
    sourcing,
    quality,
    // The stated intent this paper was generated against — see the flagged path.
    blueprint,
    blueprintSource,
    completedAt: FieldValue.serverTimestamp(),
  });
  try {
    await completeAiOperation({idempotencyKey, resultDocumentId: genRef.id, usageCharged: 1});
  } catch (opErr) {
    // Best-effort — the teacher already has their paper; a failed
    // operation-record write only means a retry with this SAME key would
    // (harmlessly) re-run the reservation transaction and see "processing"
    // stuck, not that anything gets double-billed.
    console.error("[generateAssessment] completeAiOperation failed",
        {uid, generationId: genRef.id}, opErr);
  }

  // Record what this paper articulated about learner errors, so the NEXT paper on
  // these topics has real misconceptions to build distractors from (§3.3). Awaited
  // (the function must not be killed mid-write) but never allowed to fail the
  // request — the teacher's paper is already complete and saved.
  try {
    await recordMisconceptions({
      framework: inputs.framework,
      grade: inputs.grade,
      subject: inputs.subject,
      assessment,
    });
  } catch (harvestErr) {
    console.warn("[generateAssessment] misconception harvest failed",
        {uid, generationId: genRef.id}, harvestErr);
  }

  return {
    generationId: genRef.id,
    assessment,
    usage,
    warning: kbWarning || null,
    kbGrounded: Boolean(kbMatch),
    sourcing,
    quality,
    // The blueprint the paper was generated against, returned so the studio can
    // carry it onto the saved assessment and verify the paper against it.
    blueprint,
    blueprintSource,
    // Free preview markers — the studio uses these to show the honest
    // "your short test is ready, upgrade for the full paper" prompt.
    preview: freePreview ? {
      maxQuestions: FREE_PREVIEW_LIMITS.maxShortTestQuestions,
      truncated: previewTruncated,
    } : null,
  };
}

function createGenerateAssessment(anthropicApiKeySecret) {
  return onCall(
      {secrets: [anthropicApiKeySecret], timeoutSeconds: ASSESSMENT_TIMEOUT_SECONDS,
        memory: "512MiB"},
      async (request) => {
        const uid = await assertVerifiedAuth(request, "Please sign in.");
        await assertGeneratorRateLimit(request, "assessment");
        const role = await getUserRole(uid);
        if (!isStaffRole(role)) {
          throw new HttpsError(
              "permission-denied",
              "Teacher tools are available to approved teachers only.",
          );
        }
        // The AI paper maker is for trial, Pro and Max teachers (operator
        // decision, 2026-12-21). Free teachers, and ended plans, build papers
        // by hand instead, or spend a K25 top-up credit on one short test, or a
        // gifted paper on a whole one (the meter takes either below). Checked before anything is reserved or charged.
        await assertPaidTeacherPlan(uid, undefined, {allowCredit: true, tool: "assessment"});
        const apiKey = getAnthropicApiKey(anthropicApiKeySecret);
        const idempotencyKey = request.data && request.data.idempotencyKey;
        return runAssessment({uid, rawInputs: request.data, apiKey, idempotencyKey});
      },
  );
}

module.exports = {
  createGenerateAssessment, runAssessment, sanitizeInputs,
  assessmentOutputBudget, ASSESSMENT_TIMEOUT_SECONDS, STREAM_RESTART_WINDOW_MS,
  normalizeQuestionTypes,
  validateInputs,
  // Re-exported from assessmentLabels.js, which both the plan step and the
  // generator read, so existing importers keep working.
  gradeLabelFor, subjectLabelFor,
  ALLOWED_SUBJECTS, ALLOWED_GRADES,
};
