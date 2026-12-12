"use strict";

/**
 * The model probes' I/O behaviour, with the network faked.
 *
 * Run: node functions/monitoring/modelProbes.test.js
 *
 * What is pinned here is structural rather than clever: a key never travels in
 * a URL (a URL ends up in logs and error messages), the Anthropic call really
 * does go through `anthropicFetch` and reaches `fetch` unshaped, a transient
 * answer is retried while a 404 is not, and no probe ever throws — a failure is
 * an answer of its own kind for the core to file.
 */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {
  ANTHROPIC_MODELS_API_VERSION,
  ANTHROPIC_MODELS_URL,
  OPENAI_MODELS_URL,
  GEMINI_MODELS_URL,
  REQUEST_TIMEOUT_MS,
  PROBE_BUDGET_MS,
  OUT_OF_TIME,
  keysFromEnv,
  readAnswer,
  fetchWithRetry,
  probeModel,
  probeAll,
} = require("./modelProbes");
const {classifyLookup, OUTCOME} = require("./modelExistenceCore");

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const response = (status, body, {asText = false} = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: {get: () => null},
  text: async () => (asText || typeof body === "string" ? String(body) : JSON.stringify(body)),
});

/** A fetch double that records every call and replays scripted answers. */
function scriptedFetch(script) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({url: String(url), init});
    const next = script[Math.min(calls.length - 1, script.length - 1)];
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next() : next;
  };
  fn.calls = calls;
  return fn;
}

const noSleep = async () => {};

test("keys come from the bound secrets, trimmed, and a blank one is null", () => {
  const keys = keysFromEnv({ANTHROPIC_API_KEY: "  sk-ant-x  ", OPENAI_API_KEY: "", GEMINI_API_KEY: undefined});
  assert.deepStrictEqual(keys, {anthropic: "sk-ant-x", openai: null, gemini: null});
});

test("a non-JSON answer keeps its text and a JSON one is parsed", async () => {
  assert.deepStrictEqual(await readAnswer(response(404, "<html>Not Found</html>")),
    {status: 404, body: "<html>Not Found</html>"});
  assert.deepStrictEqual(await readAnswer(response(200, {id: "x"})), {status: 200, body: {id: "x"}});
  assert.deepStrictEqual(await readAnswer(response(204, "")), {status: 204, body: ""});
});

test("with no key a probe makes no request at all", async () => {
  const doFetch = scriptedFetch([response(200, {})]);
  for (const provider of ["anthropic", "openai", "gemini"]) {
    const r = await probeModel({provider, model: "m", key: null, deps: {fetchImpl: doFetch, anthropicFetchImpl: doFetch}});
    assert.deepStrictEqual(r, {noKey: true}, provider);
  }
  assert.strictEqual(doFetch.calls.length, 0);
});

test("ANTHROPIC: a GET to the models endpoint, key in a header, documented version, no body", async () => {
  const doFetch = scriptedFetch([response(200, {id: "claude-sonnet-4-6", lifecycle: "active"})]);
  let opts;
  const wrapped = async (url, init, o) => { opts = o; return doFetch(url, init); };
  const r = await probeModel({provider: "anthropic", model: "claude-sonnet-4-6", key: "KEY-A", deps: {anthropicFetchImpl: wrapped}});
  assert.strictEqual(r.status, 200);
  const {url, init} = doFetch.calls[0];
  assert.strictEqual(url, `${ANTHROPIC_MODELS_URL}claude-sonnet-4-6`);
  assert.strictEqual(init.method, "GET");
  assert.strictEqual(init.headers["x-api-key"], "KEY-A");
  assert.strictEqual(init.headers["anthropic-version"], ANTHROPIC_MODELS_API_VERSION);
  assert.ok(!("body" in init), "a read has no body");
  assert.ok(!url.includes("KEY-A"), "the key is never in the URL");
  assert.ok(init.signal, "a deadline is set");
  assert.strictEqual(opts.maxRetries, 2);
  assert.ok(opts.label);
});

test("ANTHROPIC: the real anthropicFetch passes the GET to fetch untouched", async () => {
  const seen = [];
  const realFetch = global.fetch;
  global.fetch = async (url, init) => { seen.push({url: String(url), init}); return response(200, {id: "claude-haiku-4-5", lifecycle: "active"}); };
  try {
    const r = await probeModel({provider: "anthropic", model: "claude-haiku-4-5", key: "K"});
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.body, {id: "claude-haiku-4-5", lifecycle: "active"});
  } finally {
    global.fetch = realFetch;
  }
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].init.method, "GET");
  assert.ok(!("body" in seen[0].init), "the request policy shapes JSON Messages bodies only; a GET is not one");
  assert.strictEqual(seen[0].init.headers["x-api-key"], "K");
});

