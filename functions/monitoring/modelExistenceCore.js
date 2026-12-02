"use strict";

/**
 * The model-existence check's DECISIONS — pure, no network, no Firebase, so it
 * tests under plain `node` (the *Core.js split, AI_DEVELOPMENT_GUIDE §4.4).
 * `modelProbes.js` asks the providers, `modelExistenceWatch.js` does the
 * Firestore and alert I/O; everything that decides what an answer MEANS is here.
 *
 * ## Three rules the whole file is built around
 *
 * 1. **For Anthropic the status code is not the verdict — `lifecycle` is.** The
 *    Models API keeps a retired model in the catalogue "as the historical record
 *    of its retirement", so a lookup of a retired model's ID answers 200 with
 *    `lifecycle: "retired"`. A check that read "200 = exists" would have called
 *    Sonnet 4.5 healthy on the day it stopped working. A 200 with no readable
 *    `lifecycle` is therefore INCONCLUSIVE, never OK.
 * 2. **Only a definitive answer is a verdict.** OpenAI and Gemini expose no
 *    lifecycle field; for them "not found" is the signal, and only a JSON error
 *    body on a 404 counts (an HTML 404 is a wrong URL or a proxy, not a missing
 *    model). Anything else unexpected is INCONCLUSIVE — which is not a pass and
 *    not a failure: it pages only once it persists, the same rule
 *    `functionErrorWatchCore.decideBlindAlert` applies to an unreadable log.
 * 3. **A check that cannot see must say so.** Silence from the check may only
 *    mean "every model it can see is fine". Inconclusive runs are counted and
 *    paged; a provider whose key is missing is reported, not skipped.
 *
 * Provider behaviour for OpenAI and Gemini is NOT verified against their live
 * APIs from the session that wrote this (their documentation hosts were
 * unreachable). The classifiers are therefore deliberately conservative, and
 * the first run's report — sent whether or not anything is wrong — is how that
 * gets confirmed in production.
 */

const {summarizeErrorBody} = require("./functionErrorWatchCore");

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const PROVIDERS = Object.freeze(["anthropic", "openai", "gemini"]);

const PROVIDER_LABEL = Object.freeze({
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI",
  gemini: "Google Gemini",
});

/** The Firebase secret each provider's key arrives in, as `process.env.<name>`. */
const PROVIDER_SECRET = Object.freeze({
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
});

const OUTCOME = Object.freeze({
  OK: "ok",
  DEPRECATED: "deprecated",
  RETIRED: "retired",
  MISSING: "missing",
  CREDENTIAL: "credential",
  ORG_HOLD: "org_hold",
  INCONCLUSIVE: "inconclusive",
  NO_KEY: "no_key",
});

const SEVERITY_RANK = Object.freeze({info: 0, warning: 1, critical: 2});

const CONFIG = Object.freeze({
  /**
   * A problem that BREAKS calls is re-announced on every daily run. 20h, not
   * 24h, so cron jitter can never skip a day.
   */
  criticalRepeatMs: 20 * HOUR_MS,
  /** A heads-up (deprecation, cannot-verify) is a weekly nudge. */
  warningRepeatMs: 6.5 * DAY_MS,
  /** "Cannot verify" pages after this many runs in a row — one blip is not news. */
  inconclusiveAfterRuns: 2,
  /** Inside this many days a deprecation is critical, not a heads-up. */
  deprecationCriticalDays: 14,
});

// ── Model IDs ─────────────────────────────────────────────────────────────

/**
 * What a model ID looks like, per provider — UNANCHORED, so a scanner can find
 * one inside source text. `ID_SHAPES` below is the same patterns anchored, and
 * `scripts/test-model-registry-coverage.mjs` builds its scan from these, so "a
 * model this check can look up" and "a model the code declares" cannot drift
 * apart. They did once: that guard carried its own, shorter list of prefixes and
 * left out `omni-`, so the moderation model that screens a learner's short
 * answer was declared in code, missing from the registry, and invisible to the
 * very guard built to notice.
 */
