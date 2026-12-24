/**
 * Sharing a lesson plan, stopping, and the copies coming out of the bank.
 * Runs the real trigger and callable against a small in-memory Firestore.
 * Run: npm run test:template-sharing
 */
const assert = require("node:assert/strict");
const Module = require("node:module");

// ── A small Firestore ────────────────────────────────────────────────────
let store = new Map();
let autoId = 0;
let failRead = null;
let duringReview = null;
const clone = (v) => JSON.parse(JSON.stringify(v));
const FieldValue = {
  serverTimestamp: () => ({op: "now"}),
  delete: () => ({op: "delete"}),
  increment: (by) => ({op: "add", by}),
  arrayUnion: (...values) => ({op: "union", values}),
};
function apply(path, patch) {
  const doc = {...(store.get(path) || {})};
  for (const [k, v] of Object.entries(patch)) {
    if (v && v.op === "delete") delete doc[k];
    else if (v && v.op === "now") doc[k] = "now";
    else if (v && v.op === "add") doc[k] = (doc[k] || 0) + v.by;
    else if (v && v.op === "union") doc[k] = [...new Set([...(doc[k] || []), ...v.values])];
    else doc[k] = clone(v);
  }
  store.set(path, doc);
}
const refFor = (path) => ({
  id: path.split("/").pop(), path,
  get: async () => {
    if (failRead && failRead(path)) throw new Error("unavailable");
    const data = store.get(path);
    return {id: path.split("/").pop(), exists: Boolean(data), data: () => (data ? clone(data) : undefined), ref: refFor(path)};
  },
  update: async (patch) => {
    if (!store.has(path)) throw new Error(`no document ${path}`);
    apply(path, patch);
  },
});
const TESTS = {
  "==": (a, b) => a === b,
  "in": (a, b) => b.includes(a),
  "array-contains": (a, b) => Array.isArray(a) && a.includes(b),
  "array-contains-any": (a, b) => Array.isArray(a) && b.length <= 30 && a.some((x) => b.includes(x)),
};
function queryFor(name, filters = []) {
  return {
    where: (f, op, v) => queryFor(name, [...filters, [f, op, v]]),
    select: () => queryFor(name, filters),
    limit: () => queryFor(name, filters),
    doc: (id) => refFor(`${name}/${id || `new${autoId += 1}`}`),
    get: async () => {
      const docs = [];
      for (const [path, data] of store) {
        const [col, id, ...rest] = path.split("/");
        if (col !== name || rest.length) continue;
        if (filters.every(([f, op, v]) => TESTS[op](data[f], v))) docs.push({id, ref: refFor(path), data: () => clone(data)});
      }
      return {docs, size: docs.length, empty: !docs.length};
    },
  };
}
const db = {
  doc: refFor,
  collection: (name) => queryFor(name),
  runTransaction: async (fn) => {
    const writes = [];
    const result = await fn({
      get: (ref) => {
        assert.equal(writes.length, 0, "a transaction reads before it writes");
        return ref.get();
      },
      set: (ref, data) => writes.push(() => { store.delete(ref.path); apply(ref.path, data); }),
      update: (ref, patch) => writes.push(() => apply(ref.path, patch)),
      delete: (ref) => writes.push(() => store.delete(ref.path)),
    });
    writes.forEach((w) => w());
    return result;
  },
  recursiveDelete: async (ref) => {
    for (const path of [...store.keys()]) if (path === ref.path || path.startsWith(`${ref.path}/`)) store.delete(path);
  },
};

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const stubs = {
  "firebase-admin/firestore": {FieldValue, getFirestore: () => db},
  "firebase-functions/v2/firestore": {onDocumentWritten: (opts, handler) => handler},
  "firebase-functions/v2/https": {onCall: (opts, handler) => handler, HttpsError},
  "../authGuard": {assertVerifiedAuth: async (request) => request.auth.uid},
  "../aiService": {
    getAnthropicApiKey: () => "key", getUserRole: async () => "teacher", isStaffRole: () => true,
    callAnthropic: async () => {
      if (duringReview) await duringReview();
      return {approved: true, recommendations: []};
    },
  },
  "./cbcKnowledge": {getActiveKbVersion: async () => "kb1"},
};
const realLoad = Module._load;
Module._load = function(request, ...rest) {
  return stubs[request] || realLoad.call(this, request, ...rest);
};
const {createLessonPlanTemplateOnWrite, createRecordTemplateInteraction} = require("./templateBankFunctions");
const {sharingIsOn} = require("./templateSharing");
const onWrite = createLessonPlanTemplateOnWrite({});
const callable = createRecordTemplateInteraction();