test("OPENAI: bearer key in a header, model ID URL-encoded", async () => {
  const doFetch = scriptedFetch([response(200, {id: "x"})]);
  await probeModel({provider: "openai", model: "a b/c", key: "KEY-O", deps: {fetchImpl: doFetch, sleepFn: noSleep}});
  const {url, init} = doFetch.calls[0];
  assert.strictEqual(url, `${OPENAI_MODELS_URL}a%20b%2Fc`);
  assert.strictEqual(init.headers.Authorization, "Bearer KEY-O");
  assert.ok(!url.includes("KEY-O"));
  assert.strictEqual(init.method, "GET");
});

test("GEMINI: the key goes in x-goog-api-key and NEVER in the URL (unlike geminiClient's ?key=)", async () => {
  const doFetch = scriptedFetch([response(200, {name: "models/gemini-2.5-flash"})]);
  await probeModel({provider: "gemini", model: "gemini-2.5-flash", key: "KEY-G", deps: {fetchImpl: doFetch, sleepFn: noSleep}});
  const {url, init} = doFetch.calls[0];
  assert.strictEqual(url, `${GEMINI_MODELS_URL}gemini-2.5-flash`);
  assert.strictEqual(init.headers["x-goog-api-key"], "KEY-G");
  assert.ok(!/key=|KEY-G/.test(url), url);
});

test("a transient answer is retried, then the real one is returned", async () => {
  const doFetch = scriptedFetch([response(503, "busy"), response(429, "slow"), response(200, {id: "ok"})]);
  const delays = [];
  const r = await fetchWithRetry("https://x", {method: "GET"}, {
    fetchImpl: doFetch, retryDelaysMs: [10, 20], sleepFn: async (ms) => { delays.push(ms); },
  });
  assert.strictEqual(doFetch.calls.length, 3);
  assert.deepStrictEqual(delays, [10, 20]);
  assert.strictEqual(r.status, 200);
});

test("when the transient answer persists, the last one is returned for the core to file", async () => {
  const doFetch = scriptedFetch([response(503, "busy")]);
  const r = await fetchWithRetry("https://x", {method: "GET"}, {fetchImpl: doFetch, retryDelaysMs: [1, 1], sleepFn: noSleep});
  assert.strictEqual(doFetch.calls.length, 3, "one try plus two retries");
  assert.strictEqual(r.status, 503);
});

test("a definitive answer is never retried — a 404 stays a 404", async () => {
  for (const status of [400, 401, 403, 404]) {
    const doFetch = scriptedFetch([response(status, {error: {}})]);
    const r = await fetchWithRetry("https://x", {method: "GET"}, {fetchImpl: doFetch, retryDelaysMs: [1, 1], sleepFn: noSleep});
    assert.strictEqual(doFetch.calls.length, 1, String(status));
    assert.strictEqual(r.status, status);
  }
});

test("no answer at all is retried, then reported as a network error — never thrown", async () => {
  const doFetch = scriptedFetch([new Error("ECONNRESET")]);
  const r = await fetchWithRetry("https://x", {method: "GET"}, {fetchImpl: doFetch, retryDelaysMs: [1, 1], sleepFn: noSleep});
  assert.strictEqual(doFetch.calls.length, 3);
  assert.deepStrictEqual(r, {networkError: "ECONNRESET"});
  const recovered = await fetchWithRetry("https://x", {method: "GET"}, {
    fetchImpl: scriptedFetch([new Error("blip"), response(200, {id: "z"})]), retryDelaysMs: [1], sleepFn: noSleep,
  });
  assert.strictEqual(recovered.status, 200);
});

test("every attempt carries its own deadline", async () => {
  const doFetch = scriptedFetch([response(503, "x"), response(200, {id: "z"})]);
  await fetchWithRetry("https://x", {method: "GET"}, {fetchImpl: doFetch, retryDelaysMs: [1], sleepFn: noSleep});
  assert.ok(doFetch.calls.every((c) => c.init.signal), "each attempt has a signal");
  assert.notStrictEqual(doFetch.calls[0].init.signal, doFetch.calls[1].init.signal, "a fresh deadline per attempt");
});

/**
 * A provider that never answers, on a clock the test owns: every attempt "takes"
 * fifteen seconds and then times out, and sleeping advances the clock too. No
 * real time passes, so the property under test — a RUN is bounded — is checked
 * exactly instead of by waiting and hoping.
 */
