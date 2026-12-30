/**
 * Qix — the Central Question Bank review agent.
 *
 * A Firestore-triggered Cloud Function that reviews every question captured
 * into questionBank/{id}. Runs in the background (the teacher never waits) and
 * writes its verdict back onto the same doc — it does NOT spam the agentJobs
 * collection (per-question volume would drown the /admin/agents feed).
 *
 * Flow:
 *   1. Fire only on a doc whose reviewStatus === 'pending_review' and that has
 *      not been reviewed yet (no aiReview).
 *   2. Circuit breaker: agentControl/qix.paused.
 *   3. Deterministic dedup (questionDedupCore) against sibling questions — an
 *      exact/near hit short-circuits with NO model call (cheap) and links to
 *      the original.
 *   4. Otherwise an Anthropic Haiku review (tool-forced structured output)
 *      scores quality + curriculum fit and recommends approve / needs_admin /
 *      reject. Fail-closed to needs_admin on any error — nothing reaches the
 *      Master Bank without a clean pass.
 *
 * Region: africa-south1 (collocated with Firestore).
 *
 * This file is the I/O shim: Firestore trigger wiring, the Haiku model call,
 * and the circuit-breaker read. Every pure decision (prompt/payload shaping,
 * verdict payloads, dedup candidate shaping, the fail-closed default) lives in
 * ./questionReviewCore so it tests under plain `node`.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {onDocumentWritten} = require("firebase-functions/v2/firestore");
const {classifyDuplicate, recommendationToStatus} = require("./questionDedupCore");
const {classifyEmbeddingDuplicate} = require("./questionEmbeddingCore");
const {embedText} = require("../openaiEmbeddings");
const {
  MODEL,
  CANDIDATE_LIMIT,
  FINGERPRINT_LIMIT,
  DEDUP_CANDIDATE_FIELDS,
  SYSTEM_PROMPT,
  REVIEW_TOOL,
  clampStr,
  safeParseJson,
  readQuestion,
  buildUserContent,
  BLIND_SYSTEM_PROMPT,
  BLIND_TOOL,
  buildBlindContent,
  buildScores,
  embedTextFor,
  shouldReviewQuestion,
  collectDedupCandidates,
  pickFingerprintMatches,
  mergeDedupCandidates,
  isReadableReview,
  isAnswerMissing,
  buildAiReviewUpdate,
  buildDuplicateUpdate,
  buildFailClosedUpdate,
} = require("./questionReviewCore");
const {verdictOf} = require("./questionSweepCore");
const repeatCore = require("./questionRepeatCore");

const TRIGGER_OPTS = {
  document: "questionBank/{questionId}",
  region: "africa-south1",
  timeoutSeconds: 120,
  // 1 GiB, not 512 MiB: even with the dedup field mask (#2911) the review was
  // killed at 512 MiB on 2026-12-12 (522 and 538 MiB used). The CPU stays at
  // the 1 vCPU default, so this adds nothing to the Cloud Run CPU quota.
  memory: "1GiB",
};

/** The Firestore server-timestamp sentinel, as the Core builders expect it. */
function serverTimestamp() {
  return FieldValue.serverTimestamp();
}

/* --------------------------- dedup candidate read --------------------------- */

/**
 * Earlier copies of this exact question anywhere in the bank (same
 * fingerprint). Uses the automatic single-field index, so no new index.
 * Any failure returns [] and the review carries on as before.
 */
async function fetchFingerprintMatches(db, docData, selfId) {
  const fp = docData && docData.fingerprint;
  if (!fp) return [];
  try {
    const snap = await db.collection("questionBank")
      .where("fingerprint", "==", String(fp))
      .select(...DEDUP_CANDIDATE_FIELDS)
      .limit(FINGERPRINT_LIMIT)
      .get();
    const rows = [];
    snap.forEach((d) => rows.push({id: d.id, data: d.data()}));
    return pickFingerprintMatches(rows, selfId);
  } catch (err) {
    console.warn("[qix] fingerprint lookup failed", err && err.message);
    return [];
  }
}

