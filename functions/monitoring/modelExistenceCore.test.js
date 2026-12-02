"use strict";

/**
 * The model-existence check's decisions: what an answer MEANS, and what is
 * worth saying about it. Pure — no network, no Firebase.
 *
 * Run: node functions/monitoring/modelExistenceCore.test.js
 *
 * The test that matters most is the first Anthropic one. The Models API keeps a
 * retired model in its catalogue and answers 200 for it with
 * `lifecycle: "retired"`, so a check that read "200 = exists" would have called
 * Sonnet 4.5 healthy on the day it stopped working. Everything else here is the
 * same discipline applied to the other ways a monitor lies by omission.
 */
const assert = require("node:assert");
const {
  PROVIDERS,
  OUTCOME,
  CONFIG,
  MODEL_ID_BODY,
  ID_SHAPES,
  providerForModelId,
  discoverEnvOverrides,
  buildProbeTargets,
  scrub,
  redactSecrets,
  classifyLookup,
  applyProviderSanity,
  daysUntil,
  decideAlerts,
  revertUndelivered,
  buildAlertMessage,
  groupForMessage,
} = require("./modelExistenceCore");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2030, 0, 2, 5, 11);
const iso = (ms) => new Date(ms).toISOString();

// A retired Claude model, as a FIXTURE. It is deliberately not a real
// family-versioned ID: test:retired-models scans every tracked file for those,
// so a real retired ID in a test would be a line someone has to opt out of the
// very guard this check complements. Nothing here depends on the spelling past
// the `claude-` prefix that routes it to Anthropic — the verdict is the
// `lifecycle` field the fixtures carry.
const RETIRED_FIXTURE = "claude-fixture-retired";
const RETIRED_FIXTURE_DATED = "claude-fixture-retired-20250929";

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** An observation as the watch builds it: a target plus a verdict. */
const obs = (over = {}) => ({
  key: "anthropic:claude-x",
  provider: "anthropic",
  model: "claude-x",
  usedBy: ["the thing that uses it"],
  envNames: [],
  outcome: OUTCOME.OK,
  detail: "active",
  ...over,
});

const anthropic200 = (body) => ({status: 200, body: {type: "model", id: "claude-sonnet-4-6", ...body}});

// ── Model IDs and the environment ──────────────────────────────────────────

test("model IDs are routed to the provider that serves them", () => {
  assert.strictEqual(providerForModelId("claude-sonnet-4-6"), "anthropic");
  assert.strictEqual(providerForModelId("claude-haiku-4-5-20251001"), "anthropic");
  assert.strictEqual(providerForModelId("gpt-image-2.5-flare"), "openai");
  assert.strictEqual(providerForModelId("gpt-4o-mini"), "openai");
  assert.strictEqual(providerForModelId("text-embedding-3-small"), "openai");
  assert.strictEqual(providerForModelId("o3-mini"), "openai");
  assert.strictEqual(providerForModelId("gemini-2.5-flash-image"), "gemini");
  assert.strictEqual(providerForModelId("eleven_multilingual_v2"), null, "ElevenLabs is not probed");
  assert.strictEqual(providerForModelId(""), null);
  assert.strictEqual(providerForModelId(undefined), null);
  assert.strictEqual(providerForModelId("claude"), null, "a family prefix is not a model");
});

test("an environment override is discovered, and a non-model value is ignored", () => {
  const {found, unrecognised} = discoverEnvOverrides({
    OPENAI_IMAGE_MODEL: "gpt-image-1",
    ANTHROPIC_MODEL: ` ${RETIRED_FIXTURE} `,
    GEMINI_MODEL: "",
    MODEL_RETIREMENTS_CLOCK: "1",
    NODE_ENV: "production",
    SOME_OTHER_THING: "gpt-4o",
    ELEVEN_MODEL: "eleven_multilingual_v2",
  });
  assert.deepStrictEqual(found.map((f) => `${f.name}=${f.model}`).sort(),
    [`ANTHROPIC_MODEL=${RETIRED_FIXTURE}`, "OPENAI_IMAGE_MODEL=gpt-image-1"]);
  assert.deepStrictEqual(unrecognised, [{name: "ELEVEN_MODEL"}],
    "a model-looking value for a provider we do not probe is reported by name, not alerted");
});

