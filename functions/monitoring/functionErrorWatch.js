"use strict";

/**
 * Cloud Functions error monitoring — the I/O around
 * `functionErrorWatchCore.js`'s decisions.
 *
 * Reads Cloud Logging, keeps the between-runs state in Firestore, and routes
 * anything worth saying through the EXISTING `sendOpsAlert` channel (email
 * always, plus the opt-in webhook) rather than inventing a second one. That
 * channel is already real and already proven to ring — `sendTestOpsAlert` is
 * what caught #1991 — so "a real owner notification channel" is a wiring job
 * here, not a build.
 *
 * ## Why Cloud Logging and not Sentry
 *
 * Sentry is frontend-only in this repo: `Sentry.init` appears solely in
 * `src/utils/sentry.js` and nothing under `functions/` references it. On
 * 2026-08-09 Sentry reported zero errors across a window in which Cloud
 * Logging held 80. Sentry was not broken — it simply cannot see a Cloud
 * Function. Cloud Logging is the only place these errors exist.
 *
 * ## Fail-closed, loudly
 *
 * If the log query itself fails, this alerts. A monitor that cannot see is not
 * a monitor reporting "clean" — that is the precise shape of the failure it was
 * built to correct, one level up. Silence from this function must only ever
 * mean "there was nothing to say".
 *
 * ## No new heavy dependency
 *
 * `google-auth-library` is already present (firebase-admin depends on it) and
 * is now declared directly rather than borrowed transitively. The Logging REST
 * API is called with `fetch`; `@google-cloud/logging` would add a large client
 * for one `entries:list` call.
 */
// NO `firebase-functions`, and no `google-auth-library` at module load.
//
// The repo convention (see accountDeletionFlow.js) is that a module carrying
// decisions is unit-tested under the ROOT install, which has firebase-admin but
// not firebase-functions — so a top-level require of it makes the module
// untestable in the `Tests (Functions coverage)` job, which runs `npm ci` at the
// root only. The `onSchedule` builder therefore lives in index.js, which is also
// where Phase 5 wants every builder so the frozen-surface guard can read its
// options.
//
// `google-auth-library` is deferred for a second reason: it is only needed to
// actually query Cloud Logging, so requiring it at load would put it on the cold
// start of every instance — and cold-start cost is precisely what this incident
// was about.
const {getFirestore} = require("firebase-admin/firestore");

const {sendOpsAlert} = require("../opsAlert");
const {
  decideAlerts,
  buildAlertMessage,
  decideBlindAlert,
  isTransientQueryFailure,
  querySinceMs,
  summarizeErrorBody,
} = require("./functionErrorWatchCore");

/** Where the between-runs state lives. Server-only in firestore.rules. */
const STATE_DOC = "opsMonitorState/functionErrors";

/**
 * Proof that a run HAPPENED, separate from what it found.
 *
 * This watch's healthy output is silence, so a scheduled invocation that never
 * completes looks exactly like a quiet window — the query was built fail-closed
 * and the invocation was left fail-open. The heartbeat is what tells those
 * apart: stamped on every completion including a blind one, and watched by
 * `opsHeartbeatCheck`'s dead-man's switch (opsHeartbeatCore.js HEARTBEATS).
 *
 * A separate document from STATE_DOC on purpose — a blind run must record that
 * it ran without touching the streak counters and cooldowns, which it has no
 * fresh information about.
 */
const HEARTBEAT_DOC = "opsMonitorState/functionErrorsHeartbeat";

/**
 * How large a gap between runs is worth reporting. The schedule is 5 minutes;
 * past this the watch was NOT running, and whatever happened in the gap went
 * unobserved. Reported retroactively on the next successful run — the
 * dead-man's switch catches a watch that never comes back, this catches one
 * that does and names the window nobody was looking at.
 */
const GAP_ALERT_MS = 20 * 60_000;

/** How far back each run looks. Slightly wider than the schedule, so a late
 * log entry is not lost in the seam between two windows; the per-function
 * cooldown absorbs the resulting double-count. */
const WINDOW_MINUTES = 7;