async function fetchDedupCandidates(db, docData, selfId) {
  const [fingerprintHits, siblings] = await Promise.all([
    fetchFingerprintMatches(db, docData, selfId),
    fetchSiblingCandidates(db, docData, selfId),
  ]);
  return mergeDedupCandidates(fingerprintHits, siblings);
}

async function fetchSiblingCandidates(db, docData, selfId) {
  let q = db.collection("questionBank")
    .where("subject", "==", String(docData.subject || ""))
    .where("grade", "==", String(docData.grade || ""));
  if (docData.topic) q = q.where("topic", "==", String(docData.topic));
  // Read ONLY the fields collectDedupCandidates uses. Without the mask this
  // pulled up to CANDIDATE_LIMIT whole questionBank docs (stems, options,
  // images, stored aiReview, ...) into memory on every review, and the
  // trigger was killed at its 512 MiB limit (2026-12-08 ops alert).
  q = q.select(...DEDUP_CANDIDATE_FIELDS);
  let snap;
  try {
    snap = await q.limit(CANDIDATE_LIMIT).get();
  } catch (err) {
    // A missing composite index shouldn't crash the review — skip dedup.
    console.warn("[qix] dedup candidate query failed", err && err.message);
    return [];
  }
  const rows = [];
  snap.forEach((d) => rows.push({id: d.id, data: d.data()}));
  return collectDedupCandidates(rows, selfId);
}

/* ------------------------- the same question again ------------------------- */

// Rows with one wording to compare with. "Which one comes next?" has many.
const SAME_WORDS_LIMIT = 100;

/**
 * Settle a question the bank already holds, before anything is flagged or paid
 * for: put the new row away, and when it is an edit of a quiz question, update
 * that question's own row (rules: questionRepeatCore.js). Returns true when the
 * new row needs no review. A failed read returns false and it is reviewed.
 */
async function settleRepeat({db, questionId, docData}) {
  const bank = db.collection("questionBank");
  const row = {...docData, id: questionId, question: readQuestion(docData)};
  let earlier;
  try {
    const reads = [];
    if (row.fingerprint) reads.push(bank.where("fingerprint", "==", row.fingerprint).limit(SAME_WORDS_LIMIT));
    if (row.sourceRef) reads.push(bank.where("ownerId", "==", row.ownerId).where("sourceRef", "==", row.sourceRef).limit(10));
    const snaps = await Promise.all(reads.map((q) => q.select(...repeatCore.REPEAT_FIELDS).get()));
    earlier = snaps.flatMap((s) => s.docs.map((d) => ({...d.data(), id: d.id, question: readQuestion(d.data())})));
  } catch (err) {
    console.warn("[qix] repeat lookup failed", err && err.message);
    return false;
  }
  const {action, of} = repeatCore.decideRepeat(row, earlier);
  if (action === "new") return false;

  const stamps = {serverTimestamp, deleteField: () => FieldValue.delete()};
  const kept = action === "edit" ? repeatCore.editUpdate(of, row, stamps) : repeatCore.learnedFromRepeat(of, row);
  return db.runTransaction(async (tx) => {
    const [now, self] = await Promise.all([tx.get(bank.doc(of.id)), tx.get(bank.doc(questionId))]);
    // Changed by somebody since it was read: leave both rows to the review.
    if (!now.exists || now.get("data") !== of.data || now.get("reviewStatus") !== of.reviewStatus) return false;
    if (!self.exists || self.get("reviewStatus") !== "pending_review") return true;
    if (kept) tx.update(bank.doc(of.id), kept);
    tx.update(bank.doc(questionId), repeatCore.putAwayUpdate(of, row, stamps));
    return true;
  });
}

/* ----------------------------- the model calls ----------------------------- */

/**
 * The paid review of one question. Returns the parsed verdict, or null when the
 * reply was unreadable; throws when the model could not be reached. `lookalike`
 * is a shared question to compare it with (the sweep's use).
 */