test("targets merge the registry with the environment and ask about each model once", () => {
  const registry = [
    {provider: "openai", model: "gpt-image-2.5-flare", usedBy: "pictures"},
    {provider: "anthropic", model: "claude-sonnet-4-6", usedBy: "teacher tools"},
    {provider: "anthropic", model: "claude-sonnet-4-6", usedBy: "teacher tools"},
  ];
  const {targets} = buildProbeTargets({
    registry,
    env: {OPENAI_IMAGE_MODEL: "gpt-image-2.5-flare", LESSON_PLAN_MODEL: RETIRED_FIXTURE},
  });
  assert.deepStrictEqual(targets.map((t) => t.key),
    [`anthropic:${RETIRED_FIXTURE}`, "anthropic:claude-sonnet-4-6", "openai:gpt-image-2.5-flare"],
    "sorted, de-duplicated, and the override-only model is included");
  const flare = targets.find((t) => t.model === "gpt-image-2.5-flare");
  assert.deepStrictEqual(flare.envNames, ["OPENAI_IMAGE_MODEL"]);
  assert.ok(flare.usedBy.includes("pictures") &&
    flare.usedBy.some((u) => u.includes("OPENAI_IMAGE_MODEL")), "both places that use it are named");
  const sonnet = targets.find((t) => t.model === "claude-sonnet-4-6");
  assert.deepStrictEqual(sonnet.usedBy, ["teacher tools"], "a duplicate registry row adds nothing");
});

// ── Anthropic: lifecycle is the verdict ────────────────────────────────────

test("ANTHROPIC: a RETIRED model answers HTTP 200 — and is RETIRED, not OK", () => {
  const r = classifyLookup("anthropic", anthropic200({
    id: RETIRED_FIXTURE_DATED, lifecycle: "retired", deprecated_at: "2026-09-01T00:00:00Z", retires_at: "2026-11-30T00:00:00Z",
  }));
  assert.strictEqual(r.outcome, OUTCOME.RETIRED);
  assert.strictEqual(r.resolvedId, RETIRED_FIXTURE_DATED);
});

test("ANTHROPIC: an active model is OK and its alias resolves to the dated ID", () => {
  const r = classifyLookup("anthropic", anthropic200({id: "claude-haiku-4-5-20251001", lifecycle: "active"}));
  assert.strictEqual(r.outcome, OUTCOME.OK);
  assert.strictEqual(r.resolvedId, "claude-haiku-4-5-20251001");
});

test("ANTHROPIC: a deprecated model carries its retirement date", () => {
  const r = classifyLookup("anthropic", anthropic200({
    lifecycle: "deprecated", deprecated_at: "2026-12-01T00:00:00Z", retires_at: "2027-02-17T00:00:00Z",
  }));
  assert.strictEqual(r.outcome, OUTCOME.DEPRECATED);
  assert.strictEqual(r.retiresAt, "2027-02-17T00:00:00.000Z");
});

test("ANTHROPIC: an overdue retires_at on a deprecated model is still DEPRECATED — lifecycle is the signal", () => {
  const r = classifyLookup("anthropic", anthropic200({lifecycle: "deprecated", retires_at: "2020-01-01T00:00:00Z"}));
  assert.strictEqual(r.outcome, OUTCOME.DEPRECATED, "the doc: a past date means overdue, not retired");
});

test("ANTHROPIC: a 200 with no readable lifecycle is INCONCLUSIVE and never OK", () => {
  for (const body of [{}, {lifecycle: null}, {lifecycle: "sunset"}, {lifecycle: 7}]) {
    const r = classifyLookup("anthropic", anthropic200(body));
    assert.strictEqual(r.outcome, OUTCOME.INCONCLUSIVE, JSON.stringify(body));
    assert.notStrictEqual(r.outcome, OUTCOME.OK);
  }
});

test("ANTHROPIC: a 200 that is not a model object is INCONCLUSIVE", () => {
  assert.strictEqual(classifyLookup("anthropic", {status: 200, body: "<html>"}).outcome, OUTCOME.INCONCLUSIVE);
  assert.strictEqual(classifyLookup("anthropic", {status: 200, body: {lifecycle: "active"}}).outcome, OUTCOME.INCONCLUSIVE,
    "no id");
  assert.strictEqual(classifyLookup("anthropic", {status: 200, body: ""}).outcome, OUTCOME.INCONCLUSIVE);
});

test("ANTHROPIC: a JSON 404 is MISSING, an HTML 404 is not", () => {
  assert.strictEqual(classifyLookup("anthropic",
    {status: 404, body: {type: "error", error: {type: "not_found_error", message: "model: nope"}}}).outcome, OUTCOME.MISSING);
  assert.strictEqual(classifyLookup("anthropic", {status: 404, body: "<html>Not Found</html>"}).outcome,
    OUTCOME.INCONCLUSIVE, "a proxy or a wrong URL is not evidence a model is gone");
});