// ── Teachers and plans ───────────────────────────────────────────────────
const planOf = (goal, extra = {}) => ({
  lessonGoal: goal, rationale: "Fractions are used at the market and at home.",
  generalCompetences: ["Communication"], specificCompetence: "Name equivalent fractions",
  expectedStandard: "Fractions named correctly", materials: ["Chalk", "Paper strips"], references: ["Syllabus"],
  stages: ["INTRODUCTION", "DEVELOPMENT", "CONCLUSION"].map((name) => (
    {name, duration: "10 min", teacher: "Fold a strip.", pupils: "Copy it.", assessment: "Oral questions."})),
  remedialWork: "Chanda stays behind.", evaluation: "Half the class failed.",
  ...extra,
});
const gen = (ownerUid, plan, topic = "Fractions") => ({
  ownerUid, tool: "lesson_plan", status: "complete", data: plan,
  inputs: {grade: "G5", subject: "mathematics", topic}, meta: {subject: "Mathematics", grade: "G5", topic},
  library: {syllabus: "CBC"},
});
const save = async (id, data) => {
  const path = `aiGenerations/${id}`;
  const was = store.get(path);
  store.set(path, clone(data));
  const snap = (d) => ({exists: Boolean(d), data: () => clone(d)});
  await onWrite({params: {genId: id}, data: {before: snap(was), after: snap(data)}});
};
const templates = () => [...store].filter(([p]) => /^lessonPlanTemplates\/[^/]+$/.test(p)).map(([p, d]) => ({path: p, ...d}));
const user = (uid, patch) => apply(`users/${uid}`, patch);
const withdraw = (uid) => callable({auth: {uid}, data: {action: "withdraw"}});

const cases = [];
const test = (name, fn) => cases.push([name, fn]);
const reset = () => {
  store = new Map([
    ["users/ann", {displayName: "Ann Phiri", role: "teacher"}],
    ["users/ben", {displayName: "Ben Zulu", role: "teacher"}],
    ["schoolProfiles/ann", {schoolName: "Mchini Combined School"}],
  ]);
  failRead = null;
  duringReview = null;
};

const ANN = "Ann Phiri shows the chart. Learners name three equal fractions.";
const BEN = "Learners fold paper strips to find equal fractions.";

test("the switch: nothing recorded is yes, anything but a plain yes is no", () => {
  assert.equal(sharingIsOn({}), true);
  assert.equal(sharingIsOn({shareLessonPlans: null}), true);
  assert.equal(sharingIsOn({shareLessonPlans: true}), true);
  assert.equal(sharingIsOn({shareLessonPlans: false}), false);
  assert.equal(sharingIsOn({shareLessonPlans: "false"}), false);
  assert.equal(sharingIsOn(null), false);
});

test("a saved plan is shared without its private parts, and stays whole itself", async () => {
  const plan = planOf(ANN, {homework: "Do page 4. Bring it to Mchini Combined."});
  await save("a1", gen("ann", plan));
  const [t] = templates();
  assert.equal(templates().length, 1);
  assert.equal(t.content.lessonGoal, "Learners name three equal fractions.");
  assert.equal(t.content.homework, "Do page 4.");
  assert.doesNotMatch(JSON.stringify(t), /phiri|mchini|chanda|failed|"ann"/i);
  assert.deepEqual(store.get("aiGenerations/a1").data, plan);
});

test("nothing is shared when the teacher cannot be asked about", async () => {
  await save("x1", gen("nobody", planOf(BEN)));
  await save("x2", gen(undefined, planOf(BEN)));
  failRead = (p) => p === "schoolProfiles/ann";
  const error = console.error;
  console.error = () => {};
  await save("a1", gen("ann", planOf(ANN)));
  failRead = (p) => p === "users/ann";
  await save("a2", gen("ann", planOf(ANN)));
  console.error = error;
  assert.equal(templates().length, 0);
});

test("with sharing off a save makes no copy", async () => {
  user("ann", {shareLessonPlans: false});
  await save("a1", gen("ann", planOf(ANN)));
  assert.equal(templates().length, 0);
  assert.equal(store.get("users/ann").lessonPlanSharingClearedAt, "now");
});

test("the next save after turning it off takes the copies out, even an edit or while the bank is paused", async () => {
  await save("a1", gen("ann", planOf(ANN)));
  await save("a2", gen("ann", planOf(ANN), "Decimals"));
  store.set(`${templates()[0].path}/ratings/ben`, {rating: 5});
  assert.equal(templates().length, 2);
  user("ann", {shareLessonPlans: false});
  store.set("agentControl/templateBank", {paused: true});
  await save("a1", gen("ann", planOf(`${ANN} Edited.`)));
  assert.equal(templates().length, 0);
  assert.equal([...store.keys()].some((k) => k.startsWith("lessonPlanTemplates/")), false, "ratings go too");
  assert.equal(store.get("aiGenerations/a2").data.lessonGoal, ANN, "own plans are kept");
});