async function askReviewer({apiKey, questionId, question, docData, lookalike = null}) {
  let cbcContextBlock = "";
  try {
    const {resolveCbcContext} = require("../teacherTools/cbcKnowledge");
    const cbc = await resolveCbcContext({
      grade: docData.grade, subject: docData.subject,
      topic: docData.topic, subtopic: docData.subtopic,
    });
    cbcContextBlock = (cbc && cbc.contextBlock) || "";
  } catch {
    // CBC context is a nice-to-have; the review still runs without it.
  }

  // One line per paid review, so Cloud Logging shows which capture path and
  // owner fed a spike (the cost rollup only records the tool name).
  console.info("[qix] paid review", {questionId, ownerId: docData.ownerId || null, source: docData.source || null});

  const {callAnthropic} = require("../aiService");
  const raw = await callAnthropic(apiKey, {
    systemPrompt: SYSTEM_PROMPT,
    messages: [{role: "user", content: buildUserContent(question, docData, cbcContextBlock, lookalike)}],
    model: MODEL,
    maxTokens: 1500,
    temperature: 0.1,
    tools: [REVIEW_TOOL],
    toolChoice: {type: "tool", name: "submit_review", disable_parallel_tool_use: true},
    track: {tool: "questionReview"},
  });
  const parsed = safeParseJson(raw);
  if (isReadableReview(parsed)) return parsed;
  console.warn("[qix] unreadable review response", {questionId, preview: clampStr(raw, 300)});
  return null;
}

/**
 * A second opinion on a doubted answer: the default (stronger) model answers
 * the question without being shown which choice is marked.
 */
async function askBlind({apiKey, question, docData}) {
  const {callAnthropic} = require("../aiService");
  return safeParseJson(await callAnthropic(apiKey, {
    systemPrompt: BLIND_SYSTEM_PROMPT,
    messages: [{role: "user", content: buildBlindContent(question, docData)}],
    maxTokens: 600,
    temperature: 0,
    tools: [BLIND_TOOL],
    toolChoice: {type: "tool", name: "submit_answer", disable_parallel_tool_use: true},
    track: {tool: "questionReview"},
  }));
}

/* ------------------------------- the runner ------------------------------- */

async function reviewQuestion({db, jobRef, questionId, docData, anthropicApiKeySecret, openaiApiKeySecret, autoApprove}) {
  const question = readQuestion(docData);

  // 0. The bank already holds this very question, or an earlier version of it.
  if (await settleRepeat({db, questionId, docData})) return;

  // 1. Deterministic dedup first — cheap, no model call. Not for a question
  // with pictures: this compares words only, and to it every "Which one comes
  // next?" is one question. Step 0 has compared their pictures.
  const candidates = repeatCore.hasPictures(question) ? [] : await fetchDedupCandidates(db, docData, questionId);
  const dup = classifyDuplicate(
    {fingerprint: docData.fingerprint, simhashTokens: docData.simhashTokens},
    candidates,
  );
  if (dup.isDuplicate) {
    await flagDuplicate(db, jobRef, dup);
    return;
  }

  // 1b. Semantic dedup — only when the free deterministic layers missed.
  // Embed this question and compare (cosine) against candidates that already
  // carry a stored embedding. Any failure (no key, network) returns null and we
  // fall through to the AI review — semantic dedup never breaks a review.
  let questionEmbedding = null;
  const openaiKey = (openaiApiKeySecret && openaiApiKeySecret.value()) ||
    process.env.OPENAI_API_KEY;
  if (openaiKey) {
    questionEmbedding = await embedText(openaiKey, embedTextFor(question), {track: {tool: "qix"}});
    if (questionEmbedding) {
      const semantic = classifyEmbeddingDuplicate(questionEmbedding, candidates);
      if (semantic.isDuplicate) {
        // Store the embedding too, so this row is still a candidate later.
        await flagDuplicate(db, jobRef, semantic, {embedding: questionEmbedding});
        return;
      }
    }
  }

  // 2. AI review.
  const apiKey = (anthropicApiKeySecret && anthropicApiKeySecret.value()) ||
    process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    await failClosed(jobRef, "AI reviewer not configured — sent to admin review.");
    return;
  }

  let parsed;
  try {
    parsed = await askReviewer({apiKey, questionId, question, docData});
  } catch (err) {
    console.error("[qix] Anthropic call failed", err && err.message);
    await failClosed(jobRef, "AI reviewer could not run — sent to admin review.");
    return;
  }
  if (!parsed) {
    await failClosed(jobRef, "AI review unreadable — sent to admin review.");
    return;
  }

  // Auto-approve never shares an answer the checker itself doubts: the question
  // waits, and the sweep (questionSweep.js) gets a second opinion on it.
  const {reviewStatus, masterEligible} = recommendationToStatus(
    parsed.recommendation, autoApprove && !isAnswerMissing(question) && verdictOf(parsed) !== "doubt",
  );
  await jobRef.set(
    buildAiReviewUpdate(parsed, {hasTopic: Boolean(String(docData.topic || "").trim()), reviewStatus, masterEligible, questionEmbedding, serverTimestamp}),
    {merge: true},
  );
}