test("ANTHROPIC: rejected keys, a held organization and transient failures are told apart", () => {
  assert.strictEqual(classifyLookup("anthropic", {status: 401, body: {error: {type: "authentication_error"}}}).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("anthropic", {status: 403, body: {error: {}}}).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("anthropic",
    {status: 400, body: {error: {details: {error_code: "organization_on_hold"}}}}).outcome, OUTCOME.ORG_HOLD);
  assert.strictEqual(classifyLookup("anthropic",
    {status: 400, body: {error: {details: {error_code: "claude_code_key_creator_not_member"}}}}).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("anthropic", {status: 400, body: {error: {message: "bad"}}}).outcome, OUTCOME.INCONCLUSIVE);
  for (const status of [408, 429, 500, 502, 503, 529]) {
    assert.strictEqual(classifyLookup("anthropic", {status, body: "x"}).outcome, OUTCOME.INCONCLUSIVE, String(status));
  }
});

test("a rejected key's detail never repeats the provider's message (it can echo the key)", () => {
  const body = {error: {message: "Incorrect API key provided: sk-proj-AbCdEf1234567890XyZ"}};
  for (const provider of ["anthropic", "openai", "gemini"]) {
    const r = classifyLookup(provider, {status: 401, body});
    assert.strictEqual(r.outcome, OUTCOME.CREDENTIAL, provider);
    assert.ok(!/sk-|AbCdEf/.test(r.detail), `${provider}: ${r.detail}`);
  }
});

// ── OpenAI and Gemini: existence only, conservatively ─────────────────────

test("OPENAI: found / not found / rejected / unclear", () => {
  assert.strictEqual(classifyLookup("openai", {status: 200, body: {id: "gpt-4o-mini", object: "model"}}).outcome, OUTCOME.OK);
  assert.strictEqual(classifyLookup("openai", {
    status: 404, body: {error: {message: "The model 'gpt-image-1' does not exist", code: "model_not_found"}},
  }).outcome, OUTCOME.MISSING);
  assert.strictEqual(classifyLookup("openai", {status: 404, body: "<html>"}).outcome, OUTCOME.INCONCLUSIVE);
  assert.strictEqual(classifyLookup("openai", {status: 401, body: {error: {}}}).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("openai", {status: 403, body: {error: {}}}).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("openai", {status: 429, body: {error: {code: "insufficient_quota"}}}).outcome, OUTCOME.INCONCLUSIVE);
  assert.strictEqual(classifyLookup("openai", {status: 200, body: {object: "list"}}).outcome, OUTCOME.INCONCLUSIVE, "no id");
});

test("GEMINI: found (name is normalised) / not found / bad key / unclear", () => {
  const found = classifyLookup("gemini", {status: 200, body: {name: "models/gemini-2.5-flash"}});
  assert.strictEqual(found.outcome, OUTCOME.OK);
  assert.strictEqual(found.resolvedId, "gemini-2.5-flash");
  assert.strictEqual(classifyLookup("gemini", {
    status: 404, body: {error: {code: 404, status: "NOT_FOUND", message: "models/x is not found"}},
  }).outcome, OUTCOME.MISSING);
  assert.strictEqual(classifyLookup("gemini", {
    status: 400, body: {error: {status: "INVALID_ARGUMENT", message: "API key not valid. Please pass a valid API key."}},
  }).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("gemini", {status: 400, body: {error: {message: "something else"}}}).outcome, OUTCOME.INCONCLUSIVE);
  assert.strictEqual(classifyLookup("gemini", {status: 403, body: {error: {}}}).outcome, OUTCOME.CREDENTIAL);
  assert.strictEqual(classifyLookup("gemini", {status: 503, body: "x"}).outcome, OUTCOME.INCONCLUSIVE);
});

test("no key, no answer and no status are each their own non-verdict", () => {
  const noKey = classifyLookup("openai", {noKey: true});
  assert.strictEqual(noKey.outcome, OUTCOME.NO_KEY);
  assert.ok(noKey.detail.includes("OPENAI_API_KEY"));
  const net = classifyLookup("anthropic", {networkError: "fetch failed: ECONNRESET sk-ant-api03-SECRETSECRET"});
  assert.strictEqual(net.outcome, OUTCOME.INCONCLUSIVE);
  assert.ok(!net.detail.includes("SECRETSECRET"), "a key in an error message is scrubbed");
  assert.strictEqual(classifyLookup("anthropic", {}).outcome, OUTCOME.INCONCLUSIVE);
  assert.strictEqual(classifyLookup("nobody", {status: 200, body: {}}).outcome, OUTCOME.INCONCLUSIVE);
});