test("turning it off in Settings takes them out at once; it is refused while sharing is on", async () => {
  await save("a1", gen("ann", planOf(ANN)));
  await assert.rejects(withdraw("ann"), (e) => e.code === "failed-precondition");
  assert.equal(templates().length, 1);
  user("ann", {shareLessonPlans: false});
  assert.deepEqual(await withdraw("ann"), {ok: true, action: "withdraw", withdrawn: 1});
  assert.equal(templates().length, 0);
  assert.equal((await withdraw("ann")).withdrawn, 0);
});

test("a template two teachers wrote is written again from the other one", async () => {
  await save("b1", gen("ben", planOf(BEN, {expectedStandard: "", generalCompetences: []})));
  await save("a1", gen("ann", planOf("Learners name three equal fractions quickly.", {keyVocabulary: ["annword"]})));
  let [t] = templates();
  assert.equal(templates().length, 1);
  assert.equal(t.version, 2);
  assert.ok(JSON.stringify(t.content).includes("annword"));
  apply(t.path, {usageCount: 7, ratingAvg: 4});
  user("ann", {shareLessonPlans: false});
  await withdraw("ann");
  [t] = templates();
  assert.equal(t.content.lessonGoal, BEN);
  assert.ok(!JSON.stringify(t).includes("annword"));
  assert.deepEqual(t.sourceGenerationIds, ["b1"]);
  assert.equal(t.contributorCount, 1);
  assert.equal(t.usageCount, 7);
  // And Ben's own choice still works on the rewritten one.
  user("ben", {shareLessonPlans: false});
  await withdraw("ben");
  assert.equal(templates().length, 0);
});

test("a template that only counted the plan keeps its words", async () => {
  await save("b1", gen("ben", planOf(BEN)));
  await save("a1", gen("ann", planOf("Learners name equal fractions with strips.")));
  assert.equal(templates()[0].contributorCount, 2);
  user("ann", {shareLessonPlans: false});
  assert.equal((await withdraw("ann")).withdrawn, 0);
  const [t] = templates();
  assert.equal(t.content.lessonGoal, BEN);
  assert.equal(t.version, 1);
  assert.deepEqual(t.sourceGenerationIds, ["b1"]);
});

test("the copy of a plan deleted since is found too", async () => {
  await save("a1", gen("ann", planOf(ANN)));
  store.delete("aiGenerations/a1");
  user("ann", {shareLessonPlans: false});
  await withdraw("ann");
  assert.equal(templates().length, 0);
});

test("another teacher who does not share is not used to fill the gap", async () => {
  await save("b1", gen("ben", planOf(BEN)));
  await save("a1", gen("ann", planOf(ANN)));
  user("ben", {shareLessonPlans: false});
  user("ann", {shareLessonPlans: false});
  await withdraw("ben");
  assert.equal(templates().length, 0);
});

test("turning it off during the review stops the copy", async () => {
  duringReview = async () => user("ann", {shareLessonPlans: false});
  await save("a1", gen("ann", planOf(ANN)));
  assert.equal(templates().length, 0);
});

test("words taken out during a merge do not come back with it", async () => {
  await save("b1", gen("ben", planOf(BEN, {expectedStandard: ""})));
  let once = true;
  duringReview = async () => {
    if (!once) return;
    once = false;
    user("ben", {shareLessonPlans: false});
    await withdraw("ben");
  };
  await save("a1", gen("ann", planOf("Learners draw equal fractions.")));
  const all = templates();
  assert.equal(all.length, 1);
  assert.equal(all[0].content.lessonGoal, "Learners draw equal fractions.");
  assert.deepEqual(all[0].sourceGenerationIds, ["a1"]);
});

test("turning it on again shares the next new plan", async () => {
  user("ann", {shareLessonPlans: false});
  await save("a1", gen("ann", planOf(ANN)));
  user("ann", {shareLessonPlans: true});
  await save("a2", gen("ann", planOf(ANN)));
  assert.equal(templates().length, 1);
  assert.equal("lessonPlanSharingClearedAt" in store.get("users/ann"), false);
  user("ann", {shareLessonPlans: false});
  await save("a2", gen("ann", planOf(`${ANN} More.`)));
  assert.equal(templates().length, 0);
});

(async () => {
  for (const [name, fn] of cases) {
    reset();
    await fn();
    console.log(`  ✓ ${name}`);
  }
  console.log(`\ntemplateSharing: ${cases.length} tests passed.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
