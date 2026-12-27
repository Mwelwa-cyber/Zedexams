/**
 * The backup Claude account: a second Anthropic API key, from a different
 * Anthropic account, that a Messages request is sent to once when the main
 * account cannot serve it. `anthropicFetch` is the only caller, so every
 * generator, chat, checker and agent gets this without knowing about it.
 *
 * WHEN THE BACKUP IS TRIED (`backupReason`)
 *   - the main key is rejected: revoked, disabled, expired (401);
 *   - the main account cannot pay: credit used up or a billing problem (402, or
 *     the 400 "credit balance is too low"), or the owner's own monthly spend
 *     limit is reached (a 400 too);
 *   - Anthropic is overloaded or failing (529, 5xx) after the usual retries.
 *
 * WHEN IT IS NOT, on purpose
 *   - an error in the request itself (other 400s, 404, 413): it would fail the
 *     same way twice;
 *   - a rate limit or Anthropic's own monthly cap (429). Those are limits
 *     Anthropic sets on the account, and its Usage Policy bars intentionally
 *     bypassing restrictions. The usual retries still apply; the way past them
 *     is a higher tier;
 *   - an organization Anthropic has put on hold, or a 403. The Usage Policy
 *     bars getting round a ban with another account.
 *
 * WHY THE KEY IS READ AT RUN TIME AND NOT BOUND WITH defineSecret()
 *   A bound secret with no value makes `firebase deploy` fail for EVERY
 *   function (see analyticsPurge.js, opsAlertSecrets.js). The backup is
 *   optional, so it is read from Secret Manager only when it is needed. No
 *   secret saved means no backup, and callers get the main account's own
 *   answer, exactly as before. The runtime account's read access to this one
 *   secret is granted by the deploy (scripts/deploy/grantBackupKeyAccess.mjs).
 *
 * The key is never logged and never leaves this module except as the
 * `x-api-key` header of a request to Anthropic.
 */

const BACKUP_SECRET = "ANTHROPIC_BACKUP_API_KEY";
const STATE_DOC = "opsMonitorState/anthropicBackup";

const KEEP_KEY_MS = 10 * 60 * 1000;
const KEEP_NONE_MS = 5 * 60 * 1000;
const READ_TIMEOUT_MS = 4_000;
const RECORD_TIMEOUT_MS = 2_000;

let cached = null; // {key, until}
let reading = null;

function withTimeout(promise, ms, what) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took too long`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function defaultAccessToken() {
  // Deferred: only needed when the main account has already failed.
  const {GoogleAuth} = require("google-auth-library");
  const auth = new GoogleAuth({scopes: ["https://www.googleapis.com/auth/cloud-platform"]});
  return auth.getAccessToken();
}

async function readSecret({project, fetchImpl, accessToken}) {
  const token = await accessToken();
  const res = await fetchImpl(
    `https://secretmanager.googleapis.com/v1/projects/${project}` +
    `/secrets/${BACKUP_SECRET}/versions/latest:access`,
    {headers: {Authorization: `Bearer ${token}`}},
  );
  if (!res.ok) {
    // 403 covers both "no such secret" and "no access to it": Google does not
    // say which to a caller without access.
    console.warn(`[anthropicBackup] no backup key available (HTTP ${res.status})`);
    return null;
  }
  const data = (await res.json())?.payload?.data;
  return data ? Buffer.from(data, "base64").toString("utf8").trim() || null : null;
}

/**
 * The backup key, or null when there is none. Never throws.
 * @param {{fresh?: boolean, env?: object, fetchImpl?: Function,
 *   accessToken?: Function, now?: number}} [opts]
 * @return {Promise<string|null>}
 */
