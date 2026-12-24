/**
 * Platform Health — admin diagnostics for the AI agent pipeline.
 *
 * Three callables, all admin-only:
 *   1. getPlatformHealth     — read-only snapshot. Pings Anthropic, reads
 *                              agentControl docs, counts the CBC KB seed +
 *                              Firestore overlay, summarises recent jobs.
 *   2. initializeAgentPipeline — creates missing agentControl docs (paused=false).
 *                              Idempotent.
 *   3. runSampleAgentJob     — fires a real agent brief through Aria → Cala →
 *                              Reva so the admin can watch the pipeline end-to-end.
 */

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("../authGuard");
const {assertCallableRateLimit} = require("../rateLimit");
const {defineSecret} = require("firebase-functions/params");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");

const {getUserRole, isAdminRole} = require("../aiService");
const {anthropicFetch} = require("../anthropicFetch");
const {
  getActiveKbState,
  getAllTopics,
} = require("../teacherTools/cbcKnowledge");

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const {resolveAppCheckEnforcement} = require("../appCheckEnforcement");
// Graduated App Check enforcement — see functions/appCheckEnforcement.js.
// APPCHECK_ENFORCE=1 enforces every endpoint; APPCHECK_ENFORCE_LABELS="<label>,…"
// enforces only the named ones (canary); neither = observe-only (default).
const APPCHECK_ENFORCEMENT = resolveAppCheckEnforcement(process.env);
function shouldEnforceAppCheck(label) {
  return APPCHECK_ENFORCEMENT.enforces(label);
}

const AGENT_IDS = ["aria", "cala", "reva", "pubo", "quill", "vex"];

// Sample brief that fires through the pipeline. Picked from a Grade 6
// English topic that exists in the in-code seed so Cala never returns
// "topic not found" on a clean install.
const SAMPLE_BRIEF = {
  tool: "lesson_plan",
  grade: "G6",
  subject: "english",
  topic: "Reading Comprehension",
  subtopic: "Identifying main ideas",
  term: 1,
  duration: 40,
  brief: "Single-period lesson on identifying main ideas in short passages.",
};

async function requireAdmin(request) {
  await assertVerifiedAuth(request);
  const role = await getUserRole(request.auth.uid);
  if (!isAdminRole(role)) {
    throw new HttpsError("permission-denied", "Admins only.");
  }
  return request.auth.uid;
}

/**
 * Tiny Anthropic ping. One token in, one out. Confirms the key is alive
 * without burning meaningful budget. Returns
 *   { ok, model, error, keyMissing }
 * where keyMissing distinguishes "secret value is empty" (admin needs
 * to run firebase functions:secrets:set ...) from "secret is set but
 * the API call failed" (transient rate-limit / 5xx / network — already
 * the existing live Anthropic features would be failing too, no admin
 * fix needed).
 */
async function pingAnthropic(anthropicApiKeySecret) {
  const apiKey = anthropicApiKeySecret.value() ||
    process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      keyMissing: true,
      error: "ANTHROPIC_API_KEY secret is not set in Firebase Functions.",
    };
  }
  const model = process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001";
  try {
    const res = await anthropicFetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model,
        max_tokens: 1,
        messages: [{role: "user", content: "ping"}],
      }),
    }, {maxRetries: 0, label: "platformHealth.ping"});
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return {
        ok: false,
        keyMissing: false,
        model,
        error: `Anthropic returned ${res.status}: ${txt.slice(0, 200)}`,
      };
    }
    return {ok: true, keyMissing: false, model};
  } catch (err) {
    return {
      ok: false,
      keyMissing: false,
      model,
      error: `Anthropic ping failed: ${String(err && err.message || err)
        .slice(0, 200)}`,
    };
  }
}

// The ping is a paid message. Opening the page reads the last answer; it is
// asked again when that is over an hour old, when it was a failure (so a
// recovered service is not shown as down for an hour), or on Refresh.
const PING_KEEP_MS = 60 * 60 * 1000;
const PING_DOC = "opsMonitorState/anthropicPing";

async function anthropicStatus({fresh, ping, db, now = Date.now()}) {
  const ref = db.doc(PING_DOC);
  if (!fresh) {
    const snap = await ref.get().catch(() => null);
    const last = snap && snap.exists ? snap.data() : null;
    if (last && last.ok && now - Number(last.checkedAt || 0) < PING_KEEP_MS) return last;
  }
  const result = {model: null, error: null, ...(await ping()), checkedAt: now};
  await ref.set(result).catch((err) => console.warn("[platformHealth] ping not kept", err && err.message));
  return result;
}

async function readAgentControl() {
  const db = getFirestore();
  const out = {};
  await Promise.all(AGENT_IDS.map(async (id) => {
    const snap = await db.doc(`agentControl/${id}`).get().catch(() => null);
    if (snap && snap.exists) {
      const data = snap.data() || {};
      out[id] = {exists: true, paused: Boolean(data.paused)};
    } else {
      // A read that failed is not "missing".
      out[id] = {exists: snap ? false : null, paused: false};
    }
  }));
  return out;
}

