"use strict";

/**
 * The model-existence check end to end, with Firestore, the providers and the
 * alert channel faked — the real decision logic, the real state document shape,
 * the real alert wiring.
 *
 * Run: node functions/monitoring/modelExistenceWatch.test.js
 *
 * The properties that matter: an alert that reached no channel is NOT recorded as
 * sent; a known problem that is merely cooling down is not recorded as "clean";
 * a run that could see nothing says it was blind; and no API key ever reaches an
 * alert, the state document or the heartbeat.
 */
const assert = require("node:assert");
const {runModelExistenceCheck, STATE_DOC, HEARTBEAT_DOC} = require("./modelExistenceWatch");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2030, 0, 2, 5, 11);
const iso = (ms) => new Date(ms).toISOString();

const REGISTRY = [
  {provider: "anthropic", model: "claude-sonnet-4-6", usedBy: "teacher tools"},
  {provider: "anthropic", model: "claude-haiku-4-5", usedBy: "the small tools"},
  {provider: "openai", model: "gpt-image-2.5-flare", usedBy: "pictures"},
  {provider: "openai", model: "gpt-4o-mini", usedBy: "marking"},
  {provider: "gemini", model: "gemini-2.5-flash", usedBy: "Gemini text"},
];
const KEYS_ENV = {ANTHROPIC_API_KEY: "KEY-ANTHROPIC-SECRET", OPENAI_API_KEY: "KEY-OPENAI-SECRET", GEMINI_API_KEY: "KEY-GEMINI-SECRET"};

const okBody = (provider, model) => provider === "anthropic" ? {type: "model", id: model, lifecycle: "active"} :
  provider === "openai" ? {id: model, object: "model"} : {name: `models/${model}`};

/** Every target answers "found" unless overridden by key. */
const probes = (overrides = {}) => async ({targets}) => {
  const out = {};
  for (const t of targets) out[t.key] = overrides[t.key] ?? {status: 200, body: okBody(t.provider, t.model)};
  return out;
};

function fakeDb({state = null, heartbeat = null, failRead = false} = {}) {
  const store = {state, heartbeat, stateWrites: 0};
  return {
    _store: store,
    doc(path) {
      if (path === HEARTBEAT_DOC) {
        return {
          async get() { return {exists: store.heartbeat != null, data: () => store.heartbeat}; },
          async set(data, opts) { store.heartbeat = opts?.merge ? {...(store.heartbeat ?? {}), ...data} : data; },
        };
      }
      assert.strictEqual(path, STATE_DOC, `unexpected document ${path}`);
      return {
        async get() {
          if (failRead) throw new Error("firestore down");
          return {exists: store.state != null, data: () => store.state};
        },
        async set(data) { store.state = data; store.stateWrites += 1; },
      };
    },
  };
}

function alerts(result = {delivered: true, sent: true}) {
  const sent = [];
  return {sent, fn: async (msg) => { sent.push(msg); return typeof result === "function" ? result(msg) : result; }};
}

const run = (db, a, over = {}) => runModelExistenceCheck({
  db, now: T0, sendOpsAlert: a.fn, env: {...KEYS_ENV}, registry: REGISTRY, probeAll: probes(), ...over,
});

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("the first run reports in full — and an unbroken fleet is recorded clean afterwards", async () => {
  const db = fakeDb();
  const a = alerts();
  const first = await run(db, a);
  assert.strictEqual(a.sent.length, 1, "one welcome report");
  assert.strictEqual(a.sent[0].severity, "info");
  assert.ok(/live/.test(a.sent[0].title));
  assert.ok(a.sent[0].lines.join("\n").includes("gpt-image-2.5-flare"), "it lists what it saw");
  assert.strictEqual(first.firstRun, true);
  assert.ok(db._store.state.firstRunReportedAt);
  assert.strictEqual(db._store.heartbeat.checkedAt, iso(T0));
  assert.strictEqual(db._store.heartbeat.outcome, "alerted");
  assert.strictEqual(db._store.heartbeat.lastSuccessAt, iso(T0));

  const a2 = alerts();
  const second = await run(db, a2, {now: T0 + DAY});
  assert.strictEqual(a2.sent.length, 0, "the next quiet day says nothing");
  assert.strictEqual(second.outcome, "clean");
  assert.strictEqual(db._store.heartbeat.outcome, "clean");
  assert.strictEqual(db._store.heartbeat.checkedAt, iso(T0 + DAY), "but the heartbeat still proves it ran");
});