test("scrub removes key-shaped strings from anything that reaches an alert", () => {
  const dirty = "x sk-ant-api03-AAAAAAAAAA y sk-proj-BBBBBBBBBBBB z AIzaSyC-DDDDDDDDDDDDDDDDDDDD Bearer eyJhbGciOi.XXXX";
  const clean = scrub(dirty, 500);
  assert.ok(!/AAAAAAAAAA|BBBBBBBBBBBB|DDDDDDDD|eyJhbGciOi/.test(clean), clean);
});

test("redactSecrets removes the EXACT key values, every occurrence, whatever their shape", () => {
  const text = "failed with KEY-ODD-FORMAT-12345 twice: KEY-ODD-FORMAT-12345, and abc is fine";
  const out = redactSecrets(text, ["KEY-ODD-FORMAT-12345", null, undefined, "abc"]);
  assert.ok(!out.includes("KEY-ODD-FORMAT-12345"), out);
  assert.ok(out.includes("abc is fine"), "a value shorter than 8 characters is not a credential and is left alone");
  assert.strictEqual((out.match(/\[redacted\]/g) || []).length, 2);
  assert.strictEqual(redactSecrets("nothing here", []), "nothing here");
  assert.strictEqual(redactSecrets(undefined, ["KEY-ODD-FORMAT-12345"]), "");
});

// ── A broken check is not a mass extinction ───────────────────────────────

test("every model of a provider 'missing' at once is read as a broken check", () => {
  const out = applyProviderSanity([
    obs({key: "gemini:a", provider: "gemini", model: "a", outcome: OUTCOME.MISSING}),
    obs({key: "gemini:b", provider: "gemini", model: "b", outcome: OUTCOME.MISSING}),
    obs({key: "anthropic:c", provider: "anthropic", model: "c", outcome: OUTCOME.OK}),
  ]);
  assert.deepStrictEqual(out.map((o) => o.outcome),
    [OUTCOME.INCONCLUSIVE, OUTCOME.INCONCLUSIVE, OUTCOME.OK]);
  assert.ok(/at once/.test(out[0].detail));
});

test("one missing model, or one missing among several, stays MISSING", () => {
  const lone = applyProviderSanity([obs({provider: "openai", outcome: OUTCOME.MISSING})]);
  assert.strictEqual(lone[0].outcome, OUTCOME.MISSING, "a provider with one model: nothing to compare");
  const mixed = applyProviderSanity([
    obs({key: "openai:a", provider: "openai", model: "a", outcome: OUTCOME.MISSING}),
    obs({key: "openai:b", provider: "openai", model: "b", outcome: OUTCOME.OK}),
  ]);
  assert.deepStrictEqual(mixed.map((o) => o.outcome), [OUTCOME.MISSING, OUTCOME.OK]);
});

// ── Deciding what is worth saying ─────────────────────────────────────────

test("daysUntil rounds up, goes negative when overdue, and is null without a date", () => {
  assert.strictEqual(daysUntil(iso(T0 + 40 * DAY), T0), 40);
  assert.strictEqual(daysUntil(iso(T0 + 40 * DAY - HOUR), T0), 40);
  assert.strictEqual(daysUntil(iso(T0 - 3 * DAY), T0), -3);
  assert.strictEqual(daysUntil(null, T0), null);
  assert.strictEqual(daysUntil("not a date", T0), null);
});

test("a healthy fleet says nothing — except once, on the first run", () => {
  const observations = [obs()];
  const first = decideAlerts({observations, state: {}, now: T0});
  assert.strictEqual(first.alerts.length, 0);
  assert.strictEqual(first.firstRun, true);
  const m1 = buildAlertMessage({...first, observations});
  assert.ok(m1 && m1.severity === "info" && /live/.test(m1.title), "the first report proves the path works");
  assert.ok(m1.lines.join("\n").includes("claude-x"), "and lists what it saw");

  const second = decideAlerts({observations, state: first.nextState, now: T0 + DAY});
  assert.strictEqual(second.firstRun, false);
  assert.strictEqual(buildAlertMessage({...second, observations}), null, "a quiet day is silent");
});

