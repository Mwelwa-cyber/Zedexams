"use strict";

/**
 * Every AI model the code configures BY DEFAULT, and where it is used — the list
 * the daily model-existence check (`modelExistenceWatch.js`) looks up.
 *
 * ## Why this list exists
 *
 * A model ID is a plain string in ~40 files, so nothing in lint or the type
 * system can tell a live one from a retired one. Retirements are announced by
 * email and on a web page that nothing in this system reads: OpenAI retired
 * `gpt-image-1` on 2026-10-23 and every generated picture failed for about six
 * weeks before a person saw the error; Sonnet 4.5 retired on 2026-11-30 with the
 * same silence. This registry is what lets a scheduled function ASK the
 * providers, instead of waiting for a user to hit the 404.
 *
 * ## It is kept honest by a test, not by discipline
 *
 * `scripts/test-model-registry-coverage.mjs` scans the source for model IDs in
 * DECLARATION position (`const X_MODEL = process.env.Y || "id"`, `model: "id"`)
 * and fails in both directions: an ID the code declares that is missing here
 * (so a new model is never silently unwatched), and an entry here that no
 * declaration names any more (so the check never alerts about a model nothing
 * calls). Add a model: add a row, with a `usedBy` that tells a person what
 * breaks if it goes.
 *
 * ## What is deliberately NOT here
 *
 * - **Price-table keys** (`"claude-haiku"`, `"gpt-4o"` in aiCostTracking.js) are
 *   family prefixes for costing, not models anyone calls.
 * - **Display labels** — `usedModel || "gpt-image-1"` in generateDiagram.js is a
 *   provenance string, not an API call, which is why the scan only matches IDs
 *   in declaration position.
 * - **`aiValidation/operationRegistry.js`** — it is "descriptive, not executive"
 *   by its own header and has drifted: it still lists `gemini-2.0-flash` for the
 *   scanned-quiz import, which calls `gemini-2.5-flash` through geminiClient.js.
 *   A probe built on it would page about a model nothing calls.
 * - **ElevenLabs** (`eleven_multilingual_v2`) — a different provider with its own
 *   lookup; not probed by this check yet.
 * - **Environment overrides.** A value set in the production environment for any
 *   variable whose name contains MODEL is picked up at RUN time by
 *   `buildProbeTargets`, so an override that points at a retired model is caught
 *   even though no file in the tree names it.
 */
const MODEL_REGISTRY = Object.freeze([
  // ── Anthropic ──────────────────────────────────────────────────────────
  {
    provider: "anthropic",
    model: "claude-sonnet-4-6",
    usedBy: "the default for every teacher generator, the quiz AI and the " +
      "importers (aiService.js, scannedQuizImport.js, teacherTools/*)",
  },
  {
    provider: "anthropic",
    model: "claude-sonnet-5",
    usedBy: "the fallback rung of the teacher retry ladder " +
      "(teacherTools/anthropicClient.js)",
  },
  {
    provider: "anthropic",
    model: "claude-haiku-4-5",
    usedBy: "the Haiku-primary teacher tools (flashcards, worksheet, rubric, " +
      "suggest-answer, revise-question, question regeneration, section " +
      "revision, lesson count), picture naming and the image safety gate",
  },
  {
    provider: "anthropic",
    model: "claude-haiku-4-5-20251001",
    usedBy: "the background agents and helpers: Vex, Qix, Vigil, note " +
      "insights, paper explanations, grade classifier, paper layout pass",
  },

  // ── OpenAI ─────────────────────────────────────────────────────────────
  {
    provider: "openai",
    model: "gpt-image-2.5-flare",
    usedBy: "AI-generated pictures and diagrams, first rung (openaiClient.js)",
  },
  {
    provider: "openai",
    model: "gpt-image-2.5-sunburst",
    usedBy: "AI-generated pictures and diagrams, fallback rung (openaiClient.js)",
  },
  {
    provider: "openai",
    model: "gpt-4o-mini",
    usedBy: "short-answer marking and the scanned-quiz import fallback " +
      "(aiService.js, scannedQuizImport.js)",
  },
  {
    provider: "openai",
    model: "text-embedding-3-small",
    usedBy: "question de-duplication and the curriculum ingester (openaiEmbeddings.js)",
  },
  {
    provider: "openai",
    model: "omni-moderation-latest",
    usedBy: "learner-text moderation: screens a learner's short answer before it is " +
      "marked (contentModeration.js, quizAiHandlers.js). If it goes, the screen " +
      "fails OPEN unless MODERATION_FAIL_CLOSED=true — answers are marked " +
      "unscreened, and only an error log says so",
  },

  // ── Google Gemini ──────────────────────────────────────────────────────
  {
    provider: "gemini",
    model: "gemini-2.5-flash",
    usedBy: "Gemini text calls (geminiClient.js) and the in-app AI helpers " +
      "(src/firebase/ai.js — the build-time default; a VITE_ override is not visible here)",
  },
  {
    provider: "gemini",
    model: "gemini-2.5-flash-image",
    usedBy: "Gemini image generation (geminiImageClient.js)",
  },
]);

module.exports = {MODEL_REGISTRY};