test("a retired model on HTTP 200 raises a critical alert naming it", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const a = alerts();
  const key = "anthropic:claude-sonnet-4-6";
  await run(db, a, {probeAll: probes({[key]: {status: 200, body: {id: "claude-sonnet-4-6", lifecycle: "retired"}}})});
  assert.strictEqual(a.sent.length, 1);
  assert.strictEqual(a.sent[0].severity, "critical");
  const text = a.sent[0].lines.join("\n");
  assert.ok(text.includes("claude-sonnet-4-6") && text.includes("RETIRED") && text.includes("teacher tools"));
  assert.ok(db._store.state.models[key].lastAlertAt, "the alert is recorded as sent");
});

test("a known problem inside its cooldown is silent — and the heartbeat does NOT call that clean", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const retired = {[("anthropic:claude-sonnet-4-6")]: {status: 200, body: {id: "x", lifecycle: "retired"}}};
  await run(db, alerts(), {probeAll: probes(retired)});
  const a2 = alerts();
  const second = await run(db, a2, {now: T0 + 2 * HOUR, probeAll: probes(retired)});
  assert.strictEqual(a2.sent.length, 0);
  assert.strictEqual(second.outcome, "problems_known");
  assert.strictEqual(db._store.heartbeat.outcome, "problems_known");
  const third = await run(db, a2, {now: T0 + 21 * HOUR, probeAll: probes(retired)});
  assert.strictEqual(a2.sent.length, 1, "and the next daily run repeats it");
  assert.strictEqual(third.outcome, "alerted");
});

test("an alert that reached NO channel is not recorded as sent, fails the run, and is repeated", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const key = "openai:gpt-4o-mini";
  const gone = {[key]: {status: 404, body: {error: {code: "model_not_found", message: "does not exist"}}}};
  const dead = alerts({delivered: false, sent: false});
  await assert.rejects(() => run(db, dead, {probeAll: probes(gone)}), /reached no channel/);
  assert.strictEqual(db._store.state.models[key].lastAlertAt, null, "not recorded as announced");
  assert.strictEqual(db._store.heartbeat.outcome, "alert_undelivered");
  assert.strictEqual(db._store.heartbeat.lastSuccessAt, undefined, "an undelivered run is not a success");
  const live = alerts();
  await run(db, live, {now: T0 + HOUR, probeAll: probes(gone)});
  assert.strictEqual(live.sent.length, 1, "an hour later, with the channel back, it is said");
});

test("an undelivered FIRST report is still owed", async () => {
  const db = fakeDb();
  await assert.rejects(() => run(db, alerts({delivered: false}), {}), /reached no channel/);
  assert.strictEqual(db._store.state.firstRunReportedAt, undefined);
  const a = alerts();
  await run(db, a, {now: T0 + HOUR});
  assert.strictEqual(a.sent.length, 1);
  assert.ok(/live/.test(a.sent[0].title));
});

test("a double that returns nothing is treated as delivered; only an explicit false is an outage", async () => {
  const db = fakeDb();
  const sent = [];
  await run(db, {fn: async (m) => { sent.push(m); }});
  assert.strictEqual(sent.length, 1);
  assert.ok(db._store.state.firstRunReportedAt);
});

test("a run that could see nothing records itself as BLIND, not as a success", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const everything = async ({targets}) => Object.fromEntries(targets.map((t) => [t.key, {networkError: "ENOTFOUND"}]));
  const a = alerts();
  const first = await run(db, a, {probeAll: everything});
  assert.strictEqual(first.blind, true);
  assert.strictEqual(db._store.heartbeat.outcome, "blind");
  assert.strictEqual(db._store.heartbeat.lastSuccessAt, undefined);
  assert.strictEqual(a.sent.length, 0, "one blind day is not news");

  const second = await run(db, a, {now: T0 + DAY, probeAll: everything});
  assert.strictEqual(a.sent.length, 1, "two in a row is");
  assert.strictEqual(a.sent[0].severity, "warning");
  assert.ok(/VERIFIED/.test(a.sent[0].lines.join("\n")));
  assert.strictEqual(second.blind, true);
});

test("a missing provider key is reported as a gap in the check, not skipped", async () => {
  const db = fakeDb();
  const a = alerts();
  const env = {...KEYS_ENV};
  delete env.GEMINI_API_KEY;
  const noGemini = async ({targets, keys}) => Object.fromEntries(targets.map((t) => [t.key,
    keys[t.provider] ? {status: 200, body: okBody(t.provider, t.model)} : {noKey: true}]));
  await run(db, a, {env, probeAll: noGemini});
  const text = a.sent[0].lines.join("\n");
  assert.ok(/no key/.test(text) && text.includes("gemini-2.5-flash"), "the first report admits what it could not check");
});

