/**
 * Quill — QA Smoke Runner.
 *
 * The Cloud-Function side of Quill. Runs a Firestore-only QA pass:
 *   - count of agentJobs by status (current snapshot)
 *   - jobs stuck in `running` for >2h
 *   - recent agentJobs failures (last 24h) with their error message
 *   - count of aiGenerations created in the last 24h
 *   - KB freshness check: cbcKnowledgeBase/{version}/topics doc count
 *
 * Quill never writes to aiGenerations or modifies state — it only
 * reports. Output is appended as a new agentJobs doc with
 * `agentId: 'quill'`, `status: 'done'`. The dashboard surfaces it in
 * the QA/Eng tab.
 *
 * The "scripted" Quill (file-integrity, schema, sanitiser tests) lives
 * in a separate GitHub Action (.github/workflows/agent-qa-smoke.yml,
 * Phase 3+). They're complementary: one runs against Firestore data,
 * the other against the source repo.
 */

const {Timestamp, getFirestore} = require("firebase-admin/firestore");

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

async function countByStatus(db) {
  // Firestore has no aggregate `count by group` for one-shot reads;
  // pull a bounded slice and tally client-side. Caps at 500 to keep the
  // function cheap even if the queue grows.
  const snap = await db.collection("agentJobs")
    .orderBy("createdAt", "desc")
    .limit(500)
    .get();
  const counts = {};
  snap.forEach((doc) => {
    const s = (doc.data() || {}).status || "unknown";
    counts[s] = (counts[s] || 0) + 1;
  });
  return counts;
}

async function findStuckJobs(db, now) {
  const cutoff = Timestamp.fromDate(new Date(now - TWO_HOURS_MS));
  const snap = await db.collection("agentJobs")
    .where("status", "==", "running")
    .where("createdAt", "<", cutoff)
    // The deployed (status, createdAt desc) index serves this order only.
    .orderBy("createdAt", "desc")
    .limit(20)
    .get()
    .catch((err) => {
      console.error("[Quill] stuck-job query failed", err && err.message);
      return null;
    });
  if (!snap) return null;
  return snap.docs.map((d) => {
    const data = d.data() || {};
    return {
      id: d.id,
      agentId: data.agentId || null,
      department: data.department || null,
      stuckSince: data.updatedAt || data.createdAt || null,
    };
  });
}

async function findRecentFailures(db, now) {
  const cutoff = Timestamp.fromDate(new Date(now - ONE_DAY_MS));
  const snap = await db.collection("agentJobs")
    .where("status", "==", "failed")
    .where("createdAt", ">=", cutoff)
    .orderBy("createdAt", "desc")
    .limit(20)
    .get()
    .catch((err) => {
      console.error("[Quill] recent-failure query failed", err && err.message);
      return null;
    });
  if (!snap) return null;
  return snap.docs.map((d) => {
    const data = d.data() || {};
    return {
      id: d.id,
      agentId: data.agentId || null,
      error: String(data.error || "").slice(0, 300),
    };
  });
}

async function countRecentGenerations(db, now) {
  const cutoff = Timestamp.fromDate(new Date(now - ONE_DAY_MS));
  const snap = await db.collection("aiGenerations")
    .where("createdAt", ">=", cutoff)
    .select()
    .get()
    .catch(() => null);
  return snap ? snap.size : null;
}

// Mirror of ACTIVE_KB_DOC_PATH in teacherTools/cbcKnowledge.js — the runtime
// pointer the generators actually read. It lives INSIDE cbcKnowledgeBase, so
// it must never be mistaken for a version document.
const KB_META_ID = "_meta";

async function kbHealthCheck(db) {
  // listDocuments (not .get()) because a version doc may hold only a
  // `topics` subcollection and no fields of its own; .get() skips those.
  const refs = await db.collection("cbcKnowledgeBase").listDocuments()
    .catch(() => null);
  if (!refs) {
    return {versions: 0, topicsLatest: 0, ok: false, note: "Could not list KB versions."};
  }
  const ids = refs.map((r) => r.id).filter((id) => id !== KB_META_ID).sort();
  if (ids.length === 0) {
    return {versions: 0, topicsLatest: 0, ok: false, note: "No KB versions found."};
  }
  // Check the version generators really use; fall back to the newest id only
  // when there is no usable pointer.
  const meta = await db.doc(`cbcKnowledgeBase/${KB_META_ID}`).get()
    .catch(() => null);
  const pointer = meta && meta.exists ? (meta.data() || {}).version : null;
  const active = typeof pointer === "string" && pointer ? pointer : ids[ids.length - 1];
  const topics = await db.collection(`cbcKnowledgeBase/${active}/topics`)
    .select()
    .get()
    .catch(() => null);
  return {
    versions: ids.length,
    latestVersion: active,
    topicsLatest: topics ? topics.size : 0,
    ok: Boolean(topics && topics.size > 0),
  };
}

// db/now are injectable for plain-node tests (sibling-runner pattern);
// production callers pass nothing and get the live Firestore + clock.
async function runQuill({db = getFirestore(), now = Date.now()} = {}) {
  const [statusCounts, stuckRead, failuresRead, recentGenerations, kb] = await Promise.all([
    countByStatus(db),
    findStuckJobs(db, now),
    findRecentFailures(db, now),
    countRecentGenerations(db, now),
    kbHealthCheck(db),
  ]);

  // A read that failed is reported as unknown, never as "nothing is stuck".
  const stuck = stuckRead || [];
  const failures = failuresRead || [];
  const regressions = [];
  if (!stuckRead) regressions.push("Could not check for stuck jobs (query failed).");
  if (!failuresRead) regressions.push("Could not check for failed jobs (query failed).");
  if (stuck.length > 0) {
    regressions.push(`${stuck.length} jobs stuck in 'running' for >2h.`);
  }
  if (failures.length >= 3) {
    regressions.push(`${failures.length} agentJobs failed in the last 24h.`);
  }
  if (!kb.ok) {
    regressions.push("CBC knowledge base is empty or unreachable.");
  }

  return {
    ranAt: new Date(now).toISOString(),
    statusCounts,
    stuck,
    failures,
    recentGenerations,
    kb,
    regressions,
    ok: regressions.length === 0,
  };
}

module.exports = {
  runQuill,
  countByStatus,
  findStuckJobs,
  findRecentFailures,
  countRecentGenerations,
  kbHealthCheck,
};