async function getBackupKey(opts = {}) {
  const env = opts.env || process.env;
  const fromEnv = String(env[BACKUP_SECRET] || "").trim();
  if (fromEnv) return fromEnv;
  const project = env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  // Only a deployed function may ask Secret Manager: not a test, a script or
  // the emulator.
  if (!env.K_SERVICE || env.FUNCTIONS_EMULATOR === "true" || !project) return null;

  const now = opts.now ?? Date.now();
  if (!opts.fresh && cached && now < cached.until) return cached.key;
  if (!reading) {
    reading = withTimeout(readSecret({
      project,
      fetchImpl: opts.fetchImpl || fetch,
      accessToken: opts.accessToken || defaultAccessToken,
    }), READ_TIMEOUT_MS, "reading the backup key").catch((err) => {
      console.warn("[anthropicBackup] could not read the backup key:", err?.message);
      return null;
    }).then((key) => {
      cached = {key, until: now + (key ? KEEP_KEY_MS : KEEP_NONE_MS)};
      return key;
    }).finally(() => {
      reading = null;
    });
  }
  return reading;
}

/**
 * Why the backup account should be tried for this answer, or null when it
 * should not. The two 400s are told apart by their wording because Anthropic
 * gives them no error code of their own (platform.claude.com/docs/en/api/errors
 * and /rate-limits); wording that changes only means the backup is not tried.
 *
 * @param {number} status
 * @param {object} [body] the parsed error body
 * @return {string|null}
 */
function backupReason(status, body) {
  const error = body?.error || {};
  const message = String(error.message || "");
  if (error.details?.error_code === "organization_on_hold") return null;
  if (/organization has been disabled/i.test(message)) return null;
  if (status === 401) return "key_rejected";
  if (status === 402) return "billing";
  if (status === 400) {
    if (/credit balance is too low/i.test(message)) return "billing";
    if (/reached your specified (workspace )?API usage limits/i.test(message)) return "spend_limit";
    return null;
  }
  if (status === 529) return "overloaded";
  // 504 is a request that ran too long, which a second account cannot shorten.
  if (status >= 500 && status < 600 && status !== 504) return "server_error";
  return null;
}

/** Remember what happened for the alert (monitoring/backupKeyAlert.js). Never throws. */
async function recordBackupUse({reason, served, label, db}) {
  try {
    let store = db;
    if (!store) {
      const {getApps} = require("firebase-admin/app");
      if (!getApps().length) return;
      store = require("firebase-admin/firestore").getFirestore();
    }
    const at = Date.now();
    await withTimeout(store.doc(STATE_DOC).set({
      reason,
      label,
      ...(served ? {lastServedAt: at} : {lastFailedAt: at}),
    }, {merge: true}), RECORD_TIMEOUT_MS, "recording the backup use");
  } catch (err) {
    console.warn("[anthropicBackup] use not recorded:", err?.message);
  }
}

async function errorBodyOf(res) {
  if (typeof res.clone !== "function") return null;
  try {
    // A clone, so the caller can still read the main account's error.
    return await res.clone().json();
  } catch {
    return null;
  }
}

/**
 * Send a failed Messages request to the backup account, once.
 *
 * @param {{url: string, request: RequestInit, res: Response, label: string}} call
 *   `res` is the main account's final, failed answer.
 * @param {object} [deps] injected for tests
 * @return {Promise<Response|null>} the backup's answer, or null when the caller
 *   should keep the main account's.
 */
async function tryBackup({url, request, res, label}, deps = {}) {
  const reason = backupReason(res.status, await errorBodyOf(res));
  if (!reason) return null;
  const key = await (deps.getBackupKey || getBackupKey)();
  const headers = request?.headers || {};
  if (!key || key === headers["x-api-key"]) return null;

  const record = deps.record || recordBackupUse;
  let backupRes = null;
  try {
    backupRes = await fetch(url, {...request, headers: {...headers, "x-api-key": key}});
  } catch (err) {
    console.warn(`[${label}] backup Claude account: network error`, err?.message);
  }
  const served = Boolean(backupRes?.ok);
  console.warn(
    `[${label}] main Claude account could not serve (${reason}, HTTP ${res.status}); ` +
    `backup ${served ? "answered" : `failed (HTTP ${backupRes?.status ?? "none"})`}`,
  );
  await record({reason, served, label});
  return served ? backupRes : null;
}

module.exports = {
  BACKUP_SECRET,
  STATE_DOC,
  backupReason,
  getBackupKey,
  recordBackupUse,
  tryBackup,
};