function stalledProvider() {
  const clock = {t: 0, starts: []};
  return {
    clock,
    nowFn: () => clock.t,
    sleepFn: async (ms) => { clock.t += ms; },
    fetchImpl: async () => {
      clock.starts.push(clock.t);
      clock.t += 15_000;
      throw new Error("The operation was aborted due to timeout");
    },
  };
}

test("RUN BUDGET: retries stop at the deadline, no attempt starts after it, and the last real error is what is reported", async () => {
  const {clock, nowFn, sleepFn, fetchImpl} = stalledProvider();
  const r = await fetchWithRetry("https://x", {method: "GET"}, {fetchImpl, nowFn, sleepFn, deadlineAtMs: 20_000});
  // With no deadline this is three attempts, at 0, 16 000 and 35 000 — fifty seconds for one model.
  assert.deepStrictEqual(clock.starts, [0, 16_000]);
  assert.ok(clock.starts.every((t) => t < 20_000), "nothing is started after the deadline");
  assert.deepStrictEqual(r, {networkError: "The operation was aborted due to timeout"},
    "what the last attempt saw, not a bare 'ran out of time'");
});

test("RUN BUDGET: an attempt's own timeout is clipped to the time that is left", async () => {
  const realTimeout = AbortSignal.timeout;
  const asked = [];
  AbortSignal.timeout = (ms) => { asked.push(ms); return realTimeout.call(AbortSignal, ms); };
  try {
    const {nowFn, sleepFn, fetchImpl} = stalledProvider();
    await fetchWithRetry("https://x", {method: "GET"}, {fetchImpl, nowFn, sleepFn, deadlineAtMs: 20_000});
  } finally {
    AbortSignal.timeout = realTimeout;
  }
  assert.deepStrictEqual(asked, [15_000, 4_000], "the second attempt was given only the 4 s that were left");
});

test("RUN BUDGET: half a millisecond left is still a legal timeout — AbortSignal.timeout throws on a fraction", async () => {
  const doFetch = scriptedFetch([response(200, {id: "z"})]);
  const r = await fetchWithRetry("https://x", {method: "GET"}, {
    fetchImpl: doFetch, nowFn: () => 19_999.5, sleepFn: noSleep, deadlineAtMs: 20_000,
  });
  assert.strictEqual(r.status, 200, JSON.stringify(r));
});

test("RUN BUDGET: a transient answer at the deadline is reported as that answer, not discarded", async () => {
  const clock = {t: 0};
  const doFetch = scriptedFetch([() => { clock.t += 30_000; return response(503, {error: "busy"}); }]);
  const r = await fetchWithRetry("https://x", {method: "GET"}, {
    fetchImpl: doFetch, nowFn: () => clock.t, sleepFn: async (ms) => { clock.t += ms; }, deadlineAtMs: 20_000,
  });
  assert.strictEqual(doFetch.calls.length, 1, "no retry once the time is gone");
  assert.strictEqual(r.status, 503);
});

test("RUN BUDGET: a budget that is already spent means no request at all, for every provider", async () => {
  const doFetch = scriptedFetch([response(200, {})]);
  for (const provider of ["anthropic", "openai", "gemini"]) {
    const r = await probeModel({
      provider, model: "m", key: "k",
      deps: {fetchImpl: doFetch, anthropicFetchImpl: doFetch, nowFn: () => 10, deadlineAtMs: 5},
    });
    assert.deepStrictEqual(r, {networkError: OUT_OF_TIME}, provider);
  }
  assert.strictEqual(doFetch.calls.length, 0);
  const verdict = classifyLookup("openai", {networkError: OUT_OF_TIME});
  assert.strictEqual(verdict.outcome, OUTCOME.INCONCLUSIVE, "not asked is neither healthy nor missing");
  assert.ok(/time budget/.test(verdict.detail), verdict.detail);
});

