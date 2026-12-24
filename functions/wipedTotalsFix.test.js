"use strict";

// Runs adminFixWipedTotals against a stand-in database. Plain node script.
const assert = require("node:assert/strict");
const Module = require("node:module");

let docs;
let admin;
let audits;
const refFor = (id) => ({
  id,
  collection: () => ({select: () => ({childrenOf: id})}),
});
const db = {
  collection: () => ({doc: refFor}),
  runTransaction: async (fn) => {
    const writes = [];
    const out = await fn({
      get: async (r) => {
        if (r.childrenOf) return {docs: docs[r.childrenOf].children.map((c) => ({data: () => c}))};
        if (docs[r.id]?.broken) throw new Error("unavailable");
        return {exists: !!docs[r.id], data: () => docs[r.id].data};
      },
      update: (r, patch) => writes.push([r.id, patch]),
    });
    writes.forEach(([id, patch]) => Object.assign(docs[id].data, patch));
    return out;
  },
};
class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const stubs = {
  "firebase-functions/v2/https": {HttpsError},
  "firebase-admin/firestore": {getFirestore: () => db},
  "./security/requireAdminMfa": {requireAdminMfa: async () => {
    if (!admin) throw new HttpsError("permission-denied", "no");
  }},
  "./security/securityAudit": {
    writeSecurityAudit: async (e) => audits.push(e),
    SECURITY_EVENTS: {ADMIN_WIPED_TOTALS_FIXED: "x"},
    requestMetaFrom: () => ({}),
  },
};
const load = Module._load;
Module._load = (id, ...rest) => stubs[id] || load(id, ...rest);
const {adminFixWipedTotalsHandler: run} = require("./wipedTotalsFix");

const live = (over) => ({
  title: "T", isPublished: true, status: "published", passages: [], parts: [], questionCount: 0, totalMarks: 0, ...over,
});
const call = (data) => run({auth: {uid: "a"}, data});

(async () => {
  admin = true;
  audits = [];
  docs = {
    ok: {data: live(), children: [{marks: 2}, {marks: 1}]},
    lost: {data: live(), children: [{passageId: "p"}]},
    draft: {data: live({isPublished: false}), children: [{}]},
    bad: {broken: true},
  };
  const before = structuredClone(docs.lost.data);
  const res = await call({kind: "quizzes", ids: ["ok", "ok", "lost", "draft", "bad", "gone"]});
  assert.deepEqual(res.fixed, ["ok"]);
  assert.deepEqual([...res.left].sort(), ["draft", "gone", "lost"]);
  assert.deepEqual(res.failed, ["bad"]);
  assert.deepEqual(docs.ok.data, live({questionCount: 2, totalMarks: 3}), "only the totals change");
  assert.deepEqual(docs.lost.data, before);
  assert.equal(audits.length, 1);

  // A second press finds nothing to do and records nothing.
  assert.deepEqual((await call({kind: "quizzes", ids: ["ok"]})).left, ["ok"]);
  assert.equal(audits.length, 1);

  for (const data of [
    {kind: "users", ids: ["ok"]}, {kind: "quizzes"}, {kind: "quizzes", ids: []},
    {kind: "quizzes", ids: ["a/b/c"]}, {kind: "quizzes", ids: Array(51).fill("a")},
  ]) await assert.rejects(call(data), {code: "invalid-argument"});

  admin = false;
  docs.ok.data = live();
  await assert.rejects(call({kind: "quizzes", ids: ["ok"]}), {code: "permission-denied"});
  assert.equal(docs.ok.data.questionCount, 0);
  console.log("wiped totals fix: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
