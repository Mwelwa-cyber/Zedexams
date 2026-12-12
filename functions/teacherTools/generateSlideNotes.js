/**
 * generateVisualNotes — HTTPS callable Cloud Function.
 *
 * Produces a LEARNER-facing illustrated slide deck ("Chalkie-style" visual
 * notes) for a Zambian CBC topic, in two passes inside one call:
 *
 *   Pass 1 (text)   — Claude (Sonnet) emits the deck structure + an
 *                     `imagePrompt` for every visual slide. No image URLs yet.
 *   Pass 2 (images) — for each imagePrompt, call the diagram generator
 *                     (OpenAI gpt-image-1) and write the resulting Storage URL
 *                     back into the slide. Sequential + quota-gated so one
 *                     failed/over-quota image degrades to text-only rather than
 *                     failing the whole deck.
 *
 * Admin-only (isStaffRole). Writes a PRIVATE draft to `aiGenerations` with
 * `tool: 'slide_notes'`; a human publishes it into the learner-visible
 * `lessons` collection separately (direct admin flow — see the publish helper
 * in the Notes Studio).
 *
 * Cost note: ~10 images per deck × ~$0.06 (gpt-image-1 medium) ≈ $0.60/deck,
 * paid once at generation time, gated to admins.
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
const {validateSlideNotes, forEachImageTarget} = require("./slideNotesSchema");
const {PROMPT_VERSION, SYSTEM_PROMPT, buildUserPrompt} =
  require("./slideNotesPrompt");
const {assertAndIncrement} = require("./usageMeter");
const {runGenerateDiagram} = require("./generateDiagram");

const SLIDE_NOTES_MODEL = process.env.SLIDE_NOTES_MODEL || "claude-sonnet-4-6";

// gpt-image-1 medium is ~$0.06 per image; mirror that for the per-deck estimate.
const IMAGE_COST_CENTS = 6;

// Image generation tuning. gpt-image-1 round-trips (generate + download to
// Storage) can take 20-40s each, so generating ~10 sequentially blew past the
// 300s function timeout and the instance was killed (surfacing to the client
// as a bare "internal"). We instead generate with bounded concurrency and a
// wall-clock budget: once the budget is spent we stop launching new images and
// return the deck with whatever finished — the rest stay text-only, which the
// learner reader already renders cleanly.
const IMAGE_CONCURRENCY = 4;
// Stop launching new images after this. Budget + a worst-case ~40s in-flight
// gpt-image-1 tail + the upfront Claude call must all fit under the 300s
// function timeout, so keep this comfortably below it.
const IMAGE_PHASE_BUDGET_MS = 180_000;

// Permissive top-level shape — validateSlideNotes() does the strict checking.
// Forcing tool use eliminates "AI returned non-JSON" parse failures.
const SLIDE_NOTES_TOOL_SCHEMA = {
  type: "object",
  description: "A learner-facing illustrated slide deck for a Zambian CBC topic.",
  additionalProperties: true,
  properties: {
    header: {type: "object", additionalProperties: true},
    slides: {type: "array", items: {type: "object", additionalProperties: true}},
  },
};

// Reuse the same allowlists the teacher-notes generator enforces.
const ALLOWED_GRADES = new Set([
  "ECE", "ECE_N", "ECE_R", "G1", "G2", "G3", "G4", "G5", "G6", "G7",
  "G8", "G9", "G10", "G11", "G12",
  "F1", "F2", "F3", "F4",
]);
const ALLOWED_SUBJECTS = new Set([
  "mathematics", "english", "integrated_science", "social_studies",
  "literacy", "numeracy", "cinyanja", "zambian_language",
  "creative_and_technology_studies",
  "physical_education", "religious_education", "civic_education",
  "biology", "chemistry", "physics", "geography", "history",
  "environmental_science", "technology_studies", "home_economics",
  "expressive_arts",
  // CBC 2023 Forms 1-4 subjects the Syllabus Studio exposes as their own
  // canonical keys (Agricultural Science and Art & Design are shared with
  // the 2013 syllabus).
  "agricultural_science", "art_and_design",
  "commerce_and_principles_of_accounts",
  "design_and_technology_studies", "music_and_creative_arts",
  // ── The 2026-07 subject split ──────────────────────────────────────────
  // Canonical keys carved out of shared ones, each its own examinable subject
  // with its own numbering (see src/utils/subjectSplitClassifier.js). The
  // pre-split spellings above are kept so a saved pick still passes.
  "commerce", "principles_of_accounts",
  "food_and_nutrition", "fashion_and_fabrics", "mathematics_ii",
  "literature_in_english",
  // The 2013 senior RE split: two separately examined ECZ syllabi.
  "religious_education_2044", "religious_education_2046",
  // Not previously listed here, so this generator rejected the pick outright.
  "hospitality_management",
]);
const ALLOWED_LANGUAGES = new Set([
  "english", "bemba", "nyanja", "tonga", "lozi", "kaonde", "lunda", "luvale",
]);

function sanitizeInputs(raw = {}) {
  const s = (v, max) => (typeof v === "string" ?
    v.replace(/\u0000/g, "").trim().slice(0, max) : "");
  const grade = s(raw.grade, 10).toUpperCase().replace(/\s+/g, "");
  const subject = s(raw.subject, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const language = s(raw.language || "english", 20).toLowerCase();
  return {
    grade,
    subject,
    topic: s(raw.topic, 160),
    subtopic: s(raw.subtopic, 200),
    language: ALLOWED_LANGUAGES.has(language) ? language : "english",
    instructions: s(raw.instructions, 500),
  };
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
  return errs;
}

/**
 * Pass 2 — turn each slide's imagePrompt into an illustration.
 *
 * Two phases so the callable always returns before its timeout:
 *   1. Reserve monthly image quota sequentially (fast Firestore writes), up to
 *      the cap. This keeps the transactional meter free of write contention.
 *   2. Generate the reserved images with bounded concurrency under a wall-clock
 *      budget. When the budget runs out we stop launching new ones; unfinished
 *      slides stay text-only.
 *
 * Mutates `deck` in place. Never throws — image trouble degrades the deck to
 * (partial) text rather than failing generation.
 */
