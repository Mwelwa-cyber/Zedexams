/**
 * expandKbLessons — admin-only maintenance callable.
 *
 * Writes lessons/{subtopicSlug}-t{1|2|3} subcollection docs for every
 * topic in a KB version without changing the active-version pointer.
 * This is the "re-expand" path for versions that were activated before
 * the lesson-expansion logic existed in activateSyllabusVersion.
 *
 * Input:
 *   { version?: string,   // defaults to active version
 *     grade?:   string,   // optional: scope to a single grade
 *     subject?: string,   // optional: scope to a single subject
 *     dryRun?:  boolean } // default false — set true to count only
 *
 * Output:
 *   { ok, version, topicsScanned, lessonsWritten, skipped, dryRun }
 *
 * Safety:
 *   - Defaults to dryRun=false. A lesson document that already exists only
 *     has its MISSING or EMPTY fields filled in (lessonFieldsToWrite): richer
 *     content, a human's verification and its origin are left as they are.
 *   - Hard cap of 3000 topic docs to stay inside the timeout budget.
 *     Narrow by grade/subject if you have more.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("../authGuard");

const {getUserRole} = require("../aiService");
const {
  getActiveKbVersion,
  normalizeGrade,
  normalizeSubject,
} = require("./cbcKnowledge");
const {buildModuleId} = require("./curriculumModuleSchema");

const MAX_TOPICS = 3000;
const BATCH_WRITE_LIMIT = 480;

function makeBatchWriter(db) {
  let batch = db.batch();
  let count = 0;
  let totalWrites = 0;

  const flush = async () => {
    if (count === 0) return;
    await batch.commit();
    batch = db.batch();
    count = 0;
  };

  const set = async (ref, data, opts) => {
    if (count >= BATCH_WRITE_LIMIT) await flush();
    batch.set(ref, data, opts || {});
    count++;
    totalWrites++;
  };

  const finish = async () => { await flush(); return totalWrites; };

  return {set, finish};
}

function subtopicName(s) {
  if (s == null) return "";
  if (typeof s === "string") return s.trim();
  if (typeof s === "object" && typeof s.name === "string") return s.name.trim();
  return "";
}

function isEmptyValue(v) {
  if (v == null) return true;
  if (typeof v === "string") return !v.trim();
  return Array.isArray(v) && v.length === 0;
}

/**
 * What to write for one lesson document. New document: everything. Existing
 * one: only fields it has nothing in, and null when there is nothing to add.
 * `set(merge: true)` alone would replace whole arrays, so the empty lists in
 * the base record would wipe authored vocabulary, exercises and activities.
 */
function lessonFieldsToWrite(existing, incoming) {
  if (!existing) return incoming;
  const out = {};
  for (const [key, value] of Object.entries(incoming)) {
    if (key === "updatedAt") continue;
    // Who verified a lesson, and where it came from, belong to its first author.
    if (key === "verifiedAt" || key === "verifiedBy" || key === "origin") continue;
    if (!isEmptyValue(value) && isEmptyValue(existing[key])) out[key] = value;
  }
  if (Object.keys(out).length === 0) return null;
  return {...out, updatedAt: incoming.updatedAt};
}