const LOGGING_ENDPOINT = "https://logging.googleapis.com/v2/entries:list";
const SCOPE = "https://www.googleapis.com/auth/logging.read";

/**
 * The Cloud Logging filter.
 *
 * Both generations are covered: v2 functions run on Cloud Run
 * (`cloud_run_revision`, name in `service_name`), v1 functions report as
 * `cloud_function` (name in `function_name`). Watching only one would leave a
 * whole generation unmonitored — the same mistake the memory-floor guard made
 * before #2233.
 */
function buildFilter(sinceIso) {
  return [
    'resource.type=("cloud_run_revision" OR "cloud_function")',
    "severity>=ERROR",
    `timestamp>="${sinceIso}"`,
  ].join(" AND ");
}

/** Function name from either generation's label shape. */
function functionNameOf(entry) {
  const labels = entry?.resource?.labels ?? {};
  return labels.service_name || labels.function_name || "";
}

/** The human-readable message, whichever field carries it. */
function messageOf(entry) {
  if (typeof entry?.textPayload === "string") return entry.textPayload;
  const j = entry?.jsonPayload;
  if (j) return String(j.message ?? j.msg ?? JSON.stringify(j)).slice(0, 2000);
  if (entry?.protoPayload?.status?.message) return String(entry.protoPayload.status.message);
  return "";
}

/** Backoff before each retry of a transient failure, inside one run. The
 * schedule's timeout is 120s, so the whole ladder stays well under it. */
const RETRY_DELAYS_MS = [1_000, 4_000];
/** Per-request ceiling, so one hung request cannot eat the run's timeout. */
const REQUEST_TIMEOUT_MS = 25_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** An Error carrying the HTTP status, so the caller can tell 403 from 502. */
function queryError(message, {status = null, permanent = false, transient = false} = {}) {
  const err = new Error(message);
  err.status = status;
  err.permanent = permanent;
  err.transient = transient;
  return err;
}

/**
 * Fetch ERROR-and-above entries for the window. Throws on failure — the caller
 * turns that into an alert rather than a silent zero.
 *
 * Transient failures (5xx, 429, a dropped connection) are retried here before
 * they count as a failed run; a configuration failure (401/403/400/404) is
 * thrown at once, since retrying cannot change it.
 */
