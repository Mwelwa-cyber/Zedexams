"use strict";

/**
 * Asks each AI provider whether a model exists. I/O only: returns what was SEEN
 * (`{status, body}`, a network error, or "no key") and never a verdict — what an
 * answer means is `modelExistenceCore.classifyLookup`'s job, so it can be tested
 * without a network.
 *
 * Every call here is a read of the provider's model catalogue: no tokens are
 * generated and nothing is billed. They run lane-per-provider (a provider's
 * models one after another, the three providers side by side) so a rate limit on
 * one cannot starve another, and none of them can throw: a failure is an answer
 * of its own kind (`networkError`), which the core files under INCONCLUSIVE.
 *
 * ## One budget for the whole run
 *
 * A per-request timeout does not bound a RUN. A provider that holds every
 * connection open costs three attempts of 15 s plus 5 s of backoff — 50 s a
 * model — and a lane asks its models one after another, so four OpenAI models
 * alone are 200 s, past the function's 180 s timeout. The function would be
 * killed before it classified anything, saved its state, sent an alert or
 * stamped its heartbeat — the one outcome a monitor cannot afford, and it would
 * also have thrown away the other two providers' good answers. So every run has
 * one deadline (`PROBE_BUDGET_MS`): no attempt starts after it, an attempt's own
 * timeout is clipped to the time left, and a lookup that never got its turn is
 * an answer of its own kind (INCONCLUSIVE, "not asked") rather than a missing
 * entry. A provider that is down for days still pages — INCONCLUSIVE pages once
 * it persists — it just cannot take the other providers' verdicts down with it.
 *
 * Keys travel in headers only. Gemini's own client puts its key in the URL
 * (`?key=`); this does not, because a URL ends up in logs and error messages.
 *
 * ## The Anthropic API version is not the Messages client's
 *
 * The Messages client sends `anthropic-version: 2023-06-01`. The Models API's
 * `lifecycle` / `deprecated_at` / `retires_at` fields are documented against
 * `2026-10-21` (the version in Anthropic's own example for this endpoint), so
 * this read-only metadata call asks for that one. If a response arrives without
 * `lifecycle` the core says INCONCLUSIVE — never OK — so a version that does not
 * return it surfaces as a loud "cannot verify" and not as a quiet pass.
 */

const {anthropicFetch} = require("../anthropicFetch");
const {TRANSIENT_STATUSES} = require("./functionErrorWatchCore");
const {PROVIDER_SECRET} = require("./modelExistenceCore");

const ANTHROPIC_MODELS_URL = "https://api.anthropic.com/v1/models/";
const ANTHROPIC_MODELS_API_VERSION = "2026-10-21";
const OPENAI_MODELS_URL = "https://api.openai.com/v1/models/";
const GEMINI_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models/";

/** Per-request ceiling, so one hung provider cannot eat the function's timeout. */
const REQUEST_TIMEOUT_MS = 15_000;
/** Backoff before each retry of a transient answer, within one run. */
const RETRY_DELAYS_MS = [1_000, 4_000];
/** anthropicFetch's own retry budget (it retries 429/529/5xx with backoff). */
const ANTHROPIC_MAX_RETRIES = 2;
/**
 * Everything one run may spend ASKING. The function's own timeout is 180 s and
 * the run still has to classify, read and write its state, send an alert and
 * stamp its heartbeat afterwards, so this sits well inside it (a test reads the
 * timeout out of index.js and holds the margin). A healthy run takes seconds.
 */
const PROBE_BUDGET_MS = 100_000;
/** What a lookup that never got its turn reports (the core files it INCONCLUSIVE). */
const OUT_OF_TIME = "not asked because this run's time budget ran out first";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A timeout `AbortSignal.timeout` will take: a positive WHOLE number (it throws
 * on a fraction), no longer than the time that is left.
 */
const clipTimeout = (wantedMs, remainingMs) => Math.max(1, Math.floor(Math.min(wantedMs, remainingMs)));
/** A backoff that never sleeps past the deadline. */
const clipBackoff = (delayMs, remainingMs) => Math.max(0, Math.min(delayMs, remainingMs));

/** The provider keys, read from the runtime environment (bound Firebase secrets). */
function keysFromEnv(env = process.env) {
  const keys = {};
  for (const [provider, name] of Object.entries(PROVIDER_SECRET)) {
    const value = typeof env[name] === "string" ? env[name].trim() : "";
    keys[provider] = value || null;
  }
  return keys;
}

/** `{status, body}`; body is parsed JSON when it parses, else the raw text. */
async function readAnswer(res) {
  const text = await res.text().catch(() => "");
  let body = text;
  try {
    body = JSON.parse(text);
  } catch { /* an HTML error page, an empty body: keep the text */ }
  return {status: res.status, body};
}

