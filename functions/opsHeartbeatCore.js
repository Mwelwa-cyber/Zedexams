/**
 * Pure helpers for the cross-subsystem ops dead-man's-switch (OBS-004). No
 * firebase deps so they test under plain `node` (the *Core.js split).
 *
 * The per-subsystem canaries (dailyFirestoreBackup, storageBackupCheck,
 * rateLimitHealthCheck, backupCompletionCheck) each alert when THEIR subsystem
 * is unhealthy. But none of them can alert if their OWN scheduled trigger stops
 * firing — a dead cron writes no status doc and raises no alarm, so the failure
 * is invisible. This is a dead-man's-switch: it alerts on the ABSENCE of a
 * fresh heartbeat, catching a silently-stopped scheduled job.
 *
 * Each heartbeat is a status doc the subsystem writes on every run; a doc that
 * is missing or older than its max-age means that subsystem's cron has stopped.
 */

"use strict";

const HOUR_MS = 60 * 60 * 1000;

// Timestamp fields the ops status docs write (all ISO strings). The freshest
// of whichever are present is the heartbeat time.
const TS_FIELDS = ["checkedAt", "completeTime", "completedAt", "ranAt", "startTime"];

/**
 * The registry of heartbeats the switch watches. `kind`:
 *   - 'doc'   — a single fixed status doc updated every run.
 *   - 'dated' — one doc per UTC date; the freshest recent date is the heartbeat.
 *   - 'agent' — a scheduled AI agent. Its heartbeat is its last run that worked:
 *               the newest `agentJobs` row that is not `failed`, or, for Posta
 *               (`doc` set), the run stamp on its control document. `pauseDocs`
 *               are the agentControl documents an admin's Pause is written to.
 * `maxAgeHours` is how stale the freshest doc may be before the writing cron is
 * considered stopped (its own cadence + generous slack for a missed run).
 */
const HEARTBEATS = Object.freeze([
  {name: "firestore-backup", collection: "opsBackups", kind: "dated", maxAgeHours: 30,
    cron: "dailyFirestoreBackup (01:30 Lusaka)"},
  {name: "storage-backup", collection: "opsStorageBackups", kind: "dated", maxAgeHours: 30,
    cron: "storageBackupCheck (04:00 Lusaka)"},
  {name: "ratelimit-health", collection: "opsRateLimitHealth", doc: "status", kind: "doc", maxAgeHours: 4,
    cron: "rateLimitHealthCheck (hourly)"},
  // The error watch is the one heartbeat that guards a MONITOR, and it exists
  // because that monitor's healthy output is silence. functionErrorWatch speaks
  // only when it finds errors, so a run that never happens is indistinguishable
  // from a quiet window — the query was built fail-closed and the invocation
  // was left fail-open. This closes that: the watch stamps a heartbeat on every
  // completion, INCLUDING a blind one, so "no alerts" can be told apart from
  // "no runs".
  // 1h against a 5-minute cadence is deliberately generous — twelve missed runs
  // before it counts as stopped, so a single cold start or a Scheduler blip
  // never pages anyone.
  {name: "function-error-watch", collection: "opsMonitorState", doc: "functionErrorsHeartbeat",
    kind: "doc", maxAgeHours: 1, cron: "functionErrorWatch (every 5 minutes)"},
  // The model-existence check is the same shape: it speaks only when a model is
  // gone or going, so a run that never happens reads exactly like a quiet day.
  // 30h against a daily cadence (the backups' figure) — one missed run is not
  // an outage, two is.
  {name: "model-existence-check", collection: "opsMonitorState", doc: "modelExistenceHeartbeat",
    kind: "doc", maxAgeHours: 30, cron: "modelExistenceCheck (daily, 05:11 Lusaka)"},
  // Stamped on every run, also when Auto-approve is off and there is nothing to do.
  {name: "question-sweep", label: "Qix (question waiting list)", collection: "opsMonitorState", doc: "questionSweepHeartbeat",
    kind: "doc", maxAgeHours: 3, runs: "every 30 minutes", cron: "questionReviewSweep (every 30 minutes)"},
  // The scheduled AI agents. Marshal compares the others with their timetable,
  // but only files a report in the admin, and nothing at all watched Marshal or
  // Posta. The hourly ones get three missed runs, as does Echo.
  {name: "vigil", label: "Vigil (site monitor)", kind: "agent", agentId: "vigil", pauseDocs: ["vigil"],
    maxAgeHours: 3, runs: "every hour", cron: "hourlyMonitor (hourly)"},
  {name: "till", label: "Till (stuck payments)", kind: "agent", agentId: "till", pauseDocs: ["till"],
    maxAgeHours: 3, runs: "every hour", cron: "hourlyRevenueReconcile (hourly)"},
  {name: "marshal", label: "Marshal (checks the other agents)", kind: "agent", agentId: "marshal",
    pauseDocs: ["marshal"], maxAgeHours: 3, runs: "every hour", cron: "hourlyAgentSupervisor (hourly)"},
  {name: "echo", label: "Echo (support messages)", kind: "agent", agentId: "echo", pauseDocs: ["echo"],
    maxAgeHours: 6, runs: "every 2 hours", cron: "supportTriage (every 2 hours)"},
  {name: "posta", label: "Posta (email drafts)", kind: "agent", agentId: "posta",
    pauseDocs: ["emailAgent", "posta"], doc: "emailAgent", maxAgeHours: 30, runs: "every day at 08:00",
    cron: "emailAgentDailyDraft (daily, 08:00 Lusaka)"},
]);

