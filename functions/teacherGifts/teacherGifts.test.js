"use strict";

/**
 * Gifted papers: giving one (the admin button and server code) and spending one
 * (the usage meter), run for real against a stand-in database.
 *
 * Run: node functions/teacherGifts/teacherGifts.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");

let store; // path -> data
let admin; // who the call is from, or null
let audits;

const isMap = (v) => v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
/** Firestore's merge: maps are merged, everything else is replaced. */
function merged(old, data) {
  const out = {...(old || {})};
  for (const [key, v] of Object.entries(data)) {
    if (v && v.inc !== undefined) out[key] = Number(out[key] || 0) + v.inc;
    else out[key] = isMap(v) ? merged(isMap(out[key]) ? out[key] : {}, v) : v;
  }
  return out;
}
const update = (path, data) => {
  assert.ok(path in store, `update of a missing document: ${path}`);
  for (const [key, v] of Object.entries(data)) {
    assert.ok(!key.includes("."), "no dotted paths in this test");
    store[path] = {...store[path], [key]: v && v.inc !== undefined ? Number(store[path][key] || 0) + v.inc : v};
  }
};
const docAt = (path) => ({
  path,
  get: async () => ({exists: path in store, data: () => structuredClone(store[path])}),
});
const db = {
  doc: docAt,
  runTransaction: async (fn) => {
    const writes = [];
    const out = await fn({
      get: (ref) => {
        assert.equal(writes.length, 0, "a transaction reads before it writes");
        return ref.get();
      },
      set: (ref, data, opts) => writes.push(() => {
        store[ref.path] = opts && opts.merge ? merged(store[ref.path], data) : data;
      }),
      update: (ref, data) => writes.push(() => update(ref.path, data)),
    });
    writes.forEach((w) => w());
    return out;
  },
};
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const stubs = {
  "firebase-functions/v2/https": {HttpsError, onCall: (_opts, run) => run},
  "firebase-admin/firestore": {
    getFirestore: () => db,
    FieldValue: {serverTimestamp: () => "now", increment: (inc) => ({inc})},
    Timestamp: {fromDate: (d) => ({toDate: () => d})},
  },
  "../security/requireAdminMfa": {requireAdminMfa: async () => {
    if (!admin) throw new HttpsError("permission-denied", "Administrator access required.");
    return {uid: admin, email: "boss@example.com"};
  }},
  "../auditLog": {writeAuditLog: async (entry) => audits.push(entry)},
};
const load = Module._load;
Module._load = function(request, ...rest) {
  return stubs[request] || load.call(this, request, ...rest);
};

const core = require("./giftsCore");
const {adminGiveTeacherGiftHandler, giveTeacherGift} = require("./teacherGifts");
const meter = require("../teacherTools/usageMeter");

const month = () => new Date().toISOString().slice(0, 7).replace("-", "");
const give = (data) => adminGiveTeacherGiftHandler({data: {uid: "t1", tool: "scheme_of_work", count: 3, giftId: "gift-0001", ...data}});
const truth = () => store["usageMeters/t1"]?.gifts;
const copy = () => store["users/t1"].teacherGifts;
const refused = async (promise, code) => {
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, code, err.message);
    return true;
  });
};
/** A teacher who has made `made` schemes this month. */
function teacher(fields = {}, made = 0) {
  store = {
    "users/t1": {role: "teacher", teacherPlan: "pro", ...fields},
    [`usageMeters/t1/periods/${month()}`]: {counters: {scheme_of_work: made}},
  };
  admin = "boss";
  audits = [];
}