test("a retired model is critical at once, repeats daily, and not sooner", () => {
  const observations = [obs({outcome: OUTCOME.RETIRED, detail: "retired"})];
  const d1 = decideAlerts({observations, state: {}, now: T0});
  assert.strictEqual(d1.alerts.length, 1);
  assert.strictEqual(d1.alerts[0].severity, "critical");
  const d2 = decideAlerts({observations, state: d1.nextState, now: T0 + 2 * HOUR});
  assert.strictEqual(d2.alerts.length, 0, "two hours later: still broken, already said");
  const d3 = decideAlerts({observations, state: d2.nextState, now: T0 + CONFIG.criticalRepeatMs + HOUR});
  assert.strictEqual(d3.alerts.length, 1, "the next daily run repeats it");
});

test("a deprecation is a warning with a countdown, repeats weekly, and goes critical inside 14 days", () => {
  const dep = (daysLeft) => [obs({
    outcome: OUTCOME.DEPRECATED, retiresAt: iso(T0 + daysLeft * DAY), detail: "deprecated",
  })];
  const d1 = decideAlerts({observations: dep(40), state: {}, now: T0});
  assert.strictEqual(d1.alerts[0].severity, "warning");
  assert.strictEqual(d1.alerts[0].daysLeft, 40);
  const d2 = decideAlerts({observations: dep(40), state: d1.nextState, now: T0 + DAY});
  assert.strictEqual(d2.alerts.length, 0, "a day later, nothing new");
  const d3 = decideAlerts({observations: dep(40), state: d2.nextState, now: T0 + 7 * DAY});
  assert.strictEqual(d3.alerts.length, 1, "a week later, a reminder");

  // Escalation inside the cooldown: first heard at 16 days (warning), then at 14.
  const e1 = decideAlerts({observations: dep(15.5), state: {}, now: T0});
  assert.strictEqual(e1.alerts[0].severity, "warning");
  const e2 = decideAlerts({
    observations: [obs({outcome: OUTCOME.DEPRECATED, retiresAt: iso(T0 + 15.5 * DAY), detail: "d"})],
    state: e1.nextState, now: T0 + 2 * DAY,
  });
  assert.strictEqual(e2.alerts.length, 1, "crossing into critical speaks immediately, cooldown or not");
  assert.strictEqual(e2.alerts[0].severity, "critical");
});

test("a revised retirement date is news", () => {
  const withDate = (ms) => [obs({outcome: OUTCOME.DEPRECATED, retiresAt: iso(ms), detail: "d"})];
  const d1 = decideAlerts({observations: withDate(T0 + 60 * DAY), state: {}, now: T0});
  const d2 = decideAlerts({observations: withDate(T0 + 45 * DAY), state: d1.nextState, now: T0 + HOUR});
  assert.strictEqual(d2.alerts.length, 1);
});

test("a deprecated model with no date yet still warns, without a countdown", () => {
  const d = decideAlerts({observations: [obs({outcome: OUTCOME.DEPRECATED, retiresAt: null, detail: "d"})], state: {}, now: T0});
  assert.strictEqual(d.alerts[0].severity, "warning");
  assert.strictEqual(d.alerts[0].daysLeft, null);
  const msg = buildAlertMessage({...d, observations: [obs({outcome: OUTCOME.DEPRECATED})]});
  assert.ok(/no retirement date has been set yet/.test(msg.lines.join("\n")));
});

test("'cannot verify' pages only after two runs in a row — not on one blip", () => {
  const observations = [obs({outcome: OUTCOME.INCONCLUSIVE, detail: "HTTP 503"})];
  const d1 = decideAlerts({observations, state: {}, now: T0});
  assert.strictEqual(d1.alerts.length, 0, "one blind run is not news");
  assert.strictEqual(d1.nextState.models["anthropic:claude-x"].inconclusiveRuns, 1);
  const d2 = decideAlerts({observations, state: d1.nextState, now: T0 + DAY});
  assert.strictEqual(d2.alerts.length, 1, "two in a row is");
  assert.strictEqual(d2.alerts[0].severity, "warning");
  assert.strictEqual(d2.alerts[0].runs, 2);
  const d3 = decideAlerts({observations, state: d2.nextState, now: T0 + 2 * DAY});
  assert.strictEqual(d3.alerts.length, 0, "and then a week's quiet before the next reminder");
});

test("a clear run resets the cannot-verify count", () => {
  const blind = [obs({outcome: OUTCOME.INCONCLUSIVE})];
  const fine = [obs()];
  const d1 = decideAlerts({observations: blind, state: {}, now: T0});
  const d2 = decideAlerts({observations: fine, state: d1.nextState, now: T0 + DAY});
  const d3 = decideAlerts({observations: blind, state: d2.nextState, now: T0 + 2 * DAY});
  assert.strictEqual(d3.alerts.length, 0, "blind, fine, blind is not two in a row");
});