async function enrichDeckImages({uid, deckId, deck, openaiKey}) {
  const targets = [];
  forEachImageTarget(deck, (t) => targets.push(t));

  // All illustrations render via ChatGPT / gpt-image-1 (full-colour, closer to
  // the reference decks). Recraft was decommissioned, so a missing OpenAI key
  // means no image provider at all.
  const provider = "openai";
  const haveKey = Boolean(openaiKey);

  // No image key at all → skip fast and return a clean text-only deck rather
  // than firing N doomed calls.
  if (!haveKey) {
    return {
      requested: targets.length, generated: 0, failed: 0,
      quotaReached: false, skipped: true,
    };
  }

  // Phase 1 — reserve quota sequentially (cheap, avoids meter contention).
  const reserved = [];
  let quotaReached = false;
  for (const target of targets) {
    try {
      await assertAndIncrement(uid, "slide_notes_images");
      reserved.push(target);
    } catch (err) {
      if (err instanceof HttpsError && err.code === "failed-precondition") {
        quotaReached = true;
        break;
      }
      throw err;
    }
  }

  // Phase 2 — generate concurrently under a wall-clock budget.
  const subdir = `slide-notes-images/${uid}/${deckId}`;
  const deadline = Date.now() + IMAGE_PHASE_BUDGET_MS;
  let generated = 0;
  let failed = 0;
  let timedOut = false;
  let next = 0;

  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= reserved.length) return;
      // Out of time — leave the remaining slides text-only and bail so the
      // callable can return before the function timeout kills it.
      if (Date.now() > deadline) {
        timedOut = true;
        return;
      }
      const target = reserved[i];
      try {
        const {url} = await runGenerateDiagram({
          uid,
          rawInputs: {
            prompt: target.imagePrompt,
            style: "line_art", // ignored by the openai provider
            size: "1365x1024",
            provider,
          },
          openaiKey,
          storageSubdir: subdir,
        });
        if (url) {
          target.imageUrl = url;
          generated += 1;
        } else {
          failed += 1;
        }
      } catch (err) {
        // One bad image shouldn't sink the deck — leave it text-only.
        console.warn("slide-notes image generation failed", {
          deckId,
          message: err && err.message,
        });
        failed += 1;
      }
    }
  };

  const poolSize = Math.min(IMAGE_CONCURRENCY, reserved.length);
  await Promise.all(Array.from({length: poolSize}, () => worker()));

  return {requested: targets.length, generated, failed, quotaReached, timedOut};
}