test("a production override pointing at a dead model is found, and named by its variable", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const a = alerts();
  const gone = {"openai:gpt-image-1": {status: 404, body: {error: {code: "model_not_found", message: "The model 'gpt-image-1' does not exist"}}}};
  await run(db, a, {env: {...KEYS_ENV, OPENAI_IMAGE_MODEL: "gpt-image-1"}, probeAll: probes(gone)});
  assert.strictEqual(a.sent.length, 1);
  const text = a.sent[0].lines.join("\n");
  assert.ok(text.includes("gpt-image-1") && text.includes("OPENAI_IMAGE_MODEL"));
  assert.strictEqual(a.sent[0].severity, "critical");
});

test("an unreadable state document is a first run, never a crash", async () => {
  const db = fakeDb({failRead: true});
  const a = alerts();
  const r = await run(db, a);
  assert.strictEqual(r.firstRun, true);
  assert.strictEqual(a.sent.length, 1);
});

test("the alert call carries the same SMTP and webhook wiring as the other monitors", async () => {
  const saved = {};
  const set = {EMAIL_SMTP_USER: "ops@example.test", EMAIL_SMTP_PASSWORD: "pw", OPS_ALERT_EMAILS: "a@example.test", ADMIN_EMAILS: "b@example.test", OPS_ALERT_WEBHOOK_URL: "https://hooks.example.test/x"};
  for (const [k, v] of Object.entries(set)) { saved[k] = process.env[k]; process.env[k] = v; }
  try {
    const a = alerts();
    await run(fakeDb(), a);
    const m = a.sent[0];
    assert.strictEqual(m.smtpUser, set.EMAIL_SMTP_USER);
    assert.strictEqual(m.smtpPassword, set.EMAIL_SMTP_PASSWORD);
    assert.strictEqual(m.opsAlertEmails, set.OPS_ALERT_EMAILS);
    assert.strictEqual(m.adminEmails, set.ADMIN_EMAILS);
    assert.strictEqual(m.webhookUrl, set.OPS_ALERT_WEBHOOK_URL);
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test("NO API key reaches an alert, the state document or the heartbeat — even when a provider echoes one", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const a = alerts();
  const echo = {error: {message: "Incorrect API key provided: KEY-OPENAI-SECRET (sk-proj-AAAAAAAAAAAAAAAA)"}};
  const bad = async ({targets}) => Object.fromEntries(targets.map((t) => [t.key,
    t.provider === "openai" ? {status: 401, body: echo} : {networkError: "connect failed using KEY-ANTHROPIC-SECRET sk-ant-api03-BBBBBBBBBB"}]));
  await run(db, a, {probeAll: bad});
  await run(db, a, {now: T0 + DAY, probeAll: bad});
  const everything = JSON.stringify([a.sent, db._store.state, db._store.heartbeat]);
  for (const secret of ["KEY-OPENAI-SECRET", "KEY-ANTHROPIC-SECRET", "KEY-GEMINI-SECRET", "AAAAAAAAAAAA", "BBBBBBBBBB"]) {
    assert.ok(!everything.includes(secret), `${secret} leaked`);
  }
});

test("the probe layer is handed the targets and the keys the runtime environment holds", async () => {
  let seen;
  await run(fakeDb(), alerts(), {
    env: {...KEYS_ENV, GEMINI_MODEL: "gemini-2.5-flash"},
    probeAll: async (args) => { seen = args; return probes()(args); },
  });
  assert.strictEqual(seen.targets.length, REGISTRY.length, "an override of a registered model adds no target");
  assert.deepStrictEqual(seen.keys, {anthropic: "KEY-ANTHROPIC-SECRET", openai: "KEY-OPENAI-SECRET", gemini: "KEY-GEMINI-SECRET"});
  const gem = seen.targets.find((t) => t.model === "gemini-2.5-flash");
  assert.deepStrictEqual(gem.envNames, ["GEMINI_MODEL"], "but the override is noted against it");
});

test("a deprecation arrives with its countdown before the model stops working", async () => {
  const db = fakeDb({state: {firstRunReportedAt: iso(T0 - DAY), models: {}}});
  const a = alerts();
  const key = "anthropic:claude-sonnet-4-6";
  const dep = {[key]: {status: 200, body: {id: "claude-sonnet-4-6", lifecycle: "deprecated", deprecated_at: iso(T0 - DAY), retires_at: iso(T0 + 77 * DAY)}}};
  const r = await run(db, a, {probeAll: probes(dep)});
  assert.strictEqual(a.sent[0].severity, "warning");
  assert.ok(/77 days left/.test(a.sent[0].lines.join("\n")));
  assert.strictEqual(r.outcome, "alerted");
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ok  ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`  FAIL ${name}\n       ${err && err.stack ? err.stack.split("\n").slice(0, 5).join("\n       ") : err}`);
    }
  }
  console.log(`\n─── ${tests.length} tests · ${tests.length - failed} passed · ${failed} failed ───`);
  if (failed) process.exit(1);
})();