/** Milliseconds from a Firestore Timestamp, a Date or an ISO string; null if none. */
function toMs(value) {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  const ms = value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/**
 * The last time a scheduled agent did its job, from what it left behind.
 * A run that failed is not a run: an agent that throws every hour has stopped
 * working just as surely as one that never starts.
 *
 * @param {object} args
 * @param {object[]} [args.jobs] newest-first agentJobs rows
 * @param {object[]} [args.controls] its agentControl documents
 * @param {boolean} [args.fromControl] the run stamp is on a control document
 * @returns {{paused: boolean, latestTsMs: number|null}}
 */
function agentHeartbeat({jobs = [], controls = [], fromControl = false}) {
  if (controls.some((c) => c && c.paused === true)) return {paused: true, latestTsMs: null};
  let latest = null;
  const consider = (value) => {
    const ms = toMs(value);
    if (ms != null && (latest == null || ms > latest)) latest = ms;
  };
  if (fromControl) {
    // lastRunAt also moves when an admin presses "Draft new emails now", which
    // says nothing about the timetable. It only stands in until the first
    // scheduled run has written its own stamp.
    for (const c of controls) consider(c && (c.lastScheduledRunAt || c.lastRunAt));
  } else {
    const good = jobs.find((j) => j && j.status !== "failed");
    if (good) consider(good.createdAt);
  }
  // Switched back on after a pause: it is owed its next run from then, so the
  // hours it was paused do not read as a stop.
  if (latest != null) for (const c of controls) if (c && c.paused === false) consider(c.updatedAt);
  return {paused: false, latestTsMs: latest};
}

/** One line of the alert for a job that has stopped. */
function heartbeatLine(r) {
  if (!r.label) {
    return `• ${r.name} (${r.cron}) — ${r.status}${r.ageHours != null ? ` (~${r.ageHours}h old)` : ""}`;
  }
  const when = r.ageHours != null ?
    `last worked about ${Math.round(r.ageHours)} hours ago` : "has no recent run that worked";
  return `• ${r.label} — ${when}. It should run ${r.runs}. (${r.cron})`;
}

/**
 * Freshest heartbeat timestamp (ms) from a status doc's known ISO fields, or
 * null when none parse. Pure.
 * @param {object|null|undefined} data
 * @returns {number|null}
 */
function docTimestampMs(data) {
  if (!data || typeof data !== "object") return null;
  let latest = null;
  for (const f of TS_FIELDS) {
    const v = data[f];
    const ms = typeof v === "string" ? Date.parse(v) : NaN;
    if (Number.isFinite(ms) && (latest == null || ms > latest)) latest = ms;
  }
  return latest;
}

/**
 * Classify one heartbeat from its freshest timestamp.
 *   - missing — no doc / no parseable timestamp (the cron has never run, or its
 *               docs vanished).
 *   - stale   — freshest doc older than maxAge (the cron has stopped firing).
 *   - fresh   — a recent heartbeat exists.
 * @returns {'missing'|'stale'|'fresh'}
 */
function classifyHeartbeat({latestTsMs, nowMs, maxAgeMs}) {
  if (latestTsMs == null || !Number.isFinite(Number(latestTsMs))) return "missing";
  return Number(nowMs) - Number(latestTsMs) > maxAgeMs ? "stale" : "fresh";
}

/**
 * Roll individual heartbeat verdicts into an overall health summary.
 * @param {Array<{name: string, status: string}>} results
 * @returns {{verdict: 'healthy'|'unhealthy', stale: string[], missing: string[], unhealthy: string[]}}
 */
function summarizeHeartbeats(results) {
  const list = Array.isArray(results) ? results : [];
  const stale = list.filter((r) => r && r.status === "stale").map((r) => r.name);
  const missing = list.filter((r) => r && r.status === "missing").map((r) => r.name);
  const unhealthy = [...missing, ...stale];
  return {verdict: unhealthy.length ? "unhealthy" : "healthy", stale, missing, unhealthy};
}

/**
 * Edge-triggered alert decision: alert when the fleet has JUST become
 * unhealthy, or when a job that was not already failing has stopped. An ongoing
 * outage is not repeated on every run. A status doc with no stored list says
 * nothing about which job was failing, so only the verdict is compared.
 * @param {'healthy'|'unhealthy'} current
 * @param {'healthy'|'unhealthy'|undefined|null} previous
 * @param {string[]} [unhealthy] names failing now
 * @param {string[]|null} [previousUnhealthy] names failing at the last run
 * @returns {boolean}
 */
function shouldAlertHeartbeat(current, previous, unhealthy = [], previousUnhealthy = null) {
  if (current !== "unhealthy") return false;
  if (previous !== "unhealthy") return true;
  return Array.isArray(previousUnhealthy) &&
    unhealthy.some((name) => !previousUnhealthy.includes(name));
}

/** Recent UTC date-keys (today + N-1 previous days), newest first. */
function recentUtcDateKeys(now, days = 3) {
  const keys = [];
  for (let i = 0; i < Math.max(1, days); i += 1) {
    keys.push(new Date(now.getTime() - i * 24 * HOUR_MS).toISOString().slice(0, 10));
  }
  return keys;
}

module.exports = {
  HOUR_MS,
  HEARTBEATS,
  TS_FIELDS,
  docTimestampMs,
  classifyHeartbeat,
  summarizeHeartbeats,
  shouldAlertHeartbeat,
  recentUtcDateKeys,
  agentHeartbeat,
  heartbeatLine,
};
