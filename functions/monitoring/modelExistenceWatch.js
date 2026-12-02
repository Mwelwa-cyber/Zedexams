"use strict";

/**
 * Daily check that every AI model the app depends on still exists — the I/O
 * around `modelExistenceCore.js`'s decisions.
 *
 * ## Why it exists
 *
 * Providers retire models, announce it by email and on a web page, and nothing
 * here read either. OpenAI retired `gpt-image-1` on 2026-10-23 and every
 * generated picture failed for about six weeks; Sonnet 4.5 retired on
 * 2026-11-30 with the same silence. The CI guard (`test:retired-models`) knows
 * only the dates a person remembered to type in. This asks the providers
 * themselves, daily, with the production keys and the production environment —
 * so it also sees an override (`OPENAI_IMAGE_MODEL=…`) that no file in the tree
 * names.
 *
 * Anthropic's Models API reports `lifecycle` and `retires_at`, so a deprecation
 * is announced with its countdown BEFORE the model stops working. OpenAI and
 * Gemini report existence only: for them the alert comes the day the model goes.
 *
 * ## Silence means "nothing to say", and it can be proven
 *
 * Same discipline as `functionErrorWatch`: a heartbeat is stamped on every
 * completion (watched by `opsHeartbeatCheck`, `opsHeartbeatCore.HEARTBEATS`), so
 * "no alerts" can be told from "never ran"; a check that could not see anything
 * records itself as BLIND; and an alert that reached no channel is NOT recorded
 * as sent and fails the invocation, which `functionErrorWatch` then reports.
 *
 * The very first run reports in full whether or not anything is wrong. That one
 * email is the proof, in production, that the keys, the lookups and the alert
 * channel all work — the part that could not be tested from the session that
 * built this.
 *
 * ## No `firebase-functions` here
 *
 * The `onSchedule` builder lives in index.js (see functionErrorWatch.js for why),
 * so this module loads under the root install in the functions coverage job.
 */
const {getFirestore} = require("firebase-admin/firestore");

const {sendOpsAlert} = require("../opsAlert");
const {MODEL_REGISTRY} = require("./modelRegistry");
const {
  OUTCOME,
  buildProbeTargets,
  classifyLookup,
  redactSecrets,
  applyProviderSanity,
  decideAlerts,
  revertUndelivered,
  buildAlertMessage,
} = require("./modelExistenceCore");
const {probeAll, keysFromEnv} = require("./modelProbes");

/** Between-runs state. Server-only: opsMonitorState is deny-all in firestore.rules. */
const STATE_DOC = "opsMonitorState/modelExistence";

/** Proof a run HAPPENED, watched by opsHeartbeatCheck (HEARTBEATS in opsHeartbeatCore.js). */
const HEARTBEAT_DOC = "opsMonitorState/modelExistenceHeartbeat";

/**
 * One pass.
 *
 * @param {object} [deps] injected for tests: db, now, env, registry,
 *   sendOpsAlert, probeAll, probeDeps, stateDoc, heartbeatDoc.
 * @return {Promise<object>} a summary for the caller and the logs.
 */