test("no-key then inconclusive counts as one unbroken blind spell", () => {
  const d1 = decideAlerts({observations: [obs({outcome: OUTCOME.NO_KEY})], state: {}, now: T0});
  const d2 = decideAlerts({observations: [obs({outcome: OUTCOME.INCONCLUSIVE})], state: d1.nextState, now: T0 + DAY});
  assert.strictEqual(d2.alerts.length, 1);
});

test("a problem that clears is announced once as recovered, and only if it was announced", () => {
  const bad = [obs({outcome: OUTCOME.RETIRED, detail: "retired"})];
  const good = [obs()];
  const d1 = decideAlerts({observations: bad, state: {}, now: T0});
  const d2 = decideAlerts({observations: good, state: d1.nextState, now: T0 + DAY});
  assert.strictEqual(d2.recoveries.length, 1);
  assert.strictEqual(d2.recoveries[0].was, OUTCOME.RETIRED);
  const m = buildAlertMessage({...d2, observations: good});
  assert.ok(m && /RECOVERED/.test(m.lines.join("\n")) && m.severity === "info");
  const d3 = decideAlerts({observations: good, state: d2.nextState, now: T0 + 2 * DAY});
  assert.strictEqual(d3.recoveries.length, 0, "said once");

  // A blind blip that was never announced does not get a recovery notice.
  const e1 = decideAlerts({observations: [obs({outcome: OUTCOME.INCONCLUSIVE})], state: {}, now: T0});
  const e2 = decideAlerts({observations: good, state: e1.nextState, now: T0 + DAY});
  assert.strictEqual(e2.recoveries.length, 0);
});

test("a different kind of failure speaks at once, even inside the old one's cooldown", () => {
  const d1 = decideAlerts({observations: [obs({outcome: OUTCOME.MISSING})], state: {}, now: T0});
  const d2 = decideAlerts({observations: [obs({outcome: OUTCOME.RETIRED})], state: d1.nextState, now: T0 + HOUR});
  assert.strictEqual(d2.alerts.length, 1);
});

test("models that are no longer checked drop out of the state", () => {
  const d1 = decideAlerts({observations: [obs(), obs({key: "openai:y", provider: "openai", model: "y"})], state: {}, now: T0});
  const d2 = decideAlerts({observations: [obs()], state: d1.nextState, now: T0 + DAY});
  assert.deepStrictEqual(Object.keys(d2.nextState.models), ["anthropic:claude-x"]);
});

test("the summary counts every outcome", () => {
  const d = decideAlerts({observations: [
    obs({key: "a"}), obs({key: "b", outcome: OUTCOME.RETIRED}), obs({key: "c", outcome: OUTCOME.MISSING}),
    obs({key: "d", outcome: OUTCOME.DEPRECATED}), obs({key: "e", outcome: OUTCOME.CREDENTIAL}),
    obs({key: "f", outcome: OUTCOME.ORG_HOLD}), obs({key: "g", outcome: OUTCOME.INCONCLUSIVE}),
    obs({key: "h", outcome: OUTCOME.NO_KEY}),
  ], state: {}, now: T0});
  assert.deepStrictEqual(d.summary, {
    checked: 8, ok: 1, deprecated: 1, retired: 1, missing: 1, credential: 1, orgHold: 1, inconclusive: 1, noKey: 1,
  });
});

test("the saved state holds the latest picture for anyone reading the document", () => {
  const d = decideAlerts({observations: [obs({resolvedId: "claude-x-20260101", lifecycle: "active"})], state: {}, now: T0});
  assert.strictEqual(d.nextState.last[0].resolvedId, "claude-x-20260101");
  assert.strictEqual(d.nextState.lastRunAt, iso(T0));
});

// ── An alert that went nowhere was not sent ───────────────────────────────

test("undelivered alerts are rewound so the next run says them again", () => {
  const bad = [obs({outcome: OUTCOME.RETIRED, detail: "retired"})];
  const d1 = decideAlerts({observations: bad, state: {}, now: T0});
  const rewound = revertUndelivered({nextState: d1.nextState, state: {}, alerts: d1.alerts, recoveries: d1.recoveries});
  assert.strictEqual(rewound.models["anthropic:claude-x"].lastAlertAt, null);
  assert.strictEqual(rewound.firstRunReportedAt, undefined, "the first report is still owed");
  const d2 = decideAlerts({observations: bad, state: rewound, now: T0 + HOUR});
  assert.strictEqual(d2.alerts.length, 1, "an hour later it speaks again, because the first never landed");
  assert.strictEqual(d2.firstRun, true);
});