async function fetchErrorEntries({
  projectId, sinceIso, auth, fetchImpl = fetch, pageSize = 500,
  retryDelaysMs = RETRY_DELAYS_MS, sleepFn = sleep,
}) {
  // Deferred require: see the module header.
  const {GoogleAuth} = require("google-auth-library");
  const client = auth ?? new GoogleAuth({scopes: [SCOPE]});
  const token = await client.getAccessToken();
  const accessToken = typeof token === "string" ? token : token?.token;
  if (!accessToken) {
    throw queryError("could not obtain an access token for Cloud Logging", {permanent: true});
  }

  const request = async () => {
    let res;
    try {
      res = await fetchImpl(LOGGING_ENDPOINT, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          resourceNames: [`projects/${projectId}`],
          filter: buildFilter(sinceIso),
          orderBy: "timestamp desc",
          pageSize,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      // No HTTP answer at all — network, DNS, timeout. Transient.
      throw queryError(`Cloud Logging entries:list request failed: ${err?.message || err}`,
        {transient: true});
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const detail = summarizeErrorBody(body);
      throw queryError(
        `Cloud Logging entries:list ${res.status}${detail ? `: ${detail}` : ""}`,
        {status: res.status},
      );
    }
    return res.json();
  };

  let data;
  for (let attempt = 0; ; attempt += 1) {
    try {
      data = await request();
      break;
    } catch (err) {
      if (!isTransientQueryFailure(err) || attempt >= retryDelaysMs.length) {
        err.attempts = attempt + 1;
        throw err;
      }
      console.warn(`[functionErrorWatch] ${err.message} — retrying (${attempt + 1}/${retryDelaysMs.length})`);
      await sleepFn(retryDelaysMs[attempt]);
    }
  }

  return (data.entries ?? []).map((e) => ({
    functionName: functionNameOf(e),
    message: messageOf(e),
    severity: e.severity,
    timestamp: e.timestamp,
  }));
}

/**
 * One monitoring pass.
 *
 * `injectedEntries` exists for the synthetic test, and is the reason that test
 * is worth anything: it runs THIS function, with the real decision logic, the
 * real state document and the real alert channel. A synthetic test that built
 * its own message and sent it directly would prove the mailer works and
 * nothing about whether an actual OOM would reach anyone.
 *
 * `drill` marks that run as a test press. It then leaves the live heartbeat
 * alone (a drill read no logs, so stamping it would hide a stopped watch and
 * the coverage gap) and starts from an empty state, so the cooldown of the
 * last drill cannot silence this one.
 *
 * @param {object} [deps]
 * @return {Promise<object>} A summary for the caller/logs.
 */
async function runFunctionErrorWatch(deps = {}) {
  const db = deps.db ?? getFirestore();
  const now = deps.now ?? Date.now();
  const drill = deps.drill === true;
  const alertFn = deps.sendOpsAlert ?? sendOpsAlert;
  const projectId = deps.projectId ?? process.env.GCLOUD_PROJECT ?? "";
  const stateRef = db.doc(deps.stateDoc ?? STATE_DOC);
  const heartbeatRef = db.doc(deps.heartbeatDoc ?? HEARTBEAT_DOC);

  // Read BEFORE the run so a gap is measured against the previous completion.
  let previousRunAt = null;
  let heartbeat = {};
  try {
    const hb = drill ? null : await heartbeatRef.get();
    heartbeat = (hb?.exists ? hb.data() : null) ?? {};
    const prev = Date.parse(heartbeat.checkedAt ?? "");
    if (Number.isFinite(prev)) previousRunAt = prev;
  } catch { /* no heartbeat yet, or unreadable — treated as "no previous run" */ }
  const lastSuccessAt = Date.parse(heartbeat.lastSuccessAt ?? "");

  /** Stamp the run. `checkedAt` is one of opsHeartbeatCore's TS_FIELDS. */
  const stampHeartbeat = async (outcome, extra = {}) => {
    if (drill) return;
    try {
      await heartbeatRef.set({
        checkedAt: new Date(now).toISOString(),
        outcome,
        ...extra,
      }, {merge: true});
    } catch (err) {
      console.error("[functionErrorWatch] heartbeat write failed:", err?.message || err);
    }
  };

  // After blind runs, read back to the last run that could see, so the window
  // they skipped is still checked.
  const sinceMs = querySinceMs({
    now,
    windowMinutes: WINDOW_MINUTES,
    lastSuccessAt: Number.isFinite(lastSuccessAt) ? lastSuccessAt : null,
  });
  const sinceIso = new Date(sinceMs).toISOString();

  let entries;
  let queryFailed = null;
  let queryFailure = null;
  if (deps.injectedEntries) {
    entries = deps.injectedEntries;
  } else {
    try {
      entries = await (deps.fetchErrorEntries ?? fetchErrorEntries)({
        projectId, sinceIso, auth: deps.auth, fetchImpl: deps.fetchImpl,
      });
    } catch (err) {
      queryFailed = err?.message || String(err);
      queryFailure = err;
      entries = [];
    }
  }

  // A monitor that cannot see must say so — but a single 502 from Google's
  // front end is not "cannot see", it is "could not see for one request".
  // Transient failures page only once they persist (decideBlindAlert); until
  // then the run is still recorded as blind, and the next successful run reads
  // back over the window this one missed. A configuration failure (403 etc.)
  // pages immediately, as before.
  if (queryFailed) {
    const blind = decideBlindAlert({failure: queryFailure ?? {}, heartbeat, now});
    if (blind.alert) {
      const minutes = blind.consecutiveBlindRuns * 5;
      await alertFn({
        title: "Cloud Functions monitoring is BLIND",
        severity: "critical",
        lines: [
          "The error watch could not read Cloud Logging, so this run checked nothing.",
          `Reason: ${queryFailed}`,
          ...(blind.transient ? [
            `This is a temporary-looking error, but it has now failed ` +
            `${blind.consecutiveBlindRuns} runs in a row (~${minutes} minutes, retried each time).`,
            "Treat backend health as UNKNOWN until this is fixed — not as healthy.",
            "Likely cause: a Cloud Logging API outage (check status.cloud.google.com).",
            "The watch will read back over the missed window once it can see again.",
          ] : [
            "Treat backend health as UNKNOWN until this is fixed — not as healthy.",
            "Likely causes: the functions service account lacks roles/logging.viewer,",
            "or the Logging API is disabled for the project.",
          ]),
        ],
        smtpUser: process.env.EMAIL_SMTP_USER,
        smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
        opsAlertEmails: process.env.OPS_ALERT_EMAILS,
        adminEmails: process.env.ADMIN_EMAILS,
        webhookUrl: process.env.OPS_ALERT_WEBHOOK_URL,
      });
    } else {
      console.warn(`[functionErrorWatch] blind run ${blind.consecutiveBlindRuns} ` +
        `(transient, not paging yet): ${queryFailed}`);
    }
    await stampHeartbeat("blind", {
      consecutiveBlindRuns: blind.consecutiveBlindRuns,
      lastBlindAlertAt: blind.lastBlindAlertAt,
      lastBlindReason: String(queryFailed).slice(0, 300),
    });
    return {ok: false, blind: true, alerted: blind.alert, transient: blind.transient, reason: queryFailed};
  }

  const prevSnap = drill ? null : await stateRef.get().catch(() => null);
  const state = prevSnap?.exists ? prevSnap.data() : {};

  const {alerts, nextState, summary} = decideAlerts({entries, state, now});
  const message = buildAlertMessage(alerts, summary);

  if (message) {
    await alertFn({
      ...message,
      smtpUser: process.env.EMAIL_SMTP_USER,
      smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
      opsAlertEmails: process.env.OPS_ALERT_EMAILS,
      adminEmails: process.env.ADMIN_EMAILS,
      webhookUrl: process.env.OPS_ALERT_WEBHOOK_URL,
    });
  }

  await stateRef.set(nextState, {merge: false});

  // A gap means this watch was NOT running, and nothing observed the functions
  // during it. Reported on the run that comes back, naming the window, because
  // "the alerts were quiet" and "nobody was listening" are the same silence
  // until someone says which it was.
  const gapMs = previousRunAt == null ? null : now - previousRunAt;
  if (gapMs != null && gapMs > GAP_ALERT_MS) {
    await alertFn({
      title: "Cloud Functions monitoring had a COVERAGE GAP",
      severity: "warning",
      lines: [
        `The error watch did not run between ${new Date(previousRunAt).toISOString()} ` +
        `and ${new Date(now).toISOString()} (${Math.round(gapMs / 60000)} minutes).`,
        "It is running again now, and this window was not checked — any function",
        "that failed during it produced no alert.",
        "Cloud Logging still holds those entries; the gap is in the watching, not the data.",
      ],
      smtpUser: process.env.EMAIL_SMTP_USER,
      smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
      opsAlertEmails: process.env.OPS_ALERT_EMAILS,
      adminEmails: process.env.ADMIN_EMAILS,
      webhookUrl: process.env.OPS_ALERT_WEBHOOK_URL,
    });
  }

  await stampHeartbeat(message ? "alerted" : "clean", {
    lastSuccessAt: new Date(now).toISOString(),
    consecutiveBlindRuns: 0,
    ...(sinceMs < now - WINDOW_MINUTES * 60_000 ? {lastCatchUpFrom: sinceIso} : {}),
  });

  console.log(`[functionErrorWatch] ${JSON.stringify({
    ...summary, alerts: alerts.length, gapMinutes: gapMs == null ? null : Math.round(gapMs / 60000),
  })}`);
  return {ok: true, alerted: Boolean(message), alerts, summary, gapMs};
}

module.exports = {
  runFunctionErrorWatch,
  HEARTBEAT_DOC,
  GAP_ALERT_MS,
  fetchErrorEntries,
  buildFilter,
  functionNameOf,
  messageOf,
  STATE_DOC,
  WINDOW_MINUTES,
  RETRY_DELAYS_MS,
};