async function runModelExistenceCheck(deps = {}) {
  const db = deps.db ?? getFirestore();
  const now = deps.now ?? Date.now();
  const alertFn = deps.sendOpsAlert ?? sendOpsAlert;
  const env = deps.env ?? process.env;
  const registry = deps.registry ?? MODEL_REGISTRY;
  const stateRef = db.doc(deps.stateDoc ?? STATE_DOC);
  const heartbeatRef = db.doc(deps.heartbeatDoc ?? HEARTBEAT_DOC);
  const nowIso = new Date(now).toISOString();

  const stampHeartbeat = async (outcome, extra = {}) => {
    try {
      await heartbeatRef.set({checkedAt: nowIso, outcome, ...extra}, {merge: true});
    } catch (err) {
      console.error("[modelExistenceCheck] heartbeat write failed:", err?.message || err);
    }
  };

  const {targets, unrecognised} = buildProbeTargets({registry, env});
  const keys = keysFromEnv(env);
  const raw = await (deps.probeAll ?? probeAll)({targets, keys, deps: deps.probeDeps});

  // The exact key values are redacted from everything that reaches an alert or
  // the state document, on top of classifyLookup's shape-based scrub: the shapes
  // are a guess about provider formats, the values are known.
  const secretValues = Object.values(keys).filter(Boolean);
  const observations = applyProviderSanity(targets.map((t) => {
    const verdict = classifyLookup(t.provider, raw[t.key] ?? {networkError: "no result was recorded for this model"});
    return {...t, ...verdict, detail: redactSecrets(verdict.detail, secretValues)};
  }));

  // No readable previous state is "first run", not an error: the worst outcome
  // is one repeated welcome report.
  let state = {};
  try {
    const snap = await stateRef.get();
    if (snap && snap.exists) state = snap.data() ?? {};
  } catch (err) {
    console.warn("[modelExistenceCheck] could not read previous state:", err?.message || err);
  }

  const decision = decideAlerts({observations, state, now});
  const built = buildAlertMessage({...decision, observations, unrecognised});
  // One last pass over the finished text: nothing that leaves this function may
  // contain a key, whatever path it took to get there.
  const message = built && {
    ...built,
    title: redactSecrets(built.title, secretValues),
    lines: built.lines.map((line) => redactSecrets(line, secretValues)),
  };

  let delivered = true;
  if (message) {
    const result = await alertFn({
      ...message,
      smtpUser: process.env.EMAIL_SMTP_USER,
      smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
      opsAlertEmails: process.env.OPS_ALERT_EMAILS,
      adminEmails: process.env.ADMIN_EMAILS,
      webhookUrl: process.env.OPS_ALERT_WEBHOOK_URL,
    });
    // sendOpsAlert never throws; `delivered` is how it says "neither channel got
    // this out". Only an explicit false counts — a double that returns nothing
    // is not an outage.
    delivered = !(result && result.delivered === false);
  }

  const nextState = delivered ? decision.nextState : revertUndelivered({
    nextState: decision.nextState,
    state,
    alerts: decision.alerts,
    recoveries: decision.recoveries,
  });
  await stateRef.set(nextState, {merge: false});

  // Blind: every answer was "could not tell". Still a completed run — the
  // heartbeat says so — but not a success, and it must not look like one.
  const blind = observations.length > 0 &&
    observations.every((o) => o.outcome === OUTCOME.INCONCLUSIVE || o.outcome === OUTCOME.NO_KEY);
  // "clean" means NOTHING is wrong. A problem already announced and sitting in
  // its repeat cooldown sends no message, and must not be recorded as clean.
  const problemsNow = observations.some((o) => o.outcome !== OUTCOME.OK);
  const outcome = !delivered ? "alert_undelivered" :
    blind ? "blind" :
      message ? "alerted" :
        problemsNow ? "problems_known" : "clean";
  await stampHeartbeat(outcome, {
    ...(delivered && !blind ? {lastSuccessAt: nowIso} : {}),
    checked: decision.summary.checked,
    problems: decision.alerts.length,
  });

  console.log(`[modelExistenceCheck] ${JSON.stringify({
    ...decision.summary, alerts: decision.alerts.length, firstRun: decision.firstRun, outcome,
  })}`);

  if (!delivered) {
    // Loud on purpose: an ERROR in Cloud Logging is what functionErrorWatch
    // pages on, so a dead alert path cannot hide behind this check's own silence.
    const err = new Error(`model check: ${decision.alerts.length} alert(s) reached no channel ` +
      "(email and webhook both failed) — they will be repeated on the next run");
    console.error(`[modelExistenceCheck] ${err.message}`);
    throw err;
  }

  return {
    ok: true,
    alerted: Boolean(message),
    blind,
    outcome,
    summary: decision.summary,
    alerts: decision.alerts,
    firstRun: decision.firstRun,
  };
}

module.exports = {
  runModelExistenceCheck,
  STATE_DOC,
  HEARTBEAT_DOC,
};
