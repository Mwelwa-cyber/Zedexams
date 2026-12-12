/**
 * Node test for the deliver-the-product retry/fallback logic in
 * functions/teacherTools/anthropicClient.js.
 *
 * Teacher generators consume quota up front (assertAndIncrement runs before the
 * Claude call). Rather than refunding a burned credit when Anthropic hiccups,
 * callClaude now re-attempts across a model ladder so the teacher actually
 * receives the artifact they paid for. This covers the pure decision logic that
 * drives that behaviour — no network, dispatch is injected.
 *
 * Plain `node` script (repo convention).
 * Run: node functions/teacherTools/anthropicClient.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

// functions/ deps live in functions/node_modules, so stub the one external the
// module under test loads at import time (matches usageMeter.test.js).
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-functions/v2/https") return {HttpsError};
  return origLoad.call(this, request, ...rest);
};

const {
  isDeliverableRetry,
  buildModelLadder,
  attemptWithFallback,
  DEFAULT_MODEL,
  FALLBACK_MODEL,
} = require("./anthropicClient");

Module._load = origLoad;

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

// A failure shaped like the HttpsErrors callClaude throws — only `.code` matters.
function err(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

(async () => {
  // ── isDeliverableRetry ─────────────────────────────────────────────────
  console.log("anthropicClient (isDeliverableRetry)");
  ok("429/resource-exhausted → unavailable",
    isDeliverableRetry(err("resource-exhausted")) === "unavailable");
  ok("unavailable → unavailable",
    isDeliverableRetry(err("unavailable")) === "unavailable");
  ok("internal (bad shape) → shape",
    isDeliverableRetry(err("internal")) === "shape");
  ok("invalid-argument → null (never retried)",
    isDeliverableRetry(err("invalid-argument")) === null);
  ok("null error → null", isDeliverableRetry(null) === null);

  // ── buildModelLadder ───────────────────────────────────────────────────
  console.log("\nanthropicClient (buildModelLadder)");
  ok("primary then fallback",
    JSON.stringify(buildModelLadder("claude-sonnet-4-6")) ===
    JSON.stringify(["claude-sonnet-4-6", FALLBACK_MODEL]));
  ok("de-dupes when primary === fallback",
    JSON.stringify(buildModelLadder(FALLBACK_MODEL)) ===
    JSON.stringify([FALLBACK_MODEL]));
  ok("undefined → 2-rung ladder starting at the default model",
    buildModelLadder(undefined).length === 2 &&
    buildModelLadder(undefined)[0] === DEFAULT_MODEL);

  // ── attemptWithFallback ────────────────────────────────────────────────
  console.log("\nanthropicClient (attemptWithFallback)");

  // 1. Success first try — fallback is never touched.
  {
    const calls = [];
    const out = await attemptWithFallback({
      models: ["A", "B"],
      dispatch: (m) => {
        calls.push(m);
        return Promise.resolve({model: m, ok: true});
      },
    });
    ok("returns the first-attempt result", out.ok === true && out.model === "A");
    ok("does not touch the fallback on success", calls.join(",") === "A");
  }

  // 2. Unavailable on primary → straight to the fallback model (no re-roll).
  {
    const calls = [];
    const out = await attemptWithFallback({
      models: ["A", "B"],
      dispatch: (m) => {
        calls.push(m);
        if (m === "A") return Promise.reject(err("unavailable"));
        return Promise.resolve({model: m});
      },
    });
    ok("falls back to model B on unavailable", out.model === "B");
    ok("unavailable does NOT re-roll the primary", calls.join(",") === "A,B");
  }

  // 3. Shape error → one re-roll on the SAME model, then succeeds.
  {
    const calls = [];
    let n = 0;
    const out = await attemptWithFallback({
      models: ["A", "B"],
      dispatch: (m) => {
        calls.push(m);
        n += 1;
        if (n === 1) return Promise.reject(err("internal"));
        return Promise.resolve({model: m});
      },
    });
    ok("re-rolls a shape error then succeeds on the same model",
      out.model === "A");
    ok("the re-roll stays on the primary", calls.join(",") === "A,A");
  }

  // 4. Shape error persists on primary → moves to the fallback model.
  {
    const calls = [];
    const out = await attemptWithFallback({
      models: ["A", "B"],
      dispatch: (m) => {
        calls.push(m);
        if (m === "A") return Promise.reject(err("internal"));
        return Promise.resolve({model: m});
      },
    });
    ok("persistent shape error falls through to the fallback", out.model === "B");
    ok("primary is re-rolled exactly once before falling back",
      calls.join(",") === "A,A,B");
  }

  // 5. Non-retryable error → propagate immediately, no fallback.
  {
    const calls = [];
    let threw = null;
    try {
      await attemptWithFallback({
        models: ["A", "B"],
        dispatch: (m) => {
          calls.push(m);
          return Promise.reject(err("invalid-argument"));
        },
      });
    } catch (e) {
      threw = e;
    }
    ok("propagates a non-retryable error",
      threw && threw.code === "invalid-argument");
    ok("never tries the fallback on a non-retryable error",
      calls.join(",") === "A");
  }

  // 6. Stream already emitted tokens → must NOT retry (would double-send).
  {
    const calls = [];
    let threw = null;
    try {
      await attemptWithFallback({
        models: ["A", "B"],
        streamProgressed: () => true,
        dispatch: (m) => {
          calls.push(m);
          return Promise.reject(err("unavailable"));
        },
      });
    } catch (e) {
      threw = e;
    }
    ok("propagates when the stream already progressed",
      threw && threw.code === "unavailable");
    ok("does not re-stream after tokens were sent", calls.join(",") === "A");
  }

  // 7. Whole ladder exhausted → throws the last error seen.
  {
    let threw = null;
    try {
      await attemptWithFallback({
        models: ["A", "B"],
        dispatch: (m) =>
          Promise.reject(err(m === "A" ? "unavailable" : "internal")),
      });
    } catch (e) {
      threw = e;
    }
    ok("throws the last error after the ladder is exhausted",
      threw && threw.code === "internal");
  }

  // 8. Every rung of the default ladder must accept what tool mode sends.
  // callClaude's "tool" mode forces `tool_choice: {type: "tool"}`, and the
  // lesson-plan runners send `thinking: {type: "disabled"}`. A 5.5-generation
  // model answers both with a 400, so a rung on one is a second failure rather
  // than a safety net — and nothing but the API would say so. When the ladder
  // moves to such a model, tool mode has to stop forcing first (see the policy
  // module); this list is where that decision is recorded. Models verified to
  // take the ladder's body: the 4.x generation the studios already run on, and
  // claude-sonnet-5 (not 5.5) — Anthropic's Sonnet 5.5 migration guide lists
  // `thinking: disabled` and forced tool_choice as accepted on Sonnet 5 and
  // removed in 5.5.
  console.log("\nanthropicClient (default ladder rungs accept forced tool use)");
  {
    const ACCEPTS_FORCED_TOOL_USE = new Set([
      "claude-sonnet-4-6", "claude-sonnet-5",
      "claude-opus-4-6", "claude-opus-4-7", "claude-opus-4-8",
      "claude-haiku-4-5", "claude-haiku-4-5-20251001",
    ]);
    for (const m of buildModelLadder(undefined)) {
      ok(`default ladder rung ${m} is verified to accept forced tool use`,
        ACCEPTS_FORCED_TOOL_USE.has(m));
    }
  }

  // 9. The default fallback must not be BOOKED above the default primary.
  // callClaude reserves budget ONCE, before the ladder runs, sized for the
  // primary, then settles at the rate of whichever rung answered.
  // settleReservation never re-checks the bucket cap (aiBudgetReservation.js),
  // so a fallback that is dearer in aiCostTracking's table spends past its hold
  // and, near the monthly ceiling, past the cap. The previous default, Opus 4.8,
  // is booked at 5x a Sonnet. Scope, stated so it is not mistaken for more: this
  // pins the DEFAULT ladder only. A tool that runs its own cheaper primary
  // (several use claude-haiku-4-5) still falls back to a dearer rung than it
  // reserved for; that is a property of sizing the hold for the primary alone,
  // and it predates this default.
  console.log("\nanthropicClient (default fallback is not booked above the primary)");
  {
    const {pickRates} = require("../aiCostTracking");
    const primary = pickRates(DEFAULT_MODEL);
    const fallback = pickRates(FALLBACK_MODEL);
    for (const field of ["input", "output", "cacheCreation5m", "cacheRead"]) {
      ok(`${FALLBACK_MODEL} is booked at or below ${DEFAULT_MODEL} on ${field}`,
        fallback[field] <= primary[field]);
    }
    // Not vacuous: the table does tell the families apart, so a fallback that
    // WERE dearer would be caught by the loop above.
    ok("the price table books an Opus above a Sonnet (the check can fail)",
      pickRates("claude-opus-4-8").output > pickRates("claude-sonnet-4-6").output);
  }

  console.log(`\nAll ${passed} assertions passed.`);
})().catch((e) => {
  console.error("\nTEST FAILURE:", e && e.message);
  process.exit(1);
});