const MODEL_ID_BODY = Object.freeze({
  anthropic: "claude-[a-z0-9.-]+",
  openai: "(?:(?:gpt-|chatgpt-|text-embedding-|dall-e-|omni-|whisper-|tts-)[a-z0-9.-]+|o\\d[a-z0-9.-]*)",
  gemini: "gemini-[a-z0-9.-]+",
});

const ID_SHAPES = Object.freeze(Object.fromEntries(
    PROVIDERS.map((provider) => [provider, new RegExp(`^${MODEL_ID_BODY[provider]}$`)]),
));

/** Which provider serves this model ID, or null when it matches none we probe. */
function providerForModelId(id) {
  const value = typeof id === "string" ? id.trim() : "";
  if (!value) return null;
  for (const provider of PROVIDERS) {
    if (ID_SHAPES[provider].test(value)) return provider;
  }
  return null;
}

/**
 * Models named by the RUNTIME environment: any variable whose name contains
 * MODEL and whose value is a model ID we recognise. This is what catches a
 * production override (`OPENAI_IMAGE_MODEL=…`) that points somewhere dead — no
 * file in the tree names it, so no static scan can.
 *
 * @param {Object<string, string|undefined>} env
 * @return {{found: Array<{provider: string, model: string, name: string}>,
 *   unrecognised: Array<{name: string, value: string}>}}
 */
function discoverEnvOverrides(env = {}) {
  const found = [];
  const unrecognised = [];
  for (const [name, raw] of Object.entries(env || {})) {
    if (!/MODEL/i.test(name)) continue;
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) continue;
    const provider = providerForModelId(value);
    if (provider) {
      found.push({provider, model: value, name});
    } else if (/^[a-z][a-z0-9._-]*[-_][a-z0-9._-]+$/i.test(value) && value.length <= 80) {
      // Looks like a model ID for a provider we do not probe. Reported, never
      // alerted on: it is a gap in the check's coverage, not a finding. The NAME
      // only — a value that merely looks like a model ID can be anything someone
      // pasted into the wrong variable, a token included, and this goes out by
      // email and to a chat webhook. The name is enough to find it.
      unrecognised.push({name});
    }
  }
  return {found, unrecognised};
}

/**
 * The models to look up: the registry's defaults plus whatever the environment
 * overrides them with, de-duplicated so one model is asked about once and every
 * place that uses it is named in the alert.
 *
 * @param {{registry?: Array, env?: object}} args
 * @return {{targets: Array<{key: string, provider: string, model: string,
 *   usedBy: string[], envNames: string[]}>, unrecognised: Array}}
 */
function buildProbeTargets({registry = [], env = {}} = {}) {
  const byKey = new Map();
  const add = (provider, model, usedBy, envName) => {
    const key = `${provider}:${model}`;
    const target = byKey.get(key) ?? {key, provider, model, usedBy: [], envNames: []};
    if (usedBy && !target.usedBy.includes(usedBy)) target.usedBy.push(usedBy);
    if (envName && !target.envNames.includes(envName)) target.envNames.push(envName);
    byKey.set(key, target);
  };
  for (const entry of registry) add(entry.provider, entry.model, entry.usedBy, null);
  const {found, unrecognised} = discoverEnvOverrides(env);
  for (const f of found) {
    add(f.provider, f.model, `the production environment variable ${f.name}`, f.name);
  }
  const targets = [...byKey.values()].sort((a, b) =>
    a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model));
  return {targets, unrecognised};
}

// ── Reading an answer ─────────────────────────────────────────────────────

const SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{6,}/g,
  /sk-(?:proj-)?[A-Za-z0-9_-]{8,}/g,
  /AIza[0-9A-Za-z_-]{16,}/g,
  /\bBearer\s+[A-Za-z0-9._-]{8,}/gi,
];

