/**
 * Thin REST client for OpenAI's image-generation API (the GPT Image models).
 *
 * Every picture route renders through here — Recraft and Kie are decommissioned,
 * so generateDiagram's style selectors all land on this client.
 *
 * No SDK dep: functions/index.js loads every module, so an SDK's weight
 * would be paid by every export on every cold start.
 *
 * Public API: callOpenAIImage(apiKey, opts)
 *   - opts.prompt     — image prompt (already-sanitized by caller)
 *   - opts.size       — '1024x1024' | '1536x1024' | '1024x1536' (OpenAI sizes)
 *   - opts.quality    — 'low' | 'medium' | 'high' (default 'medium')
 *   - opts.model      — defaults to the first model in the ladder below
 *   Returns a base64-encoded PNG so the caller can stream it into
 *   Firebase Storage with the same downloadToStorage helper. We use b64
 *   rather than the URL response because the URL form is short-lived.
 *
 * MODEL LADDER. OpenAI retires image models on a schedule, and a retired one is
 * answered with 400 "The model '…' does not exist" — every call fails, not some
 * (gpt-image-1 went on 2026-10-23). So the client tries OPENAI_IMAGE_MODEL, then
 * OPENAI_IMAGE_FALLBACK_MODEL, moving on ONLY for that specific answer (never
 * for a policy refusal, a bad key, a rate limit or a timeout), and remembers a
 * dead model for the life of the instance so later calls skip it. Both models
 * must have a row in IMAGE_PRICE_USD (aiCostTracking.js): an unpriced model is
 * metered at $0, which silently drops image spend out of the monthly budget.
 */

const {HttpsError} = require("firebase-functions/v2/https");

const OPENAI_ENDPOINT = "https://api.openai.com/v1/images/generations";
// Flare and Sunburst bill at the same per-token rate (OpenAI's pricing page), so
// the primary is the fast everyday tier and the fallback the more detailed one.
const DEFAULT_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare";
const FALLBACK_MODEL =
  process.env.OPENAI_IMAGE_FALLBACK_MODEL || "gpt-image-2.5-sunburst";

const ALLOWED_OPENAI_SIZES = new Set([
  "1024x1024",
  "1536x1024", // landscape — closest match for our 1365x1024 Recraft default
  "1024x1536", // portrait
]);
const ALLOWED_OPENAI_QUALITIES = new Set(["low", "medium", "high"]);

// Image generation is slow but bounded — cap it so a hung request throws a clean
// deadline-exceeded instead of blocking the caller's await until the 300s
// function timeout kills the instance (which the SDK surfaces to the client as
// the bare code "internal"). 120s leaves room for the image download + Storage
// upload that follow within the function's window.
const OPENAI_IMAGE_TIMEOUT_MS = 120000;

const IMAGE_MODEL_UNAVAILABLE_MESSAGE =
  "Picture generation is unavailable right now — the image service has " +
  "changed and needs updating. Please try again later or contact support.";

// Models OpenAI has answered "does not exist" for. Per instance, so a retired
// model costs one failed request per cold start rather than one per generation.
const deadModels = new Set();

/**
 * True when OpenAI says the MODEL is gone (retired, or never existed) — as
 * opposed to a policy refusal, a bad size or any other 400. Only this answer
 * moves the client down the ladder.
 */
function isModelMissing(status, errBody) {
  if (status !== 400 && status !== 404) return false;
  let code = "";
  let message = "";
  try {
    const e = (JSON.parse(errBody) || {}).error || {};
    code = String(e.code || "");
    message = String(e.message || "");
  } catch {
    message = String(errBody || ""); // non-JSON body — match on the raw text
  }
  // Not `[^.]*` between the two phrases: model IDs contain full stops
  // ("gpt-image-2.5-flare"), and that pattern then misses the very models this
  // ladder is made of.
  return code === "model_not_found" ||
    /\bmodel\b[\s\S]{0,120}?\bdoes not exist\b/i.test(message);
}

/** The models to try, in order, skipping any already known to be gone. */
function modelLadder(requested) {
  const all = [...new Set([requested || DEFAULT_MODEL, FALLBACK_MODEL])]
      .filter(Boolean);
  const live = all.filter((m) => !deadModels.has(m));
  // Every rung looks dead: try them all again — a model can come back, and an
  // empty ladder would fail without ever asking OpenAI.
  return live.length ? live : all;
}