/**
 * Write a duplicate verdict and link to the original (bumping its usage count).
 * Shared by the deterministic (exact/near) and semantic dedup paths. `extra`
 * merges additional fields onto the doc (e.g. the computed embedding).
 */
async function flagDuplicate(db, jobRef, dup, extra = {}) {
  await jobRef.set(buildDuplicateUpdate(dup, extra, serverTimestamp), {merge: true});
  try {
    await db.collection("questionBank").doc(dup.duplicateOf).set({
      usageCount: FieldValue.increment(1),
      updatedAt: serverTimestamp(),
    }, {merge: true});
  } catch (err) {
    console.warn("[qix] usage bump failed", err && err.message);
  }
}

/** Fail-closed: route to admin review, never to the Master Bank. */
async function failClosed(jobRef, summary) {
  await jobRef.set(buildFailClosedUpdate(summary, serverTimestamp), {merge: true});
}

// Cached snapshot of the agentControl/qix doc. Holds
// both the pause breaker and the opt-in auto-approve flag so we read the doc
// once per minute instead of on every question.
let controlCache = {expiresAt: 0, paused: false, autoApprove: false};
async function qixControl(db) {
  if (Date.now() < controlCache.expiresAt) return controlCache;
  let paused = false;
  let autoApprove = false;
  try {
    const snap = await db.collection("agentControl").doc("qix").get();
    const data = (snap.exists && snap.data()) || {};
    paused = Boolean(data.paused);
    autoApprove = Boolean(data.autoApprove);
  } catch {
    paused = false;
    autoApprove = false;
  }
  controlCache = {expiresAt: Date.now() + 60_000, paused, autoApprove};
  return controlCache;
}

/**
 * Factory for the questionBank review trigger (mirrors createAgentJobsOnCreate).
 */
function createQuestionReviewOnWrite(anthropicApiKeySecret, openaiApiKeySecret) {
  const secrets = [anthropicApiKeySecret];
  if (openaiApiKeySecret) secrets.push(openaiApiKeySecret);
  return onDocumentWritten(
    {...TRIGGER_OPTS, secrets},
    async (event) => {
      const after = event.data && event.data.after && event.data.after.data();
      const before = event.data && event.data.before && event.data.before.exists ? event.data.before.data() : null;
      // Only review questions explicitly queued for review and not yet judged
      // (deletions, already-reviewed docs and picture-only rewrites are skipped).
      if (!shouldReviewQuestion(after, before, event.params.questionId)) return;

      const db = getFirestore();
      const control = await qixControl(db);
      if (control.paused) return; // breaker tripped — leave pending

      const questionId = event.params.questionId;
      const jobRef = db.collection("questionBank").doc(questionId);
      try {
        await reviewQuestion({db, jobRef, questionId, docData: after, anthropicApiKeySecret, openaiApiKeySecret, autoApprove: control.autoApprove});
      } catch (err) {
        console.error("[qix] review failed", err && err.message);
        await failClosed(jobRef, "Review failed — sent to admin review.").catch(() => {});
      }
    },
  );
}

module.exports = {
  createQuestionReviewOnWrite,
  settleRepeat,
  askReviewer,
  askBlind,
  // exported for tests
  buildScores,
  readQuestion,
};