async function summariseKb() {
  let activeState = null;
  try {
    activeState = await getActiveKbState();
  } catch {
    activeState = null;
  }
  const topics = getAllTopics ? await getAllTopics().catch(() => []) : [];
  const byGrade = {};
  const bySubject = {};
  topics.forEach((t) => {
    const g = String(t.grade || "?").toUpperCase();
    const s = String(t.subject || "?").toLowerCase();
    byGrade[g] = (byGrade[g] || 0) + 1;
    bySubject[s] = (bySubject[s] || 0) + 1;
  });
  return {
    activeVersion: activeState?.version || null,
    usePrivateCurriculum: Boolean(activeState?.usePrivateCurriculum),
    totalTopics: topics.length,
    byGrade,
    bySubject,
  };
}

async function summariseRecentJobs() {
  const db = getFirestore();
  const snap = await db.collection("agentJobs")
    .orderBy("createdAt", "desc")
    .limit(50)
    .get()
    .catch(() => null);
  if (!snap) return {total: 0, byStatus: {}, last: null};
  const byStatus = {};
  let last = null;
  snap.forEach((doc) => {
    const d = doc.data() || {};
    const st = d.status || "unknown";
    byStatus[st] = (byStatus[st] || 0) + 1;
    if (!last || (d.createdAt && d.createdAt > (last.createdAt || 0))) {
      last = {id: doc.id, ...d};
    }
  });
  return {
    total: snap.size,
    byStatus,
    last: last ? {
      id: last.id,
      status: last.status,
      agentId: last.agentId,
      createdAt: last.createdAt || null,
    } : null,
  };
}

function createGetPlatformHealth(anthropicApiKeySecret) {
  return onCall({
    secrets: [anthropicApiKeySecret],
    region: "us-central1",
    // Admin-only: one instance serves 80 concurrent requests, and an uncapped
    // callable reserves up to 100 vCPUs of the us-central1 CPU quota.
    maxInstances: 2,
    timeoutSeconds: 30,
    memory: "256MiB",
    enforceAppCheck: shouldEnforceAppCheck("getPlatformHealth"),
  }, async (request) => {
    await requireAdmin(request);
    await assertCallableRateLimit(request, {action: "getPlatformHealth", userPerMin: 30});
    const [anthropic, agentControl, kb, recentJobs] = await Promise.all([
      anthropicStatus({
        fresh: Boolean(request.data && request.data.fresh === true),
        ping: () => pingAnthropic(anthropicApiKeySecret),
        db: getFirestore(),
      }),
      readAgentControl(),
      summariseKb(),
      summariseRecentJobs(),
    ]);
    const missingAgentControlDocs = AGENT_IDS.filter(
      (id) => agentControl[id]?.exists === false,
    );
    return {
      checkedAt: Date.now(),
      anthropic,
      agentControl,
      missingAgentControlDocs,
      kb,
      recentJobs,
    };
  });
}

function createInitializeAgentPipeline() {
  return onCall({
    region: "us-central1",
    // Admin-only: one instance serves 80 concurrent requests, and an uncapped
    // callable reserves up to 100 vCPUs of the us-central1 CPU quota.
    maxInstances: 2,
    timeoutSeconds: 30,
    memory: "256MiB",
    enforceAppCheck: shouldEnforceAppCheck("initializeAgentPipeline"),
  }, async (request) => {
    const uid = await requireAdmin(request);
    const db = getFirestore();
    const created = [];
    const skipped = [];
    await Promise.all(AGENT_IDS.map(async (id) => {
      const ref = db.doc(`agentControl/${id}`);
      const snap = await ref.get();
      if (snap.exists) {
        skipped.push(id);
        return;
      }
      await ref.set({
        paused: false,
        createdBy: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedBy: uid,
        updatedAt: FieldValue.serverTimestamp(),
        initializedByHealthPanel: true,
      });
      created.push(id);
    }));
    return {ok: true, created, skipped};
  });
}

function createRunSampleAgentJob() {
  return onCall({
    region: "us-central1",
    // Admin-only: one instance serves 80 concurrent requests, and an uncapped
    // callable reserves up to 100 vCPUs of the us-central1 CPU quota.
    maxInstances: 2,
    timeoutSeconds: 30,
    memory: "256MiB",
    enforceAppCheck: shouldEnforceAppCheck("runSampleAgentJob"),
  }, async (request) => {
    const uid = await requireAdmin(request);
    const db = getFirestore();
    const ref = db.collection("agentJobs").doc();
    await ref.set({
      agentId: "aria",
      department: "content",
      status: "queued",
      input: SAMPLE_BRIEF,
      createdBy: uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      origin: "platformHealthPanel",
    });
    return {ok: true, jobId: ref.id};
  });
}

module.exports = {
  anthropicStatus,
  createGetPlatformHealth,
  createInitializeAgentPipeline,
  createRunSampleAgentJob,
};
