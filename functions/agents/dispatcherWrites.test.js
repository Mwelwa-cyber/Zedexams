/**
 * How the dispatcher writes a job: stage results land INSIDE `output`, and a
 * job is taken once however many times its creation event is delivered.
 *
 *   node functions/agents/dispatcherWrites.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

// CI runs this without functions/node_modules, and the dispatcher only needs
// firebase-functions to declare its triggers, which this test never fires.
const originalLoad = Module._load;
Module._load = function load(request, ...rest) {
  if (request === "firebase-functions/v2/firestore") {
    return {onDocumentCreated: () => () => {}, onDocumentUpdated: () => () => {}};
  }
  if (request === "firebase-functions/params") {
    return {defineSecret: (name) => ({name, value: () => ""})};
  }
  if (request === "firebase-functions/v2/https") {
    return {HttpsError: class HttpsError extends Error {}, onCall: () => () => {}, onRequest: () => () => {}};
  }
  return originalLoad.call(this, request, ...rest);
};

const {setJobFields, claimQueuedJob} = require("./dispatcher");

/** A document that treats dots the way Firestore does: a path in update(), a name in set(). */
function fakeJob(initial) {
  const state = {data: initial};
  const update = (fields) => {
    for (const [key, value] of Object.entries(fields)) {
      const parts = key.split(".");
      let node = state.data;
      for (const p of parts.slice(0, -1)) node = node[p] = {...(node[p] || {})};
      node[parts.at(-1)] = value;
    }
  };
  const ref = {
    state,
    async get() {
      return {exists: !!state.data, data: () => state.data};
    },
    async update(fields) {
      update(fields);
    },
    async set(fields) {
      Object.assign(state.data, fields);
    },
  };
  const db = {runTransaction: (fn) => fn({get: (r) => r.get(), update: (_r, f) => update(f)})};
  return {ref, db, state};
}

(async () => {
  const job = fakeJob({status: "queued", input: {tool: "worksheet"}});

  assert.strictEqual(await claimQueuedJob(job.db, job.ref), true);
  assert.strictEqual(job.state.data.status, "running");
  assert.strictEqual(await claimQueuedJob(job.db, job.ref), false, "a second delivery must not run the chain");

  await setJobFields(job.ref, {"output.aria": {draft: {a: 1}}});
  await setJobFields(job.ref, {"output.cala": {aligned: true}});
  assert.deepStrictEqual(job.state.data.output, {aria: {draft: {a: 1}}, cala: {aligned: true}},
      "each stage's result must be readable at output.<agent>, beside the others");
  assert.ok(!("output.cala" in job.state.data), "no field literally named output.cala");

  const done = fakeJob({status: "awaiting_approval"});
  assert.strictEqual(await claimQueuedJob(done.db, done.ref), false, "a late redelivery must not reopen a finished job");

  console.log("dispatcher writes — all passed");
})().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