/**
 * One safe line of text. Provider error bodies can echo part of a key (OpenAI's
 * 401 prints a redacted copy), and an alert goes to email and a chat channel.
 */
function scrub(text, max = 200) {
  let s = String(text ?? "");
  for (const pattern of SECRET_PATTERNS) s = s.replace(pattern, "[redacted]");
  return s.replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Remove the EXACT secret values the caller holds from a piece of text. `scrub`
 * recognises key SHAPES, which is a guess about formats providers are free to
 * change; the watch knows the real values, so it can be certain. The two are
 * layered, not alternatives.
 *
 * @param {string} text
 * @param {Array<string|null|undefined>} secrets
 */
function redactSecrets(text, secrets = []) {
  let s = String(text ?? "");
  for (const secret of secrets) {
    // Shorter than this is not a credential, and replacing it would shred
    // ordinary words in the message.
    if (typeof secret === "string" && secret.length >= 8) s = s.split(secret).join("[redacted]");
  }
  return s;
}

/** The most useful short description of a response body. */
function describeBody(body, max = 160) {
  if (body == null) return "";
  if (typeof body === "string") return scrub(summarizeErrorBody(body, max), max);
  const message = body?.error?.message ?? body?.message ?? body?.error;
  if (typeof message === "string") return scrub(message, max);
  try {
    return scrub(JSON.stringify(body), max);
  } catch {
    return "";
  }
}

/** A JSON error envelope — what a provider's own "no such model" looks like. */
function isJsonError(body) {
  return Boolean(body) && typeof body === "object" && body.error != null;
}

function validIso(value) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function inconclusive(status, body, why) {
  const snippet = describeBody(body);
  return {
    outcome: OUTCOME.INCONCLUSIVE,
    detail: `HTTP ${status}${why ? ` — ${why}` : ""}${snippet ? `: ${snippet}` : ""}`,
  };
}

/** A rejected key. The provider's own message is NOT echoed — see `scrub`. */
function credential(status) {
  return {
    outcome: OUTCOME.CREDENTIAL,
    detail: `HTTP ${status} — the key was rejected, or it may not use this model`,
  };
}

function classifyAnthropic(status, body) {
  const errorCode = body?.error?.details?.error_code;
  if (status === 200) {
    if (!body || typeof body !== "object" || typeof body.id !== "string") {
      return inconclusive(status, body, "the answer had no model id");
    }
    const resolvedId = body.id;
    switch (body.lifecycle) {
      case "active":
        return {outcome: OUTCOME.OK, lifecycle: "active", resolvedId, detail: "active"};
      case "deprecated":
        return {
          outcome: OUTCOME.DEPRECATED,
          lifecycle: "deprecated",
          resolvedId,
          retiresAt: validIso(body.retires_at),
          deprecatedAt: validIso(body.deprecated_at),
          detail: "deprecated: still callable, but scheduled to retire",
        };
      case "retired":
        return {
          outcome: OUTCOME.RETIRED,
          lifecycle: "retired",
          resolvedId,
          deprecatedAt: validIso(body.deprecated_at),
          detail: "retired: calls to it fail",
        };
      default:
        // The status code says "found"; only `lifecycle` can say "usable".
        return inconclusive(status, null,
          "the answer had no readable lifecycle field, so a retired model " +
          "could not be told from a live one");
    }
  }
  if (status === 404) {
    return isJsonError(body) ?
      {outcome: OUTCOME.MISSING, detail: "HTTP 404 — Anthropic has no model with this ID"} :
      inconclusive(status, body, "a 404 that is not an Anthropic error");
  }
  if (status === 401 || status === 403) return credential(status);
  if (status === 400) {
    if (errorCode === "organization_on_hold") {
      return {
        outcome: OUTCOME.ORG_HOLD,
        detail: "Anthropic reports this organization is on hold (organization_on_hold)",
      };
    }
    if (errorCode === "claude_code_key_creator_not_member") {
      return {
        outcome: OUTCOME.CREDENTIAL,
        detail: "the key belongs to a Claude Code workspace whose creator has left it",
      };
    }
  }
  return inconclusive(status, body);
}

function classifyOpenAi(status, body) {
  if (status === 200) {
    if (body && typeof body === "object" && typeof body.id === "string") {
      return {outcome: OUTCOME.OK, resolvedId: body.id, detail: "found (OpenAI reports no lifecycle)"};
    }
    return inconclusive(status, body, "the answer had no model id");
  }
  if (status === 404) {
    return isJsonError(body) ?
      {outcome: OUTCOME.MISSING, detail: "HTTP 404 — OpenAI has no such model for this key"} :
      inconclusive(status, body, "a 404 that is not an OpenAI error");
  }
  if (status === 401 || status === 403) return credential(status);
  return inconclusive(status, body);
}

function classifyGemini(status, body) {
  if (status === 200) {
    if (body && typeof body === "object" && typeof body.name === "string") {
      return {
        outcome: OUTCOME.OK,
        resolvedId: body.name.replace(/^models\//, ""),
        detail: "found (Gemini reports no lifecycle)",
      };
    }
    return inconclusive(status, body, "the answer had no model name");
  }
  if (status === 404) {
    return isJsonError(body) ?
      {outcome: OUTCOME.MISSING, detail: "HTTP 404 — Google has no such model for this key"} :
      inconclusive(status, body, "a 404 that is not a Google API error");
  }
  if (status === 401 || status === 403) return credential(status);
  if (status === 400 && /api key/i.test(String(body?.error?.message ?? ""))) return credential(status);
  return inconclusive(status, body);
}

const CLASSIFIERS = Object.freeze({
  anthropic: classifyAnthropic,
  openai: classifyOpenAi,
  gemini: classifyGemini,
});

/**
 * Turn what a probe saw into a verdict.
 *
 * @param {string} provider
 * @param {{noKey?: boolean, networkError?: string, status?: number, body?: *}} raw
 * @return {{outcome: string, detail: string, lifecycle?: string,
 *   retiresAt?: string|null, deprecatedAt?: string|null, resolvedId?: string}}
 */
function classifyLookup(provider, raw = {}) {
  if (raw.noKey) {
    return {outcome: OUTCOME.NO_KEY, detail: `${PROVIDER_SECRET[provider]} is not available to the checker`};
  }
  if (raw.networkError) {
    return {
      outcome: OUTCOME.INCONCLUSIVE,
      detail: `no answer from ${PROVIDER_LABEL[provider] ?? provider}: ${scrub(raw.networkError, 120)}`,
    };
  }
  const status = Number(raw.status);
  if (!Number.isInteger(status) || status < 100) {
    return {outcome: OUTCOME.INCONCLUSIVE, detail: "no usable HTTP status"};
  }
  const classify = CLASSIFIERS[provider];
  if (!classify) return {outcome: OUTCOME.INCONCLUSIVE, detail: `no classifier for ${provider}`};
  return classify(status, raw.body);
}

/**
 * Guard against a broken CHECK masquerading as a broken PROVIDER. If every
 * model of a provider (two or more) comes back "not found" in the same run, the
 * far likelier explanation is a wrong endpoint or a key with no access — models
 * do not all vanish together. Those are reported as INCONCLUSIVE ("cannot
 * verify"), which still pages if it persists, instead of a wall of CRITICAL
 * "model missing" alerts the first time a probe is wrong.
 */
function applyProviderSanity(observations) {
  const byProvider = new Map();
  for (const o of observations) {
    if (!byProvider.has(o.provider)) byProvider.set(o.provider, []);
    byProvider.get(o.provider).push(o);
  }
  const suspect = new Set();
  for (const [provider, list] of byProvider) {
    if (list.length >= 2 && list.every((o) => o.outcome === OUTCOME.MISSING)) suspect.add(provider);
  }
  if (!suspect.size) return observations;
  return observations.map((o) => !suspect.has(o.provider) ? o : {
    ...o,
    outcome: OUTCOME.INCONCLUSIVE,
    detail: `every ${PROVIDER_LABEL[o.provider]} lookup said "not found" at once — more likely ` +
      `a problem with the check or the key's access than ${byProvider.get(o.provider).length} ` +
      "models vanishing together",
  });
}

// ── Deciding what is worth saying ─────────────────────────────────────────

/** Whole days until `iso` (rounded up); null when there is no usable date. Negative when overdue. */
function daysUntil(iso, now) {
  const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? Math.ceil((ms - now) / DAY_MS) : null;
}

/** null for a healthy model; otherwise how loudly and how often to say so. */
function profileFor(obs, now, cfg) {
  switch (obs.outcome) {
    case OUTCOME.OK:
      return null;
    case OUTCOME.RETIRED:
    case OUTCOME.MISSING:
    case OUTCOME.ORG_HOLD:
    case OUTCOME.CREDENTIAL:
      return {severity: "critical", repeatMs: cfg.criticalRepeatMs, minRuns: 1, daysLeft: null};
    case OUTCOME.DEPRECATED: {
      const daysLeft = daysUntil(obs.retiresAt, now);
      const critical = daysLeft != null && daysLeft <= cfg.deprecationCriticalDays;
      return {
        severity: critical ? "critical" : "warning",
        repeatMs: critical ? cfg.criticalRepeatMs : cfg.warningRepeatMs,
        minRuns: 1,
        daysLeft,
      };
    }
    default: // INCONCLUSIVE, NO_KEY
      return {severity: "warning", repeatMs: cfg.warningRepeatMs, minRuns: cfg.inconclusiveAfterRuns, daysLeft: null};
  }
}

const UNVERIFIED = new Set([OUTCOME.INCONCLUSIVE, OUTCOME.NO_KEY]);

/**
 * What this run's findings add up to, given what earlier runs already said.
 *
 * Edge-triggered with a repeat: a NEW problem, a CHANGED one (a revised
 * retirement date, a deprecation that has become critical) or a different kind
 * of failure speaks at once; an unchanged one repeats only after its cooldown.
 * A problem that clears says so once.
 *
 * @param {{observations: Array, state?: object, now: number, config?: object}} args
 */
function decideAlerts({observations, state = {}, now, config = {}}) {
  const cfg = {...CONFIG, ...config};
  const prevModels = (state && state.models) || {};
  const nowIso = new Date(now).toISOString();
  const nextModels = {};
  const alerts = [];
  const recoveries = [];

  for (const obs of observations) {
    const prev = prevModels[obs.key] ?? null;
    const sameKind = prev != null && prev.outcome === obs.outcome;
    const profile = profileFor(obs, now, cfg);

    const record = {
      outcome: obs.outcome,
      severity: profile ? profile.severity : null,
      since: sameKind ? prev.since : nowIso,
      lastAlertAt: sameKind ? prev.lastAlertAt ?? null : null,
      inconclusiveRuns: 0,
      retiresAt: obs.retiresAt ?? null,
    };

    if (!profile) {
      // Healthy now. If we had told someone it was broken, tell them it is not.
      if (prev && prev.outcome !== OUTCOME.OK && prev.lastAlertAt) {
        recoveries.push({key: obs.key, provider: obs.provider, model: obs.model, was: prev.outcome});
      }
      record.lastAlertAt = null;
      nextModels[obs.key] = record;
      continue;
    }

    if (UNVERIFIED.has(obs.outcome)) {
      const carried = prev && UNVERIFIED.has(prev.outcome) ? Number(prev.inconclusiveRuns) || 0 : 0;
      record.inconclusiveRuns = carried + 1;
    }
    const dueRuns = record.inconclusiveRuns >= profile.minRuns || !UNVERIFIED.has(obs.outcome);

    const lastMs = Date.parse(record.lastAlertAt ?? "");
    const cooledDown = !Number.isFinite(lastMs) || now - lastMs >= profile.repeatMs;
    const changed = prev == null || !sameKind ||
      (obs.outcome === OUTCOME.DEPRECATED && (prev.retiresAt ?? null) !== record.retiresAt) ||
      (SEVERITY_RANK[profile.severity] > (SEVERITY_RANK[prev.severity] ?? -1));

    if (dueRuns && (changed || cooledDown)) {
      record.lastAlertAt = nowIso;
      alerts.push({
        key: obs.key,
        provider: obs.provider,
        model: obs.model,
        usedBy: obs.usedBy ?? [],
        envNames: obs.envNames ?? [],
        outcome: obs.outcome,
        severity: profile.severity,
        detail: obs.detail,
        resolvedId: obs.resolvedId ?? null,
        retiresAt: obs.retiresAt ?? null,
        daysLeft: profile.daysLeft,
        runs: record.inconclusiveRuns,
      });
    }
    nextModels[obs.key] = record;
  }

  alerts.sort((a, b) =>
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model));

  const count = (outcome) => observations.filter((o) => o.outcome === outcome).length;
  const summary = {
    checked: observations.length,
    ok: count(OUTCOME.OK),
    deprecated: count(OUTCOME.DEPRECATED),
    retired: count(OUTCOME.RETIRED),
    missing: count(OUTCOME.MISSING),
    credential: count(OUTCOME.CREDENTIAL),
    orgHold: count(OUTCOME.ORG_HOLD),
    inconclusive: count(OUTCOME.INCONCLUSIVE),
    noKey: count(OUTCOME.NO_KEY),
  };

  const firstRun = !(state && state.firstRunReportedAt);
  const nextState = {
    models: nextModels,
    firstRunReportedAt: (state && state.firstRunReportedAt) || nowIso,
    lastRunAt: nowIso,
    // The latest full picture, for anyone reading the document in the console.
    last: observations.map((o) => ({
      key: o.key,
      outcome: o.outcome,
      lifecycle: o.lifecycle ?? null,
      resolvedId: o.resolvedId ?? null,
      retiresAt: o.retiresAt ?? null,
      detail: String(o.detail ?? "").slice(0, 200),
    })),
  };

  return {alerts, recoveries, summary, firstRun, nextState};
}

/**
 * Un-say what was never delivered. `sendOpsAlert` never throws and reports
 * `delivered: false` when neither email nor the webhook got through; recording
 * "alerted" anyway would make the next run treat the problem as already
 * announced, and a real finding would go quiet behind a mail outage.
 *
 * Alerted records get their previous `lastAlertAt` back (null when the KIND of
 * problem changed, since the old stamp belonged to the old kind); recovered
 * records get their whole previous "broken, and we said so" record back so the
 * recovery notice is retried; and a first report that did not arrive is still
 * owed.
 */
function revertUndelivered({nextState, state = {}, alerts = [], recoveries = []}) {
  const prevModels = (state && state.models) || {};
  const models = {...nextState.models};
  for (const a of alerts) {
    const prev = prevModels[a.key];
    const record = models[a.key];
    if (!record) continue;
    const same = prev != null && prev.outcome === record.outcome;
    models[a.key] = {...record, lastAlertAt: same ? prev.lastAlertAt ?? null : null};
  }
  for (const r of recoveries) {
    if (prevModels[r.key]) models[r.key] = prevModels[r.key];
  }
  const reverted = {...nextState, models};
  if (state && state.firstRunReportedAt) reverted.firstRunReportedAt = state.firstRunReportedAt;
  else delete reverted.firstRunReportedAt;
  return reverted;
}

// ── Saying it ─────────────────────────────────────────────────────────────

const OUTCOME_WORD = Object.freeze({
  ok: "ok",
  deprecated: "DEPRECATED",
  retired: "RETIRED",
  missing: "NOT FOUND",
  credential: "KEY REJECTED",
  org_hold: "ORG ON HOLD",
  inconclusive: "cannot verify",
  no_key: "no key",
});

function dateOnly(iso) {
  return typeof iso === "string" ? iso.slice(0, 10) : "";
}

/** Where a model is set, in a sentence a person can act on. */
function whereFrom(alert) {
  if (alert.envNames.length) {
    return `Set by the production environment variable ${alert.envNames.join(", ")} ` +
      "(change or remove it, then redeploy).";
  }
  return `Used by: ${alert.usedBy.join("; ") || "(not recorded)"}.`;
}

function fixFor(alert) {
  const label = PROVIDER_LABEL[alert.provider];
  const askClaude = `Ask Claude Code: "${alert.model} is ${alert.outcome === OUTCOME.MISSING ? "gone" : "retired"} — repoint it".`;
  switch (alert.outcome) {
    case OUTCOME.RETIRED:
    case OUTCOME.MISSING:
      return `Every call that uses it fails. ${alert.envNames.length ?
        "Change the environment variable and redeploy." : askClaude}`;
    case OUTCOME.DEPRECATED:
      return "Still callable until it retires, but closed to new use. " +
        "Plan the move now: CLAUDE.md, \"A retired model is a 404\".";
    case OUTCOME.CREDENTIAL:
      return `Rotate the ${PROVIDER_SECRET[alert.provider]} secret in Firebase. ` +
        `Until then ${label} calls from this project fail.`;
    case OUTCOME.ORG_HOLD:
      return `${label} has disabled the organization: every call fails until it is lifted. Contact their support.`;
    case OUTCOME.NO_KEY:
      return `${PROVIDER_SECRET[alert.provider]} must be bound to modelExistenceCheck in functions/index.js.`;
    default:
      return "This is NOT a pass: the check could not see this model. If it persists, the check itself needs attention.";
  }
}

function headline(alert) {
  const who = `${alert.model} (${PROVIDER_LABEL[alert.provider]})`;
  switch (alert.outcome) {
    case OUTCOME.RETIRED: return `${who} is RETIRED`;
    case OUTCOME.MISSING: return `${who} was NOT FOUND`;
    case OUTCOME.DEPRECATED: {
      const when = alert.retiresAt ?
        `retires ${dateOnly(alert.retiresAt)}` +
          (alert.daysLeft == null ? "" : alert.daysLeft >= 0 ?
            ` (${alert.daysLeft} day${alert.daysLeft === 1 ? "" : "s"} left)` :
            ` (overdue by ${-alert.daysLeft} day${alert.daysLeft === -1 ? "" : "s"}, still deprecated)`) :
        "no retirement date has been set yet";
      return `${who} is DEPRECATED — ${when}`;
    }
    case OUTCOME.CREDENTIAL: return `${PROVIDER_LABEL[alert.provider]}: the API key was REJECTED`;
    case OUTCOME.ORG_HOLD: return `${PROVIDER_LABEL[alert.provider]}: the organization is ON HOLD`;
    case OUTCOME.NO_KEY: return `${PROVIDER_LABEL[alert.provider]}: no API key for the checker`;
    default: return `${who} could not be VERIFIED (${alert.runs} run${alert.runs === 1 ? "" : "s"} in a row)`;
  }
}

/**
 * Credential-level problems affect a whole provider; one block for the lot, not
 * one per model.
 */
function groupForMessage(alerts) {
  const providerLevel = new Set([OUTCOME.CREDENTIAL, OUTCOME.ORG_HOLD, OUTCOME.NO_KEY]);
  const groups = [];
  const seen = new Map();
  for (const a of alerts) {
    if (!providerLevel.has(a.outcome)) {
      groups.push({...a, models: [a.model]});
      continue;
    }
    const k = `${a.provider}|${a.outcome}`;
    if (seen.has(k)) {
      const g = seen.get(k);
      g.models.push(a.model);
      g.usedBy = [...new Set([...g.usedBy, ...a.usedBy])];
      continue;
    }
    const g = {...a, models: [a.model]};
    seen.set(k, g);
    groups.push(g);
  }
  return groups;
}

function statusTable(observations) {
  const rows = observations.map((o) => {
    const resolved = o.resolvedId && o.resolvedId !== o.model ? ` → ${o.resolvedId}` : "";
    const extra = o.outcome === OUTCOME.DEPRECATED && o.retiresAt ? ` (retires ${dateOnly(o.retiresAt)})` : "";
    return `  ${(OUTCOME_WORD[o.outcome] ?? o.outcome).padEnd(13)} ${o.provider.padEnd(9)} ${o.model}${resolved}${extra}`;
  });
  return rows.length ? rows : ["  (no models were configured to check)"];
}

/**
 * The alert for this run, or null when there is nothing to say. Speaks when
 * there are problems, when something recovered, and ONCE on the very first run
 * — so the first report proves the whole path (keys, lookups, alert channel)
 * works in production, whether or not anything is wrong.
 */
function buildAlertMessage({alerts = [], recoveries = [], summary, observations = [], firstRun = false, unrecognised = []}) {
  if (!alerts.length && !recoveries.length && !firstRun) return null;

  const lines = [];
  let severity = "info";
  let title;

  if (alerts.length) {
    severity = alerts.reduce((s, a) => SEVERITY_RANK[a.severity] > SEVERITY_RANK[s] ? a.severity : s, "warning");
    const groups = groupForMessage(alerts);
    title = `AI model check: ${groups.length} problem${groups.length === 1 ? "" : "s"}`;
    for (const g of groups) {
      lines.push(`${g.severity === "critical" ? "CRITICAL" : "WARNING"} — ${headline(g)}`);
      if (g.models.length > 1) lines.push(`  Affects: ${g.models.join(", ")}`);
      lines.push(`  ${whereFrom(g)}`);
      lines.push(`  ${g.detail}`);
      lines.push(`  ${fixFor(g)}`);
      lines.push("");
    }
  } else if (recoveries.length) {
    title = "AI model check: recovered";
  } else {
    title = "AI model check is live";
  }

  for (const r of recoveries) {
    lines.push(`RECOVERED — ${r.model} (${PROVIDER_LABEL[r.provider]}) is healthy again.`);
  }
  if (recoveries.length) lines.push("");

  if (firstRun) {
    lines.push("This is the check's first report. It looks up every model the code uses, once a day,");
    lines.push("and stays quiet unless something is wrong. Everything it could see today:");
    lines.push(...statusTable(observations));
    lines.push("");
  }
  if (unrecognised.length && firstRun) {
    lines.push("Not checked (these environment variables look like model IDs from a provider this check does not look up; their values are not shown):");
    for (const u of unrecognised) lines.push(`  ${u.name}`);
    lines.push("");
  }

  lines.push(`Checked ${summary.checked} model${summary.checked === 1 ? "" : "s"} · ` +
    `${summary.ok} ok, ${summary.deprecated} deprecated, ${summary.retired + summary.missing} gone, ` +
    `${summary.credential + summary.orgHold + summary.noKey} key/account problems, ` +
    `${summary.inconclusive} could not be verified.`);
  lines.push("Latest results: Firestore opsMonitorState/modelExistence.");

  return {title, severity, lines};
}

module.exports = {
  PROVIDERS,
  PROVIDER_LABEL,
  PROVIDER_SECRET,
  OUTCOME,
  CONFIG,
  MODEL_ID_BODY,
  ID_SHAPES,
  providerForModelId,
  discoverEnvOverrides,
  buildProbeTargets,
  scrub,
  redactSecrets,
  describeBody,
  classifyLookup,
  classifyAnthropic,
  classifyOpenAi,
  classifyGemini,
  applyProviderSanity,
  daysUntil,
  decideAlerts,
  revertUndelivered,
  buildAlertMessage,
  groupForMessage,
};