test("RUN BUDGET: probeAll is bounded — a provider that never answers cannot starve the others, and every target is still answered", async () => {
  const {clock, nowFn, sleepFn, fetchImpl: stalled} = stalledProvider();
  const fetchImpl = async (url, init) => (String(url).startsWith(OPENAI_MODELS_URL)
    ? stalled(url, init)
    : response(200, {name: "models/g"}));
  const anthropicFetchImpl = async () => response(200, {id: "a", lifecycle: "active"});
  const targets = [
    {key: "gemini:g1", provider: "gemini", model: "g1"},
    {key: "gemini:g2", provider: "gemini", model: "g2"},
    {key: "anthropic:a1", provider: "anthropic", model: "a1"},
    ...["o1", "o2", "o3", "o4", "o5", "o6"].map((m) => ({key: `openai:${m}`, provider: "openai", model: m})),
  ];
  const results = await probeAll({
    targets,
    keys: {anthropic: "ka", openai: "ko", gemini: "kg"},
    deps: {fetchImpl, anthropicFetchImpl, nowFn, sleepFn},
  });
  assert.deepStrictEqual(Object.keys(results).sort(), targets.map((t) => t.key).sort(), "every target has an answer");
  // Unbounded, six models at fifty seconds each is 300 s against a 180 s function timeout.
  assert.ok(clock.starts.length > 0 && clock.starts.every((t) => t < PROBE_BUDGET_MS),
    `no attempt started after the budget: ${clock.starts}`);
  assert.ok(clock.t <= PROBE_BUDGET_MS + REQUEST_TIMEOUT_MS, `the run ended inside budget + one attempt (${clock.t} ms)`);
  const unreached = Object.keys(results).filter((k) => results[k].networkError === OUT_OF_TIME);
  assert.ok(unreached.length >= 1, "some lookups never got their turn, and say so");
  assert.ok(unreached.every((k) => k.startsWith("openai:")), `only the stalled provider is cut short: ${unreached}`);
  for (const k of ["gemini:g1", "gemini:g2", "anthropic:a1"]) assert.strictEqual(results[k].status, 200, k);
});

test("RUN BUDGET: the budget leaves the function at least a minute for everything after the lookups", () => {
  const indexSource = fs.readFileSync(path.join(__dirname, "..", "index.js"), "utf8");
  const options = indexSource.match(/exports\.modelExistenceCheck\s*=\s*onSchedule\(\s*\{([\s\S]*?)\n\s*\},/);
  assert.ok(options, "modelExistenceCheck is declared in index.js");
  const timeoutSeconds = Number((options[1].match(/timeoutSeconds:\s*(\d+)/) || [])[1]);
  assert.ok(timeoutSeconds > 0, "its timeoutSeconds is readable");
  const headroomMs = timeoutSeconds * 1000 - PROBE_BUDGET_MS;
  assert.ok(headroomMs >= 60_000,
    `${timeoutSeconds} s function timeout less a ${PROBE_BUDGET_MS} ms probe budget leaves ${headroomMs} ms ` +
    "to classify, read and write state, send the alert and stamp the heartbeat");
});

test("a probe cannot throw, whatever the transport does", async () => {
  const boom = async () => { throw new Error("kaboom"); };
  const a = await probeModel({provider: "anthropic", model: "m", key: "k", deps: {anthropicFetchImpl: boom}});
  assert.deepStrictEqual(a, {networkError: "kaboom"});
  const o = await probeModel({provider: "openai", model: "m", key: "k", deps: {fetchImpl: boom, retryDelaysMs: [], sleepFn: noSleep}});
  assert.deepStrictEqual(o, {networkError: "kaboom"});
  const x = await probeModel({provider: "carrier-pigeon", model: "m", key: "k"});
  assert.ok(x.networkError && /no probe/.test(x.networkError));
});

test("probeAll answers every target, runs a lane per provider, and a missing key only blinds its own provider", async () => {
  const order = [];
  const doFetch = async (url) => {
    order.push(String(url));
    return response(200, String(url).includes("anthropic") ? {id: "a", lifecycle: "active"} : {id: "o", name: "models/g"});
  };
  const targets = [
    {key: "anthropic:a1", provider: "anthropic", model: "a1"},
    {key: "anthropic:a2", provider: "anthropic", model: "a2"},
    {key: "openai:o1", provider: "openai", model: "o1"},
    {key: "gemini:g1", provider: "gemini", model: "g1"},
  ];
  const results = await probeAll({
    targets,
    keys: {anthropic: "ka", openai: "ko", gemini: null},
    deps: {anthropicFetchImpl: async (u, i) => doFetch(u, i), fetchImpl: doFetch, sleepFn: noSleep},
  });
  assert.deepStrictEqual(Object.keys(results).sort(), targets.map((t) => t.key).sort());
  assert.strictEqual(results["anthropic:a1"].status, 200);
  assert.strictEqual(results["openai:o1"].status, 200);
  assert.deepStrictEqual(results["gemini:g1"], {noKey: true}, "Gemini has no key; the others still ran");
  assert.ok(order.findIndex((u) => u.includes("a1")) < order.findIndex((u) => u.includes("a2")),
    "one provider's models are asked one after another");
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ok  ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`  FAIL ${name}\n       ${err && err.stack ? err.stack.split("\n").slice(0, 4).join("\n       ") : err}`);
    }
  }
  console.log(`\n─── ${tests.length} tests · ${tests.length - failed} passed · ${failed} failed ───`);
  if (failed) process.exit(1);
})();