async function runSlideNotes({uid, rawInputs, apiKey, openaiKey}) {
  const inputs = sanitizeInputs(rawInputs || {});

  const inputErrors = validateInputs(inputs);
  if (inputErrors.length > 0) {
    throw new HttpsError("invalid-argument", inputErrors.join(" "));
  }

  const {contextBlock, kbMatch, kbWarning, kbVersion} = await resolveCbcContext({
    grade: inputs.grade,
    subject: inputs.subject,
    topic: inputs.topic,
    subtopic: inputs.subtopic,
    ownerUid: uid,
  });

  const usage = await assertAndIncrement(uid, "slide_notes");

  const genRef = getFirestore().collection("aiGenerations").doc();
  await genRef.set({
    ownerUid: uid,
    tool: "slide_notes",
    inputs,
    output: null,
    outputText: "",
    modelUsed: SLIDE_NOTES_MODEL,
    promptVersion: PROMPT_VERSION,
    kbVersion,
    tokensIn: 0,
    tokensOut: 0,
    costUsdCents: 0,
    imageCount: 0,
    status: "generating",
    errorMessage: null,
    createdAt: FieldValue.serverTimestamp(),
    completedAt: null,
    teacherEdited: false,
    exportedFormats: [],
    visibility: "private",
  });

  const userPrompt = buildUserPrompt(inputs);

  let parsed = null;
  let raw = "";
  let usageInfo = {inputTokens: 0, outputTokens: 0};
  let modelUsed = SLIDE_NOTES_MODEL;
  try {
    const response = await callClaude(apiKey, {
      track: {uid, tool: "slideNotes"},
      systemPrompt: SYSTEM_PROMPT,
      cbcContextBlock: contextBlock,
      messages: [{role: "user", content: userPrompt}],
      maxTokens: 6000,
      temperature: 0.5,
      model: SLIDE_NOTES_MODEL,
      mode: "tool",
      toolName: "emit_slide_notes",
      toolDescription:
        "Emit the complete learner slide deck as a single structured object. " +
        "Do not include any prose or commentary outside this tool call.",
      toolInputSchema: SLIDE_NOTES_TOOL_SCHEMA,
    });
    parsed = response.parsed;
    raw = response.text || "";
    usageInfo = response.usage || usageInfo;
    modelUsed = response.model || modelUsed;
  } catch (err) {
    await genRef.update({
      status: "failed",
      errorMessage: describeAiError(err),
    });
    throw err;
  }

  const validation = validateSlideNotes(parsed);
  const deck = validation.value;

  const tokensIn = Number(usageInfo.inputTokens || 0);
  const tokensOut = Number(usageInfo.outputTokens || 0);
  // Sonnet pricing: ~$3/M input, $15/M output.
  const textCostCents = Math.round(
    ((tokensIn / 1e6) * 300) + ((tokensOut / 1e6) * 1500),
  );

  // If the deck structure is unusable, flag and bail before spending on images.
  if (!validation.ok || !deck || !Array.isArray(deck.slides) || deck.slides.length === 0) {
    await genRef.update({
      status: "flagged",
      errorMessage: `Schema errors: ${(validation.errors || []).join("; ")}`,
      output: deck || null,
      outputText: String(raw || "").slice(0, 20000),
      completedAt: FieldValue.serverTimestamp(),
      tokensIn,
      tokensOut,
      costUsdCents: textCostCents,
      modelUsed,
    });
    return {
      generationId: genRef.id,
      deck,
      usage,
      warning: [
        "The deck structure was incomplete — please review.",
        kbWarning,
      ].filter(Boolean).join(" "),
      kbGrounded: Boolean(kbMatch),
    };
  }

  // Pass 2 — generate illustrations. Degrades gracefully on failure/quota.
  let imageStats = {requested: 0, generated: 0, failed: 0, quotaReached: false};
  try {
    imageStats = await enrichDeckImages({
      uid,
      deckId: genRef.id,
      deck,
      openaiKey,
    });
  } catch (err) {
    // Unexpected enrichment error — keep the text deck, note the problem.
    console.error("slide-notes enrichment crashed", {deckId: genRef.id, err});
  }

  const imageCostCents = imageStats.generated * IMAGE_COST_CENTS;

  const imageWarnings = [];
  if (imageStats.skipped) {
    imageWarnings.push(
      "Illustrations are not configured yet — saved as a text-only deck.",
    );
  }
  if (imageStats.quotaReached) {
    imageWarnings.push(
      "Monthly image quota reached — some slides were left without illustrations.",
    );
  }
  if (imageStats.timedOut) {
    imageWarnings.push(
      "Some illustrations took too long and were left as text — you can regenerate to try again.",
    );
  }
  if (imageStats.failed > 0) {
    imageWarnings.push(
      `${imageStats.failed} illustration(s) could not be generated.`,
    );
  }

  await genRef.update({
    status: "complete",
    output: deck,
    outputText: String(raw || "").slice(0, 20000),
    tokensIn,
    tokensOut,
    costUsdCents: textCostCents + imageCostCents,
    imageCount: imageStats.generated,
    modelUsed,
    completedAt: FieldValue.serverTimestamp(),
  });

  return {
    generationId: genRef.id,
    deck,
    usage,
    imageStats,
    warning: [kbWarning, ...imageWarnings].filter(Boolean).join(" ") || null,
    kbGrounded: Boolean(kbMatch),
  };
}