async function callOpenAIImage(apiKey, opts = {}) {
  if (!apiKey) {
    throw new HttpsError(
      "failed-precondition",
      "OpenAI API key is not configured.",
    );
  }
  const prompt = String(opts.prompt || "").slice(0, 4000);
  const size = ALLOWED_OPENAI_SIZES.has(opts.size) ? opts.size : "1536x1024";
  const quality = ALLOWED_OPENAI_QUALITIES.has(opts.quality)
    ? opts.quality
    : "medium";
  const ladder = modelLadder(opts.model);

  // Monthly spend ceiling — images are the priciest per-call spend (~$0.05
  // each) and historically bypassed the gate entirely. Reservation-based hard
  // gate: hold the flat per-image price up front (token rates would misprice
  // the GPT Image models), settle after, release on failure. Fails open so an
  // accounting glitch never blocks a generation.
  const budgetGate = require("./aiCostTracking");
  const gate = await budgetGate.beginAiImageCall({
    generationId: opts.track && opts.track.generationId,
    model: ladder[0], quality, size,
    provider: "openai",
  });
  if (!gate.allowed) {
    throw new HttpsError("resource-exhausted", budgetGate.BUDGET_PAUSED_MESSAGE);
  }
  const releaseGate = () => budgetGate.releaseAiCall({reservation: gate.reservation})
      .catch((e) => console.warn("[openaiClient] budget release failed", e));

  let res;
  let errBody = "";
  let model = ladder[0];
  for (let i = 0; i < ladder.length; i += 1) {
    model = ladder[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OPENAI_IMAGE_TIMEOUT_MS);
    try {
      res = await fetch(OPENAI_ENDPOINT, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          prompt,
          size,
          quality,
          n: 1,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      releaseGate();
      if (err && err.name === "AbortError") {
        throw new HttpsError(
          "deadline-exceeded",
          "Image generation took too long. Please try again.",
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    if (res.ok) break;
    errBody = await res.text().catch(() => "");
    if (!isModelMissing(res.status, errBody)) break;

    deadModels.add(model);
    console.error("OpenAI image model unavailable", {
      model,
      status: res.status,
      next: ladder[i + 1] || null,
      body: errBody.slice(0, 300),
    });
    if (i === ladder.length - 1) {
      releaseGate();
      throw new HttpsError("failed-precondition", IMAGE_MODEL_UNAVAILABLE_MESSAGE);
    }
  }

  if (!res.ok) {
    releaseGate();
    console.error("OpenAI image error", {status: res.status, model, body: errBody.slice(0, 400)});
    if (res.status === 401) {
      throw new HttpsError(
        "failed-precondition",
        "OpenAI key looks invalid — admin needs to rotate OPENAI_API_KEY in Firebase Secrets.",
      );
    }
    if (res.status === 403) {
      // The GPT Image models need the OpenAI organisation to be verified; a 403
      // here is an account-level problem, not a prompt problem.
      throw new HttpsError(
        "failed-precondition",
        "OpenAI rejected the image request (403) — the OpenAI account may " +
        "need organisation verification for the GPT Image models.",
      );
    }
    if (res.status === 429) {
      throw new HttpsError(
        "resource-exhausted",
        "OpenAI image API is rate-limited. Wait a moment and try again.",
      );
    }
    // Surface OpenAI's own error message (content-policy rejections, bad
    // params) so admins aren't debugging a bare status code.
    let detail = "";
    try {
      const parsed = JSON.parse(errBody);
      const m = parsed && parsed.error && parsed.error.message;
      if (m) detail = `: ${String(m).slice(0, 160)}`;
    } catch {
      // non-JSON body — the status code alone will have to do
    }
    throw new HttpsError(
      "internal",
      `OpenAI image request failed (${res.status})${detail}`,
    );
  }

  const json = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) {
    releaseGate();
    throw new HttpsError("internal", "OpenAI returned no image data.");
  }
  // Fire-and-forget settle + flat-cost rollup (never throws, never awaited):
  // reconciles the reservation to the flat per-image actual and lands the
  // spend on the meter the budget ceiling and /admin/ai-costs read.
  try {
    budgetGate.settleAiImageCall({
      reservation: gate.reservation,
      uid: (opts.track && opts.track.uid) || null,
      tool: (opts.track && opts.track.tool) || "imageGeneration",
      model, quality, size,
    }).catch((err) => console.warn("[openaiClient] budget settle failed", err));
  } catch (err) {
    console.warn("[openaiClient] image cost track failed", err);
  }
  return {b64, model, size, quality};
}

// `_resetDeadModels` is for tests only: the memo outlives a single call.
module.exports = {
  callOpenAIImage,
  ALLOWED_OPENAI_SIZES,
  DEFAULT_OPENAI_IMAGE_MODEL: DEFAULT_MODEL,
  FALLBACK_OPENAI_IMAGE_MODEL: FALLBACK_MODEL,
  isModelMissing,
  _resetDeadModels: () => deadModels.clear(),
};
