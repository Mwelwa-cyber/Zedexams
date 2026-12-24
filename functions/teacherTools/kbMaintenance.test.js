/**
 * The curriculum maintenance callables, against a small in-memory Firestore:
 *   - expandKbLessons fills gaps in a lesson and never replaces its content
 *   - cleanupArchivedSyllabusData refuses the live and the rollback version
 *   - resolveGradeSubjectCoverage answers by topic NAME
 *   - lookupTermModules finds modules for Forms, which are stored under G-codes
 *   - generateDiagram gives the slot back when no picture is made
 *
 * Run: node functions/teacherTools/kbMaintenance.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

class FakeHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ── A tiny Firestore: a Map of path → data ───────────────────────────────
let store = new Map();
let failReads = false;

function snapOf(path) {
  const data = store.get(path);
  return {id: path.split("/").pop(), exists: data !== undefined, data: () => data, ref: docRef(path)};
}
function docRef(path) {
  return {
    path,
    id: path.split("/").pop(),
    collection: (name) => query(`${path}/${name}`),
    get: async () => {
      if (failReads) throw new Error("backend unavailable");
      return snapOf(path);
    },
    delete: async () => store.delete(path),
    set: async (data, opts) => {
      store.set(path, opts && opts.merge ? {...(store.get(path) || {}), ...data} : data);
    },
  };
}
function query(path, filters = [], after = null) {
  const depth = path.split("/").length + 1;
  return {
    doc: (id) => docRef(`${path}/${id}`),
    where: (field, _op, value) => query(path, [...filters, [field, value]], after),
    orderBy: () => query(path, filters, after),
    limit: () => query(path, filters, after),
    startAfter: (snap) => query(path, filters, snap.id),
    get: async () => {
      const docs = [...store.keys()]
          .filter((k) => k.startsWith(`${path}/`) && k.split("/").length === depth)
          .map(snapOf)
          .filter((d) => filters.every(([f, v]) => d.data()[f] === v))
          .filter((d) => !after || d.id > after);
      return {docs, empty: docs.length === 0, size: docs.length};
    },
  };
}
const db = {
  collection: (name) => query(name),
  doc: (path) => docRef(path),
  batch: () => {
    const writes = [];
    return {
      set: (ref, data, opts) => writes.push(() => ref.set(data, opts)),
      delete: (ref) => writes.push(async () => store.delete(ref.path)),
      commit: async () => {
        for (const w of writes) await w();
      },
    };
  },
};
const firestore = () => db;
firestore.FieldValue = {serverTimestamp: () => "now"};
const adminStub = {firestore};

const refunds = [];
let pictureFails = false;
const origLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request.startsWith("firebase-admin/")) return modularAdminModules(adminStub)[request];
  if (request === "firebase-functions/v2/https") {
    return {HttpsError: FakeHttpsError, onCall: (opts, handler) => handler || opts};
  }
  if (request === "../authGuard") return {assertVerifiedAuth: async () => "admin-1"};
  if (request === "../aiService") return {getUserRole: async () => "admin", isStaffRole: () => true};
  if (request === "./generatorRateLimit") return {assertGeneratorRateLimit: async () => {}};
  if (request === "./usageMeter") {
    return {
      assertAndIncrement: async () => ({plan: "pro", period: "2026-12"}),
      refundGeneration: async (...args) => refunds.push(args),
    };
  }
  if (request === "../openaiClient") {
    return {callOpenAIImage: async () => {
      if (pictureFails) throw new FakeHttpsError("unavailable", "busy");
      throw new Error("not expected");
    }};
  }
  return origLoad.call(this, request, ...rest);
};

const {expandKbLessons, lessonFieldsToWrite} = require("./expandKbLessons");
const {cleanupArchivedSyllabusData} = require("./cleanupArchivedSyllabusData");
const {resolveGradeSubjectCoverage, lookupTermModules, invalidateKbCache} = require("./cbcKnowledge");
const {createGenerateDiagram} = require("./generateDiagram");

let passed = 0;
async function test(name, fn) {
  store = new Map();
  failReads = false;
  invalidateKbCache();
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}
const rejectsWith = (promise, code) => assert.rejects(promise, (e) => e.code === code);

(async () => {
  console.log("kbMaintenance");

  const V = "cbc-kb-test";
  const topicPath = `cbcKnowledgeBase/${V}/topics/fractions`;

  await test("expandKbLessons keeps authored lesson content and only fills the gaps", async () => {
    store.set(topicPath, {
      grade: "G5", subject: "mathematics", topic: "Fractions",
      subtopics: [{name: "Adding", specificCompetence: "Add fractions", learningActivities: ["Fold paper"], expectedStandard: "Adds"}],
    });
    const authored = {
      subtopic: "Adding", term: 1, vocabulary: ["numerator"], exercises: ["1/2 + 1/4"],
      outcomes: ["Authored outcome"], learnerActivities: [], origin: "admin", verifiedBy: "mr-banda",
    };
    store.set(`${topicPath}/lessons/adding-t1`, authored);
    const out = await expandKbLessons({data: {version: V}});
    assert.strictEqual(out.lessonsWritten, 3);
    const t1 = store.get(`${topicPath}/lessons/adding-t1`);
    assert.deepStrictEqual(t1.vocabulary, ["numerator"]);
    assert.deepStrictEqual(t1.exercises, ["1/2 + 1/4"]);
    assert.deepStrictEqual(t1.outcomes, ["Authored outcome"]);
    assert.strictEqual(t1.origin, "admin");
    assert.strictEqual(t1.verifiedBy, "mr-banda");
    assert.deepStrictEqual(t1.learnerActivities, ["Fold paper"]);
    assert.deepStrictEqual(store.get(`${topicPath}/lessons/adding-t2`).outcomes, ["Add fractions"]);
    // A second run has nothing left to add.
    assert.strictEqual((await expandKbLessons({data: {version: V}})).lessonsWritten, 0);
    assert.strictEqual(lessonFieldsToWrite({outcomes: ["x"]}, {outcomes: ["y"], vocabulary: [], updatedAt: "now"}), null);
  });

  await test("cleanup refuses the live version, the rollback version and an unreadable pointer", async () => {
    store.set("cbcKnowledgeBase/_meta", {version: "kb-live", previousVersion: "kb-previous"});
    const del = (version) => cleanupArchivedSyllabusData({data: {mode: "delete-version", version, confirmVersion: version}});
    await rejectsWith(del("kb-live"), "failed-precondition");
    await rejectsWith(del("kb-previous"), "failed-precondition");
    failReads = true;
    await rejectsWith(del("kb-previous"), "unavailable");
  });

  await test("deleting a version also clears an upload nobody finished", async () => {
    store.set("cbcKnowledgeBase/_meta", {version: "kb-live"});
    store.set("cbcKnowledgeBase/kb-new/draftTopics/a", {topic: "Matter"});
    store.set("cbcKnowledgeBase/kb-new/uploadStatus/f", {status: "error"});
    store.set("cbcKnowledgeBase/kb-live/topics/a", {topic: "Sets"});
    await cleanupArchivedSyllabusData({data: {mode: "delete-version", version: "kb-new", confirmVersion: "kb-new"}});
    assert.deepStrictEqual([...store.keys()].sort(), ["cbcKnowledgeBase/_meta", "cbcKnowledgeBase/kb-live/topics/a"]);
  });

  await test("coverage is keyed by the topic name the teacher picks", async () => {
    store.set("cbcKnowledgeBase/_meta", {version: V});
    store.set(topicPath, {
      grade: "G5", subject: "mathematics", topic: "Fractions Test Topic",
      subtopics: ["Adding", {name: "Comparing"}], specificOutcomes: ["Add like fractions"],
    });
    const cov = await resolveGradeSubjectCoverage({grade: "G5", subject: "mathematics"});
    assert.ok(cov.topics.includes("Fractions Test Topic"));
    assert.ok(cov.topics.every((t) => !t.includes("|")));
    assert.deepStrictEqual(cov.outcomesByTopic["Fractions Test Topic"], ["Add like fractions"]);
    assert.deepStrictEqual(cov.subtopicsByTopic["Fractions Test Topic"], ["Adding", "Comparing"]);
  });

  await test("a Form's modules are found under the G-code they are stored as", async () => {
    store.set("cbcKnowledgeBase/_meta", {version: V});
    store.set(topicPath, {grade: "G8", subject: "mathematics", topic: "Sets"});
    store.set(`${topicPath}/lessons/union-t1`, {subtopic: "Union", term: 1, outcomes: ["Find a union"]});
    const outline = await lookupTermModules({grade: "F1", subject: "mathematics", term: 1});
    assert.ok(outline, "Form 1 modules were found");
    assert.deepStrictEqual(outline.topics.map((t) => t.topic), ["Sets"]);
  });

  await test("a diagram that could not be made gives the slot back", async () => {
    pictureFails = true;
    const handler = createGenerateDiagram({value: () => "key"});
    await rejectsWith(handler({data: {prompt: "A cow standing in a field"}}), "unavailable");
    await rejectsWith(handler({data: {prompt: ""}}), "invalid-argument");
    assert.deepStrictEqual(refunds.map((r) => [r[0], r[2]]), [["admin-1", "diagram"], ["admin-1", "diagram"]]);
  });

  console.log(`\nkbMaintenance: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