/**
 * fetch with a per-request timeout and a short retry on a transient answer or no
 * answer at all, all inside one deadline (`deadlineAtMs`, on `nowFn`'s clock).
 * Returns `{status, body}` or `{networkError}`; never throws. When the deadline
 * passes it returns what the LAST attempt saw — a real error is more use to the
 * person reading the alert than "ran out of time" — or, if no attempt was ever
 * made, that it was not asked.
 */
async function fetchWithRetry(url, init, {
  fetchImpl = fetch,
  retryDelaysMs = RETRY_DELAYS_MS,
  sleepFn = sleep,
  timeoutMs = REQUEST_TIMEOUT_MS,
  nowFn = Date.now,
  deadlineAtMs = Infinity,
} = {}) {
  let last = null;
  for (let attempt = 0; ; attempt += 1) {
    const remainingMs = deadlineAtMs - nowFn();
    if (remainingMs <= 0) return last ?? {networkError: OUT_OF_TIME};
    let res;
    try {
      res = await fetchImpl(url, {...init, signal: AbortSignal.timeout(clipTimeout(timeoutMs, remainingMs))});
    } catch (err) {
      last = {networkError: err?.message || String(err)};
      if (attempt >= retryDelaysMs.length) return last;
      await sleepFn(clipBackoff(retryDelaysMs[attempt], deadlineAtMs - nowFn()));
      continue;
    }
    const answer = await readAnswer(res);
    if (TRANSIENT_STATUSES.includes(res.status) && attempt < retryDelaysMs.length) {
      last = answer;
      await sleepFn(clipBackoff(retryDelaysMs[attempt], deadlineAtMs - nowFn()));
      continue;
    }
    return answer;
  }
}

/**
 * Look one model up.
 *
 * @param {{provider: string, model: string, key: string|null, deps?: object}} args
 * @return {Promise<{noKey?: true, networkError?: string, status?: number, body?: *}>}
 */
async function probeModel({provider, model, key, deps = {}}) {
  if (!key) return {noKey: true};
  const nowFn = deps.nowFn ?? Date.now;
  const deadlineAtMs = deps.deadlineAtMs ?? Infinity;
  if (deadlineAtMs - nowFn() <= 0) return {networkError: OUT_OF_TIME};
  const id = encodeURIComponent(model);
  try {
    if (provider === "anthropic") {
      const doFetch = deps.anthropicFetchImpl ?? anthropicFetch;
      const res = await doFetch(`${ANTHROPIC_MODELS_URL}${id}`, {
        method: "GET",
        headers: {"x-api-key": key, "anthropic-version": ANTHROPIC_MODELS_API_VERSION},
        // One deadline over anthropicFetch's whole retry sequence — and never
        // longer than the run has left.
        signal: AbortSignal.timeout(
            clipTimeout((deps.timeoutMs ?? REQUEST_TIMEOUT_MS) * 3, deadlineAtMs - nowFn())),
      }, {maxRetries: ANTHROPIC_MAX_RETRIES, label: "modelExistence"});
      return await readAnswer(res);
    }
    if (provider === "openai") {
      return await fetchWithRetry(`${OPENAI_MODELS_URL}${id}`,
        {method: "GET", headers: {"Authorization": `Bearer ${key}`}}, deps);
    }
    if (provider === "gemini") {
      return await fetchWithRetry(`${GEMINI_MODELS_URL}${id}`,
        {method: "GET", headers: {"x-goog-api-key": key}}, deps);
    }
    return {networkError: `no probe exists for provider "${provider}"`};
  } catch (err) {
    return {networkError: err?.message || String(err)};
  }
}

/**
 * Look every target up, inside one shared budget (`deps.budgetMs`, default
 * `PROBE_BUDGET_MS`). Returns a map from target key to what was seen — EVERY
 * target gets an entry, including one the budget ran out before reaching.
 *
 * @param {{targets: Array<{key: string, provider: string, model: string}>,
 *   keys: Object<string, string|null>, deps?: object}} args
 */
async function probeAll({targets, keys, deps = {}}) {
  const nowFn = deps.nowFn ?? Date.now;
  const lookupDeps = {...deps, nowFn, deadlineAtMs: nowFn() + (deps.budgetMs ?? PROBE_BUDGET_MS)};
  const results = {};
  const lanes = new Map();
  for (const t of targets) {
    if (!lanes.has(t.provider)) lanes.set(t.provider, []);
    lanes.get(t.provider).push(t);
  }
  await Promise.all([...lanes.entries()].map(async ([provider, list]) => {
    for (const t of list) {
      results[t.key] = await probeModel({provider, model: t.model, key: keys[provider] ?? null, deps: lookupDeps});
    }
  }));
  return results;
}

module.exports = {
  ANTHROPIC_MODELS_API_VERSION,
  ANTHROPIC_MODELS_URL,
  OPENAI_MODELS_URL,
  GEMINI_MODELS_URL,
  REQUEST_TIMEOUT_MS,
  RETRY_DELAYS_MS,
  PROBE_BUDGET_MS,
  OUT_OF_TIME,
  keysFromEnv,
  readAnswer,
  fetchWithRetry,
  probeModel,
  probeAll,
};