async function expandTopicLessons({topicId, topicData, topicsCol, writer, now, dryRun}) {
  const subs = Array.isArray(topicData.subtopics) ? topicData.subtopics : [];
  const competencies = Array.isArray(topicData.keyCompetencies) ?
    topicData.keyCompetencies.filter((s) => typeof s === "string" && s.trim()) :
    (Array.isArray(topicData.competencies) ?
      topicData.competencies.filter((s) => typeof s === "string" && s.trim()) : []);

  // Read what is there first, so nothing already written is replaced. A sub-topic
  // listed twice shares one document; the later one sees the earlier one's fields.
  const lessonsCol = topicsCol.doc(topicId).collection("lessons");
  const existing = new Map();
  const loadExisting = async () => {
    const snap = await lessonsCol.get();
    for (const d of snap.docs) existing.set(d.id, d.data() || {});
  };
  let loaded = false;

  let written = 0;
  for (const sub of subs) {
    const name = subtopicName(sub);
    if (!name || name === "(unnamed sub-topic)") continue;

    const specificCompetence = typeof sub === "object" && typeof sub.specificCompetence === "string" ?
      sub.specificCompetence.trim() : "";
    const learningActivities = typeof sub === "object" && Array.isArray(sub.learningActivities) ?
      sub.learningActivities.filter((s) => typeof s === "string" && s.trim()) : [];
    const expectedStandard = typeof sub === "object" && typeof sub.expectedStandard === "string" ?
      sub.expectedStandard.trim() : "";

    const hasContent = specificCompetence || learningActivities.length || expectedStandard ||
      competencies.length;
    if (!hasContent) continue;

    const outcomes = specificCompetence ? [specificCompetence] : [];
    const assessmentCriteria = expectedStandard ? [expectedStandard] : [];
    const contentSummary = specificCompetence || expectedStandard ||
      (learningActivities.length ? learningActivities[0] : "");

    const lessonBase = {
      schemaVersion: "1.0",
      grade: topicData.grade || "",
      subject: topicData.subject || "",
      topic: topicData.topic || "",
      subtopic: name,
      suggestedLessons: 2,
      outcomes,
      competencies,
      vocabulary: [],
      contentSummary,
      teacherActivities: [],
      learnerActivities: learningActivities,
      teachingMaterials: [],
      assessmentCriteria,
      exercises: [],
      remedialActivities: [],
      extensionActivities: [],
      sourceDocId: topicData.sourceDocId || "",
      sourceStoragePath: topicData.sourceStoragePath || "",
      verifiedAt: now,
      verifiedBy: "expand_kb_lessons",
      origin: "expand_kb_lessons",
      updatedAt: now,
    };

    for (const term of [1, 2, 3]) {
      const moduleId = buildModuleId(name, term);
      if (!moduleId) continue;
      if (!loaded) {
        await loadExisting();
        loaded = true;
      }
      const fields = lessonFieldsToWrite(existing.get(moduleId), {...lessonBase, term});
      if (!fields) continue;
      existing.set(moduleId, {...(existing.get(moduleId) || {}), ...fields});
      if (!dryRun) await writer.set(lessonsCol.doc(moduleId), fields, {merge: true});
      written++;
    }
  }
  return written;
}

exports.expandKbLessons = onCall(
    {timeoutSeconds: 540, memory: "512MiB"},
    async (request) => {
      const uid = await assertVerifiedAuth(request, "Please sign in.");
      const role = await getUserRole(uid);
      if (role !== "admin" && role !== "superAdmin") {
        throw new HttpsError("permission-denied", "Admin only.");
      }

      const data = (request && request.data) || {};
      const dryRun = data.dryRun === true;
      const gradeFilter = typeof data.grade === "string" && data.grade ?
        normalizeGrade(data.grade) : null;
      const subjectFilter = typeof data.subject === "string" && data.subject ?
        normalizeSubject(data.subject) : null;

      const db = getFirestore();
      const version = (typeof data.version === "string" && data.version) ||
        await getActiveKbVersion();

      const topicsCol = db.collection("cbcKnowledgeBase").doc(version).collection("topics");
      const writer = makeBatchWriter(db);
      const now = FieldValue.serverTimestamp();

      let topicsScanned = 0;
      let lessonsWritten = 0;
      let skipped = 0;

      let pageStart = null;
      let morePages = true;
      const PAGE_SIZE = 200;

      while (morePages) {
        let q = topicsCol.orderBy("__name__").limit(PAGE_SIZE);
        if (pageStart) q = q.startAfter(pageStart);
        const page = await q.get();
        if (page.empty) { morePages = false; break; }

        for (const docSnap of page.docs) {
          if (topicsScanned >= MAX_TOPICS) { morePages = false; break; }
          topicsScanned++;

          const topicData = docSnap.data() || {};
          if (gradeFilter && normalizeGrade(topicData.grade) !== gradeFilter) {
            skipped++;
            continue;
          }
          if (subjectFilter && normalizeSubject(topicData.subject) !== subjectFilter) {
            skipped++;
            continue;
          }

          lessonsWritten += await expandTopicLessons({
            topicId: docSnap.id,
            topicData,
            topicsCol,
            writer,
            now,
            dryRun,
          });
        }

        if (page.docs.length < PAGE_SIZE) morePages = false;
        else pageStart = page.docs[page.docs.length - 1];
      }

      if (!dryRun) await writer.finish();

      return {
        ok: true,
        version,
        topicsScanned,
        lessonsWritten,
        skipped,
        dryRun,
      };
    },
);

exports.lessonFieldsToWrite = lessonFieldsToWrite;
exports.expandTopicLessons = expandTopicLessons;
