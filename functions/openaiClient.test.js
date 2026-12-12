/**
 * Node test for the model ladder in functions/openaiClient.js.
 *
 * OpenAI retired gpt-image-1 on 2026-10-23 and answered every call with
 * 400 "The model 'gpt-image-1' does not exist" — weeks of failed diagrams before
 * anyone saw it. The client now moves to a fallback model for that ONE answer,
 * and for nothing else. No network: fetch and the budget gate are stubbed, and
 * so is firebase-functions/v2/https, because CI's node-test jobs don't install
 * functions/ deps (same pattern as anthropicClient.test.js).
 *
 * Plain `node` script (repo convention).
 * Run: node functions/openaiClient.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

// The budget gate openaiClient requires at call time. Recording what it was
// asked lets the test see which model a hold was priced for and settled against.
const events = [];
const fakeTracking = {
  BUDGET_PAUSED_MESSAGE: "paused",
  beginAiImageCall: async (a) => {
    events.push(["begin", a.model]);
    return {allowed: true, reservation: {id: "r"}};
  },
  releaseAiCall: async () => {
    events.push(["release"]);
  },
  settleAiImageCall: async (a) => {
    events.push(["settle", a.model]);
  },
};

const origLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request === "firebase-functions/v2/https") return {HttpsError};
  if (request === "./aiCostTracking" && parent && /openaiClient\.js$/.test(parent.filename || "")) {
    return fakeTracking;
  }
  return origLoad.call(this, request, parent, ...rest);
};

const client = require("./openaiClient");
const {DEFAULT_OPENAI_IMAGE_MODEL: PRIMARY, FALLBACK_OPENAI_IMAGE_MODEL: FALLBACK} = client;

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

const realFetch = global.fetch;
const realConsoleError = console.error;
const errorLog = [];

function reply(status, json) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(json),
    json: async () => json,
  };
}
const imageOk = () => reply(200, {data: [{b64_json: "aW1n"}]});
const missing = (m) => reply(400, {error: {message: `The model '${m}' does not exist.`}});

function stubFetch(responses) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({url, body: JSON.parse(init.body)});
    const r = responses.shift();
    if (!r) throw new Error("unexpected extra fetch");
    return r;
  };
  return calls;
}

function reset() {
  client._resetDeadModels();
  events.length = 0;
  errorLog.length = 0;
}

async function code(promise) {
  try {
    await promise;
    return null;
  } catch (e) {
    return e;
  }
}

(async () => {
  console.error = (...a) => errorLog.push(a);
  try {
    // ── isModelMissing ───────────────────────────────────────────────────
    console.log("openaiClient (isModelMissing)");
    const observed = JSON.stringify({error: {
      message: "The model 'gpt-image-1' does not exist.", type: "invalid_request_error", code: null,
    }});
    ok("the exact answer seen when gpt-image-1 was retired (400)", client.isModelMissing(400, observed));
    ok("a model id containing full stops still matches (gpt-image-2.5-flare, gpt-image-1.5)",
      ["gpt-image-2.5-flare", "gpt-image-1.5"].every((m) =>
        client.isModelMissing(400, JSON.stringify({error: {message: `The model '${m}' does not exist.`}}))));
    ok("code model_not_found (404)",
      client.isModelMissing(404, JSON.stringify({error: {code: "model_not_found", message: "x"}})));
    ok("'does not exist or you do not have access' wording",
      client.isModelMissing(404, JSON.stringify({error: {
        message: "The model `foo` does not exist or you do not have access to it.",
      }})));
    ok("a non-JSON body is matched on its text",
      client.isModelMissing(400, "The model 'foo' does not exist"));
    ok("a content-policy 400 is NOT a missing model",
      !client.isModelMissing(400, JSON.stringify({error: {message: "Your request was rejected by the safety system."}})));
    ok("a bad-size 400 is NOT a missing model",
      !client.isModelMissing(400, JSON.stringify({error: {message: "Invalid value: '512x512'. Supported values are: '1024x1024'."}})));
    ok("401 / 403 / 429 / 500 never count, whatever the body says",
      [401, 403, 429, 500].every((s) => !client.isModelMissing(s, observed)));

    // ── the ladder ───────────────────────────────────────────────────────
    console.log("\nopenaiClient (model ladder)");
    ok("the ladder has two different rungs", PRIMARY && FALLBACK && PRIMARY !== FALLBACK);

    // 1. Primary is gone → the fallback produces the image.
    {
      reset();
      const calls = stubFetch([missing(PRIMARY), imageOk()]);
      const out = await client.callOpenAIImage("k", {prompt: "a cell"});
      ok("asks for the primary first", calls[0].body.model === PRIMARY);
      ok("moves to the fallback when the primary does not exist",
        calls.length === 2 && calls[1].body.model === FALLBACK);
      ok("returns the model that actually produced the image",
        out.model === FALLBACK && out.b64 === "aW1n");
      ok("the hold was priced for the primary and settled against the fallback",
        events[0][0] === "begin" && events[0][1] === PRIMARY &&
        events.some((e) => e[0] === "settle" && e[1] === FALLBACK));
      ok("the hold is NOT released when a later rung succeeds",
        !events.some((e) => e[0] === "release"));
      ok("the dead model is logged for ops",
        errorLog.some((a) => /model unavailable/i.test(String(a[0]))));
    }

    // 2. The dead model is remembered, so the next call does not pay for it.
    {
      events.length = 0;
      const calls = stubFetch([imageOk()]);
      await client.callOpenAIImage("k", {prompt: "a cell"});
      ok("a model known to be dead is skipped on the next call",
        calls.length === 1 && calls[0].body.model === FALLBACK);
      ok("and the hold is priced for the model that will be used",
        events[0][0] === "begin" && events[0][1] === FALLBACK);
    }

    // 3. Every rung gone → a plain message, the hold released, nothing raw.
    {
      reset();
      stubFetch([missing(PRIMARY), missing(FALLBACK)]);
      const e = await code(client.callOpenAIImage("k", {prompt: "a cell"}));
      ok("throws failed-precondition when every model is gone", e && e.code === "failed-precondition");
      ok("the message is plain language, not OpenAI's raw error",
        /Picture generation is unavailable/.test(e.message) && !/does not exist/.test(e.message));
      ok("the hold is released", events.some((x) => x[0] === "release"));

      const calls = stubFetch([imageOk()]);
      await client.callOpenAIImage("k", {prompt: "a cell"});
      ok("when every rung looks dead the next call asks OpenAI again (a model can come back)",
        calls[0].body.model === PRIMARY);
    }

    // 4. Anything else is NOT a reason to change model.
    {
      reset();
      let calls = stubFetch([reply(400, {error: {message: "Your request was rejected by the safety system."}})]);
      const e = await code(client.callOpenAIImage("k", {prompt: "a cell"}));
      ok("a content-policy 400 does not try another model", calls.length === 1);
      ok("it is reported with OpenAI's own message",
        e.code === "internal" && /\(400\)/.test(e.message) && /safety system/.test(e.message));
      ok("and releases the hold", events.some((x) => x[0] === "release"));
      calls = stubFetch([imageOk()]);
      await client.callOpenAIImage("k", {prompt: "a cell"});
      ok("and does not mark the model dead", calls[0].body.model === PRIMARY);

      reset();
      calls = stubFetch([reply(401, {error: {message: "bad key"}})]);
      const e401 = await code(client.callOpenAIImage("k", {prompt: "a cell"}));
      ok("a bad key is reported as such and never retried on another model",
        calls.length === 1 && e401.code === "failed-precondition" && /key looks invalid/.test(e401.message));

      reset();
      calls = stubFetch([reply(429, {error: {message: "slow down"}})]);
      const e429 = await code(client.callOpenAIImage("k", {prompt: "a cell"}));
      ok("a rate limit is never retried on another model",
        calls.length === 1 && e429.code === "resource-exhausted");
    }

    // 5. An explicit model is honoured, and a one-rung ladder fails at once.
    {
      reset();
      let calls = stubFetch([imageOk()]);
      await client.callOpenAIImage("k", {prompt: "x", model: "custom-image-model"});
      ok("an explicit opts.model is the first rung", calls[0].body.model === "custom-image-model");

      reset();
      calls = stubFetch([missing(FALLBACK)]);
      const e = await code(client.callOpenAIImage("k", {prompt: "x", model: FALLBACK}));
      ok("asking for the fallback by name does not try it twice",
        calls.length === 1 && e && e.code === "failed-precondition");
    }

    // ── the defaults themselves ──────────────────────────────────────────
    console.log("\nopenaiClient (defaults)");
    const RETIRED_IMAGE_MODELS = ["gpt-image-1", "gpt-image-1-mini", "gpt-image-1.5"];
    ok("neither default rung is an image model OpenAI has retired",
      ![PRIMARY, FALLBACK].some((m) => RETIRED_IMAGE_MODELS.includes(m)));

    console.log(`\nAll ${passed} assertions passed.`);
  } finally {
    console.error = realConsoleError;
    global.fetch = realFetch;
    Module._load = origLoad;
  }
})().catch((e) => {
  console.error("\nTEST FAILURE:", e && e.message);
  process.exit(1);
});