const tests = {
  "an admin gives three schemes: both copies hold them and the log says so": async () => {
    teacher({displayName: "Chola"}, 3);
    const res = await give();
    assert.equal(res.given, true);
    assert.equal(res.left, 3);
    assert.deepEqual(truth().left, {scheme_of_work: 3});
    assert.deepEqual(copy().left, {scheme_of_work: 3});
    assert.equal(copy().news.length, 1);
    assert.deepEqual({tool: copy().news[0].tool, count: copy().news[0].count, from: copy().news[0].from}, {tool: "scheme_of_work", count: 3, from: "admin"});
    assert.equal(copy().ids, undefined, "the ids stay on the server");
    assert.equal(audits.length, 1);
    assert.equal(audits[0].action, "gift.give");
    assert.equal(audits[0].targetId, "t1");
    assert.deepEqual(audits[0].metadata, {tool: "scheme_of_work", count: 3, giftId: "gift-0001"});
    // What the teacher had already made is not touched.
    assert.equal(store[`usageMeters/t1/periods/${month()}`].counters.scheme_of_work, 3);
  },
  "the same gift sent twice gives once, and is logged once": async () => {
    teacher();
    await give();
    const again = await give();
    assert.equal(again.given, false);
    assert.equal(again.left, 3);
    assert.equal(audits.length, 1);
    await give({giftId: "gift-0002", count: 2});
    assert.equal(truth().left.scheme_of_work, 5);
    assert.equal(audits[1].before.left, 3);
  },
  "only an admin, never to oneself, only to an active teacher": async () => {
    teacher();
    admin = null;
    await refused(give(), "permission-denied");
    admin = "t1";
    await refused(give(), "permission-denied");
    admin = "boss";
    store["users/t1"].role = "learner";
    await refused(give(), "failed-precondition");
    store["users/t1"] = {role: "teacher", status: "suspended"};
    await refused(give(), "failed-precondition");
    await refused(give({uid: "nobody"}), "not-found");
    await refused(give({uid: "t1/x"}), "invalid-argument");
    assert.equal(truth(), undefined);
    assert.equal(audits.length, 0);
  },
  "only studios teachers still have, and 1 to 20 at a time": async () => {
    teacher();
    for (const bad of [{tool: "flashcards"}, {tool: "homework"}, {tool: "__proto__"}, {count: 0}, {count: 21}, {count: 1.5}, {count: "3"}, {giftId: "x"}, {giftId: undefined}]) {
      await refused(give(bad), "invalid-argument");
    }
    for (const tool of core.GIFT_TOOLS) {
      assert.ok(tool in meter.PLAN_LIMITS.free, `${tool} is a tool the meter counts`);
      assert.equal(core.giftProblem({tool, count: 20, giftId: "gift-0001"}), "");
    }
  },
  "other server code can give one without an admin": async () => {
    teacher();
    const res = await giveTeacherGift({uid: "t1", tool: "lesson_plan", count: 1, giftId: "invite-abc12345", from: "invite"}, 5);
    assert.equal(res.given, true);
    assert.deepEqual(copy().news, [{id: "invite-abc12345", tool: "lesson_plan", count: 1, atMs: 5, from: "invite"}]);
  },

  "the plan's own papers go first": async () => {
    teacher({}, 5);
    await give();
    const made = await meter.assertAndIncrement("t1", "scheme_of_work");
    assert.equal(made.used, 6);
    assert.ok(!made.usedGift);
    assert.equal(truth().left.scheme_of_work, 3);
  },
  "then the gift, before a bought credit, and the month's count stays": async () => {
    teacher({generationCredits: 1}, 6);
    await give({count: 1});
    const gift = await meter.assertAndIncrement("t1", "scheme_of_work");
    assert.equal(gift.usedGift, true);
    assert.equal(gift.giftsRemaining, 0);
    assert.equal(truth().left.scheme_of_work, 0);
    assert.equal(copy().left.scheme_of_work, 0);
    assert.equal(store["users/t1"].generationCredits, 1);
    assert.equal(store[`usageMeters/t1/periods/${month()}`].counters.scheme_of_work, 6);
    assert.equal((await meter.assertAndIncrement("t1", "scheme_of_work")).usedCredit, true);
    await refused(meter.assertAndIncrement("t1", "scheme_of_work"), "failed-precondition");
  },
  "a gift of schemes makes no lesson plan": async () => {
    teacher({teacherPlan: "free"});
    await give();
    await refused(meter.assertAndIncrement("t1", "lesson_plan"), "failed-precondition");
    assert.equal(truth().left.scheme_of_work, 3);
  },
  "it covers the day's limit too": async () => {
    teacher();
    await give();
    const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
    store[`usageMeters/t1/periods/${month()}`].daily = {date: today, count: 10};
    assert.equal((await meter.assertAndIncrement("t1", "scheme_of_work")).usedGift, true);
  },
  "a paper that failed gives the gift back": async () => {
    teacher({}, 6);
    await give({count: 1});
    const gift = await meter.assertAndIncrement("t1", "scheme_of_work");
    await meter.refundGeneration("t1", gift, "scheme_of_work");
    assert.equal(truth().left.scheme_of_work, 1);
    assert.equal(copy().left.scheme_of_work, 1);
    assert.equal(store[`usageMeters/t1/periods/${month()}`].counters.scheme_of_work, 6);
  },
  "a teacher who writes the copy themselves gets nothing": async () => {
    teacher({teacherPlan: "free", teacherGifts: {left: {lesson_plan: 999, assessment: 999}, madeAt: {lesson_plan: Date.now()}}});
    await refused(meter.assertAndIncrement("t1", "lesson_plan"), "failed-precondition");
    await refused(meter.assertPaidTeacherPlan("t1", undefined, {allowCredit: true, tool: "assessment"}), "permission-denied");
    await refused(meter.assertCanDownloadTeacherFiles("t1", "lesson_plan"), "permission-denied");
  },
  "on Free, a gifted paper opens the paper maker and its own downloads for a week": async () => {
    teacher({teacherPlan: "free"});
    await refused(meter.assertPaidTeacherPlan("t1", undefined, {allowCredit: true, tool: "assessment"}), "permission-denied");
    await give({tool: "assessment", count: 1});
    await meter.assertPaidTeacherPlan("t1", undefined, {allowCredit: true, tool: "assessment"});
    await refused(meter.assertPaidTeacherPlan("t1"), "permission-denied");
    await refused(meter.assertCanDownloadTeacherFiles("t1", "assessment"), "permission-denied");
    assert.equal((await meter.assertAndIncrement("t1", "assessment")).usedGift, true);
    await meter.assertCanDownloadTeacherFiles("t1", "assessment");
    await refused(meter.assertCanDownloadTeacherFiles("t1", "lesson_plan"), "permission-denied");
    await refused(meter.assertCanDownloadTeacherFiles("t1"), "permission-denied");
    const week = core.GIFT_DOWNLOAD_DAYS * 24 * 60 * 60 * 1000;
    store["usageMeters/t1"].gifts.madeAt.assessment = Date.now() - week - 1000;
    await refused(meter.assertCanDownloadTeacherFiles("t1", "assessment"), "permission-denied");
  },
  "an admin's own papers never use a gift": async () => {
    teacher({role: "admin"}, 500);
    store["usageMeters/t1"] = {gifts: {left: {scheme_of_work: 2}}};
    await meter.assertAndIncrement("t1", "scheme_of_work").catch(() => {});
    assert.equal(truth().left.scheme_of_work, 2);
  },
  "only the last ten are kept as news": () => {
    let gifts = core.readGifts(null);
    for (let i = 0; i < 14; i += 1) gifts = core.addGift(gifts, {giftId: `gift-${1000 + i}`, tool: "lesson_plan", count: 1, atMs: i, from: "admin"});
    assert.equal(gifts.news.length, 10);
    assert.equal(gifts.left.lesson_plan, 14);
    assert.equal(core.addGift(gifts, {giftId: "gift-1000", tool: "lesson_plan", count: 1, atMs: 20, from: "admin"}), null);
  },
};

(async () => {
  for (const [name, run] of Object.entries(tests)) {
    await run();
    console.log(`  ok  ${name}`);
  }
  console.log(`\nteacherGifts: ${Object.keys(tests).length} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
