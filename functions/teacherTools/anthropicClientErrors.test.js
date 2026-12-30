/**
 * Node test: how anthropicClient reports a reply cut off by max_tokens and an
 * Anthropic API error, and what describeAiError stores for ops.
 *
 * Run: node functions/teacherTools/anthropicClientErrors.test.js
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
// How many holds the month has room for, and what was given back.
const gate = {begun: 0, room: Infinity, released: []};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-functions/v2/https") return {HttpsError};
  // callClaude loads the budget gate lazily; a no-op gate keeps this test off
  // Firestore (the gate has its own tests).
  if (request === "../aiCostTracking") {
    return {
      BUDGET_PAUSED_MESSAGE: "The monthly AI budget has been reached.",
      beginAiCall: async () => {
        gate.begun += 1;
        return gate.begun > gate.room ? {allowed: false, reservation: null} :
          {allowed: true, reservation: {id: gate.begun}};
      },
      releaseAiCall: async ({reservation}) => {
        gate.released.push(reservation.id);
      },
      settleAiCall: async () => {},
    };
  }
  return origLoad.call(this, request, ...rest);
};
const {callClaude, holdBudgetForAll, isDeliverableRetry} = require("./anthropicClient");
const {describeAiError} = require("./aiErrorDetail");
let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

const base = {
  systemPrompt: "s", messages: [{role: "user", content: "x"}],
  maxTokens: 100, temperature: 0, model: "claude-sonnet-4-6",
  toolName: "emit", toolInputSchema: {type: "object"},
};
const toolCall = () => callClaude("k", {...base, mode: "tool"});
const streamCall = () => callClaude("k", {...base, mode: "stream", onToken() {}});
const json = (status, body) => ({
  ok: status < 400, status, json: async () => body,
});
const sse = (events) => {
  const bytes = new TextEncoder().encode(
      events.map((e) => `data: ${JSON.stringify(e)}\n`).join(""));
  let sent = false;
  return {ok: true, status: 200, body: {getReader: () => ({
    read: async () => sent ? {done: true} : (sent = true, {done: false, value: bytes}),
  })}};
};
const realFetch = global.fetch;
const quiet = console.error;
console.error = () => {};

(async () => {
  console.log("anthropicClient errors");

  let calls = 0;
  global.fetch = async () => (calls++, json(200, {
    stop_reason: "max_tokens", usage: {output_tokens: 100},
    content: [{type: "tool_use", name: "emit", input: {partial: true}}],
  }));
  let e = await toolCall().catch((x) => x);
  ok("truncation costs ONE provider call, not a re-roll plus a fallback", calls === 1);
  ok("tool: max_tokens is its own error, even with a partial tool_use block",
    e.details && e.details.reason === "max_tokens");
  ok("tool: truncation says what to do",
    /fewer topics|shorter/i.test(e.message));
  const partial = await callClaude("k", {...base, mode: "tool", allowTruncated: true});
  ok("tool: a caller that asks again for the rest may take the partial reply",
    partial.stopReason === "max_tokens" && partial.parsed.partial === true);
  ok("truncation is NOT retried (re-roll and fallback would truncate again)",
    isDeliverableRetry(e) === null);
  ok("a plain internal error is still a re-rollable 'shape' error",
    isDeliverableRetry(new HttpsError("internal", "x")) === "shape");

  global.fetch = async () => sse([
    {type: "content_block_delta", delta: {type: "input_json_delta", partial_json: "{\"a\":"}},
    {type: "message_delta", delta: {stop_reason: "max_tokens"}, usage: {output_tokens: 100}},
  ]);
  e = await streamCall().catch((x) => x);
  ok("stream: max_tokens is its own error, not 'malformed'",
    e.details && e.details.reason === "max_tokens" && !/malformed/.test(e.message));

  // A stream nobody is reading may be asked for again while there is time; one
  // that is being read never is.
  const broken = [
    {type: "content_block_delta", delta: {type: "input_json_delta", partial_json: "{\"a\":"}},
    {type: "message_delta", delta: {stop_reason: "tool_use"}},
  ];
  const whole = [
    {type: "content_block_delta", delta: {type: "input_json_delta", partial_json: "{\"a\":1}"}},
    {type: "message_delta", delta: {stop_reason: "tool_use"}},
  ];
  calls = 0;
  global.fetch = async () => sse(calls++ === 0 ? broken : whole);
  e = await streamCall().catch((x) => x);
  ok("stream: a reader's stream is not run twice", calls === 1 && /malformed/.test(e.message));
  calls = 0;
  const again = await callClaude("k", {
    ...base, mode: "stream", onToken() {}, restartStreamWithinMs: 60_000,
  });
  ok("stream: an unread stream that came back malformed is asked for again",
    calls === 2 && again.parsed.a === 1);

  global.fetch = async () => json(404, {error: {type: "not_found_error", message: "model: x"}});
  e = await toolCall().catch((x) => x);
  ok("API error keeps the friendly message", /temporarily unavailable/.test(e.message));
  ok("API error carries status + type for ops",
    e.details.status === 404 && e.details.type === "not_found_error");
  const stored = describeAiError(e);
  ok("describeAiError appends the real cause", /status 404/.test(stored) &&
    /not_found_error/.test(stored) && /temporarily unavailable/.test(stored));

  ok("a fetch failure's reason is stored",
    /fetch_failed.*socket hang up/.test(describeAiError(new HttpsError(
        "unavailable", "AI is temporarily unavailable.",
        {reason: "fetch_failed", apiMessage: "socket hang up"}))));

  ok("describeAiError tolerates plain errors and strings",
    describeAiError(new Error("boom")) === "boom" && describeAiError("x") === "x");
  ok("describeAiError caps length",
    describeAiError(new Error("y".repeat(900))).length === 500);

  // Several calls that are only useful together are held for together.
  Object.assign(gate, {begun: 0, room: 2, released: []});
  const three = [{maxTokens: 10}, {maxTokens: 20}, {maxTokens: 30}];
  const refused = await holdBudgetForAll(three).catch((x) => x);
  ok("one hold refused: all are refused, with the month's limit as the reason",
    refused.code === "resource-exhausted" && /monthly AI budget/.test(refused.message));
  ok("…and the holds already given are handed back",
    gate.released.sort().join() === "1,2");
  Object.assign(gate, {begun: 0, room: 3, released: []});
  const holds = await holdBudgetForAll(three);
  ok("room for all: one hold for each call", holds.length === 3 && gate.released.length === 0);
  global.fetch = async () => json(400, {error: {type: "invalid_request_error", message: "no"}});
  await callClaude("k", {...base, mode: "tool", budgetHold: holds[1]}).catch(() => {});
  ok("a call given its hold takes no second one, and hands that one back when it fails",
    gate.begun === 3 && gate.released.join() === "2");

  console.error = quiet;
  global.fetch = realFetch;
  Module._load = origLoad;
  console.log(`\nAll ${passed} assertions passed.`);
})().catch((x) => {
  console.error = quiet;
  console.error("\nTEST FAILURE:", x && x.message);
  process.exit(1);
});