test("rewinding keeps the old stamp for the same kind of problem, and drops it for a new kind", () => {
  const prior = decideAlerts({observations: [obs({outcome: OUTCOME.MISSING})], state: {}, now: T0});
  const kept = decideAlerts({observations: [obs({outcome: OUTCOME.MISSING})], state: prior.nextState, now: T0 + DAY});
  assert.strictEqual(kept.alerts.length, 1);
  const rewoundSame = revertUndelivered({nextState: kept.nextState, state: prior.nextState, alerts: kept.alerts});
  assert.strictEqual(rewoundSame.models["anthropic:claude-x"].lastAlertAt, iso(T0));

  const changed = decideAlerts({observations: [obs({outcome: OUTCOME.RETIRED})], state: prior.nextState, now: T0 + HOUR});
  const rewoundNew = revertUndelivered({nextState: changed.nextState, state: prior.nextState, alerts: changed.alerts});
  assert.strictEqual(rewoundNew.models["anthropic:claude-x"].lastAlertAt, null,
    "the old stamp belonged to the old kind of problem");
});

test("an undelivered recovery notice is retried, and a delivered first report stays recorded", () => {
  const bad = decideAlerts({observations: [obs({outcome: OUTCOME.RETIRED})], state: {}, now: T0});
  const rec = decideAlerts({observations: [obs()], state: bad.nextState, now: T0 + DAY});
  assert.strictEqual(rec.recoveries.length, 1);
  const rewound = revertUndelivered({nextState: rec.nextState, state: bad.nextState, alerts: rec.alerts, recoveries: rec.recoveries});
  assert.strictEqual(rewound.models["anthropic:claude-x"].outcome, OUTCOME.RETIRED, "back to 'broken and told', so recovery recurs");
  assert.strictEqual(rewound.firstRunReportedAt, bad.nextState.firstRunReportedAt, "an earlier first report stays recorded");
  const again = decideAlerts({observations: [obs()], state: rewound, now: T0 + 2 * DAY});
  assert.strictEqual(again.recoveries.length, 1);
});

// ── The words ─────────────────────────────────────────────────────────────

test("an alert names the model, where it is used, what failed and what to do", () => {
  const observations = [obs({
    model: RETIRED_FIXTURE, key: `anthropic:${RETIRED_FIXTURE}`, outcome: OUTCOME.RETIRED, detail: "retired: calls to it fail",
    usedBy: ["teacher tools (aiService.js)"],
  })];
  const d = decideAlerts({observations, state: {firstRunReportedAt: iso(T0 - DAY)}, now: T0});
  const m = buildAlertMessage({...d, observations});
  const text = m.lines.join("\n");
  assert.strictEqual(m.severity, "critical");
  assert.ok(/1 problem/.test(m.title));
  assert.ok(text.includes(RETIRED_FIXTURE) && text.includes("Anthropic"));
  assert.ok(text.includes("RETIRED"));
  assert.ok(text.includes("teacher tools (aiService.js)"), "where it is used");
  assert.ok(/Ask Claude Code/.test(text), "what the owner can do about it");
});

