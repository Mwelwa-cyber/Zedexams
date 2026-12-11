/**
 * Topic quizzes — the index rebuild (admin SDK).
 *
 * Reads every published past paper, its quiz and its questions, and writes
 * the two kinds of doc described in topicQuizIndexCore.js:
 *
 *   topicQuizIndex/catalog            what the /topics hub lists
 *   topicQuizIndex/{grade}_{subject}  which questions each topic draws on
 *
 * It only READS questions. Nothing about a question is written, copied or
 * changed: the index records where each tagged question lives, and the
 * learner's browser reads the question itself from the paper's own quiz.
 *
 * Kept fresh two ways:
 *   - rebuildTopicQuizIndexCron: once a night, after the day's tagging.
 *   - adminRebuildTopicQuizIndex: a staff-only callable, so an admin who has
 *     just tagged a paper can see its topics without waiting for the night.
 *
 * Cost: one read per published question per rebuild. A few hundred papers of
 * sixty questions is a few thousand reads a night.
 */
"use strict";

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {HttpsError, onCall} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {assertVerifiedAuth} = require("../authGuard");
const {getUserRole, isAdminRole} = require("../aiService");
const {normalizeSubject} = require("../dailyQuiz/dailyQuizCore");
const core = require("./topicQuizIndexCore");

const INDEX_COLLECTION = "topicQuizIndex";
const PAST_PAPERS_INDEX_DOC = "pastPapersIndex/published";

/**
 * Rebuild every topic index doc. Docs for a grade and subject that no longer
 * has any topic are deleted, so a learner never opens a topic that is gone.
 *
 * @returns {Promise<{docs: number, topics: number, papers: number, skipped: object}>}
 */
async function rebuildTopicQuizIndex(db) {
  const indexSnap = await db.doc(PAST_PAPERS_INDEX_DOC).get();
  const listed = (indexSnap.exists ? indexSnap.data()?.papers : []) || [];
  const withQuiz = listed.filter((p) => p && p.id && p.quizId &&
    (!p.quizStatus || p.quizStatus === "attached"));

  const entries = [];
  if (withQuiz.length) {
    const paperSnaps = await db.getAll(...withQuiz.map((p) => db.collection("pastPapers").doc(String(p.id))));
    const papers = paperSnaps
        .filter((s) => s.exists)
        .map((s) => ({id: s.id, ...s.data()}))
        .filter((p) => p.status === "published" && p.quizId);

    if (papers.length) {
      const quizSnaps = await db.getAll(...papers.map((p) => db.collection("quizzes").doc(String(p.quizId))));
      const quizById = new Map(quizSnaps.filter((s) => s.exists).map((s) => [s.id, s.data() || {}]));

      for (const paper of papers) {
        const quiz = quizById.get(String(paper.quizId));
        if (!quiz || quiz.isPublished !== true || quiz.publicAccess !== true) continue;
        try {
          const qs = await db.collection("quizzes").doc(String(paper.quizId))
              .collection("questions").orderBy("order", "asc").get();
          entries.push({paper, quiz, questions: qs.docs.map((d) => ({id: d.id, ...d.data()}))});
        } catch (err) {
          // One unreadable paper costs its own questions, never the index.
          console.warn("[topicQuizIndex] questions unreadable:", paper.id, err?.message || err);
        }
      }
    }
  }

  const {catalog, docs, skipped} = core.buildTopicIndex(entries, normalizeSubject);

  const existing = await db.collection(INDEX_COLLECTION).listDocuments();
  const keep = new Set([core.CATALOG_DOC_ID, ...docs.keys()]);

  const writer = db.bulkWriter();
  for (const [docId, data] of docs) {
    writer.set(db.collection(INDEX_COLLECTION).doc(docId), {
      ...data,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  for (const ref of existing) {
    if (!keep.has(ref.id)) writer.delete(ref);
  }
  let topics = 0;
  for (const d of docs.values()) topics += d.topics.length;
  writer.set(db.collection(INDEX_COLLECTION).doc(core.CATALOG_DOC_ID), {
    ...catalog,
    topicCount: topics,
    paperCount: entries.length,
    updatedAt: FieldValue.serverTimestamp(),
  });
  await writer.close();

  return {docs: docs.size, topics, papers: entries.length, skipped};
}

const rebuildTopicQuizIndexCron = onSchedule({
  maxInstances: 1,
  // 01:15 Lusaka — after the 00:05 daily quiz build, before learners wake.
  schedule: "15 1 * * *",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 300,
  memory: "512MiB",
}, async () => {
  try {
    const out = await rebuildTopicQuizIndex(getFirestore());
    console.log("[topicQuizIndex] cron rebuilt", out);
  } catch (err) {
    console.error("[topicQuizIndex] cron rebuild failed", err?.message || err);
  }
});

async function adminRebuildTopicQuizIndexHandler(request) {
  const uid = await assertVerifiedAuth(request);
  if (!isAdminRole(await getUserRole(uid))) {
    throw new HttpsError("permission-denied", "Staff only.");
  }
  return rebuildTopicQuizIndex(getFirestore());
}

const adminRebuildTopicQuizIndex = onCall(
    {region: "us-central1", timeoutSeconds: 300, memory: "512MiB"},
    adminRebuildTopicQuizIndexHandler,
);

module.exports = {
  INDEX_COLLECTION,
  rebuildTopicQuizIndex,
  rebuildTopicQuizIndexCron,
  adminRebuildTopicQuizIndex,
  adminRebuildTopicQuizIndexHandler,
};
