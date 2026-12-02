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
const {
  ANTHROPIC_MODELS_API_VERSION,
  ANTHROPIC_MODELS_URL,
  OPENAI_MODELS_URL,
  GEMINI_MODELS_URL,
  keysFromEnv,
  readAnswer,
  fetchWithRetry,
  probeModel,
  probeAll,
} = require("./modelProbes");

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