test("a model set by an environment variable is told to fix the variable, not the code", () => {
  const observations = [obs({
    outcome: OUTCOME.MISSING, usedBy: ["the production environment variable OPENAI_IMAGE_MODEL"],
    envNames: ["OPENAI_IMAGE_MODEL"], provider: "openai", model: "gpt-image-1", key: "openai:gpt-image-1",
    detail: "HTTP 404 — OpenAI has no such model for this key",
  })];
  const d = decideAlerts({observations, state: {firstRunReportedAt: iso(T0)}, now: T0});
  const text = buildAlertMessage({...d, observations}).lines.join("\n");
  assert.ok(text.includes("OPENAI_IMAGE_MODEL"));
  assert.ok(/change or remove it, then redeploy/i.test(text));
  assert.ok(!/Ask Claude Code: "gpt-image-1/.test(text), "the code is not what is wrong");
});

test("a rejected key is one alert for the provider, naming every model it covers", () => {
  const observations = [
    obs({key: "openai:a", provider: "openai", model: "a", outcome: OUTCOME.CREDENTIAL, detail: "HTTP 401"}),
    obs({key: "openai:b", provider: "openai", model: "b", outcome: OUTCOME.CREDENTIAL, detail: "HTTP 401"}),
    obs({key: "openai:c", provider: "openai", model: "c", outcome: OUTCOME.CREDENTIAL, detail: "HTTP 401"}),
  ];
  const d = decideAlerts({observations, state: {firstRunReportedAt: iso(T0)}, now: T0});
  assert.strictEqual(groupForMessage(d.alerts).length, 1);
  const m = buildAlertMessage({...d, observations});
  assert.ok(/1 problem/.test(m.title), "three models, one problem");
  const text = m.lines.join("\n");
  assert.ok(text.includes("a, b, c") && text.includes("OPENAI_API_KEY"));
});

test("a deprecation headline carries the date and days left, and overdue is said plainly", () => {
  const headlineFor = (ms) => {
    const observations = [obs({outcome: OUTCOME.DEPRECATED, retiresAt: iso(ms), detail: "d"})];
    const d = decideAlerts({observations, state: {firstRunReportedAt: iso(T0)}, now: T0});
    return buildAlertMessage({...d, observations}).lines[0];
  };
  assert.ok(/retires 2030-02-11 \(40 days left\)/.test(headlineFor(T0 + 40 * DAY)), headlineFor(T0 + 40 * DAY));
  assert.ok(/overdue by 3 days, still deprecated/.test(headlineFor(T0 - 3 * DAY)), headlineFor(T0 - 3 * DAY));
});

test("the overall severity is the worst one", () => {
  const observations = [
    obs({key: "a", outcome: OUTCOME.DEPRECATED, retiresAt: iso(T0 + 60 * DAY)}),
    obs({key: "b", outcome: OUTCOME.RETIRED, model: "b"}),
  ];
  const d = decideAlerts({observations, state: {firstRunReportedAt: iso(T0)}, now: T0});
  assert.strictEqual(buildAlertMessage({...d, observations}).severity, "critical");
});

test("the first report lists what could not be checked, and never prints a key", () => {
  const observations = [obs({outcome: OUTCOME.INCONCLUSIVE, detail: "HTTP 503"})];
  const d = decideAlerts({observations, state: {}, now: T0});
  const m = buildAlertMessage({...d, observations, unrecognised: [{name: "ELEVEN_MODEL"}]});
  const text = m.lines.join("\n");
  assert.ok(text.includes("cannot verify"));
  assert.ok(text.includes("ELEVEN_MODEL") && /values are not shown/.test(text), "coverage gaps are admitted, by name");
});

test("an unrecognised variable is reported by NAME only — what was pasted into it never reaches an alert", () => {
  // Not a real credential shape on purpose (a scanner would rightly object to
  // one in a test). What matters is that it satisfies the "looks like a model
  // ID" heuristic, which is the only gate between an environment variable and
  // the first-run email.
  const pasted = "leaked_token_do_not_print_0042";
  const {targets, unrecognised} = buildProbeTargets({
    registry: [],
    env: {SOME_MODEL_TOKEN: pasted, ELEVEN_MODEL: "eleven_multilingual_v2"},
  });
  assert.deepStrictEqual(targets, []);
  assert.deepStrictEqual(unrecognised, [{name: "SOME_MODEL_TOKEN"}, {name: "ELEVEN_MODEL"}],
    "nothing but the name is carried past discovery, so nothing downstream can print more");
  const observations = [obs()];
  const d = decideAlerts({observations, state: {}, now: T0});
  const text = buildAlertMessage({...d, observations, unrecognised}).lines.join("\n");
  assert.ok(text.includes("SOME_MODEL_TOKEN") && text.includes("ELEVEN_MODEL"), "the owner can still find the variable");
  assert.ok(!text.includes(pasted) && !text.includes("eleven_multilingual_v2"), "and no value is printed");
});

test("MODEL_ID_BODY is the one definition of a model ID: ID_SHAPES is exactly its anchored form", () => {
  for (const provider of PROVIDERS) {
    assert.strictEqual(ID_SHAPES[provider].source, `^${MODEL_ID_BODY[provider]}$`, provider);
  }
  // The prefixes the check can route are the prefixes a scanner must be able to find.
  for (const id of ["omni-moderation-latest", "whisper-1", "tts-1", "dall-e-3", "chatgpt-4o-latest", "o3-mini",
    "text-embedding-3-small", "gpt-4o", "gemini-2.5-flash", RETIRED_FIXTURE]) {
    assert.ok(providerForModelId(id), `${id} should route to a provider`);
    const provider = providerForModelId(id);
    assert.ok(new RegExp(`^${MODEL_ID_BODY[provider]}$`).test(id), `${id} should match its provider's body`);
  }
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