function createGenerateSlideNotes(
    anthropicApiKeySecret, openaiApiKeySecret) {
  const secrets = [anthropicApiKeySecret];
  if (openaiApiKeySecret) secrets.push(openaiApiKeySecret);
  return onCall(
    // Images generate with bounded concurrency under a wall-clock budget, but
    // still allow the full 5-minute ceiling. 512MiB is plenty (we stream PNGs).
    {secrets, timeoutSeconds: 300, memory: "512MiB"},
    async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in.");
      await assertGeneratorRateLimit(request, "slide_notes");
      const role = await getUserRole(uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Visual notes are available to approved staff only.",
        );
      }
      const apiKey = getAnthropicApiKey(anthropicApiKeySecret);
      const openaiKey = openaiApiKeySecret ?
        (openaiApiKeySecret.value() || process.env.OPENAI_API_KEY || "") :
        (process.env.OPENAI_API_KEY || "");
      try {
        return await runSlideNotes({
          uid, rawInputs: request.data, apiKey, openaiKey,
        });
      } catch (err) {
        if (err instanceof HttpsError) throw err;
        console.error("generateVisualNotes unexpected error", {uid, err});
        const detail = err && err.message ? err.message : "unknown error";
        throw new HttpsError("internal", `Visual notes generation failed: ${detail}`);
      }
    },
  );
}

module.exports = {createGenerateSlideNotes, runSlideNotes, enrichDeckImages};
