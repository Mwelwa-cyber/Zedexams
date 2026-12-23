/**
 * runPastPaperImport, end to end against a fake model and a fake Firestore:
 * a reply cut off by the token limit is continued, and a part of the paper that
 * could not be read stops the import instead of saving a short paper.
 *
 * Run: node functions/teacherTools/pastPaperImportCoverage.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

class FakeHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let docs = new Map();
const ref = (path) => ({
  path,
  id: path.split("/").pop(),
  get: async () => ({exists: docs.has(path), id: path.split("/").pop(), data: () => docs.get(path)}),
  set: async (data, opts) => docs.set(path, opts && opts.merge ? {...docs.get(path), ...data} : data),
  collection: (name) => col(`${path}/${name}`),
});
const col = (path) => ({
  doc: (id) => ref(`${path}/${id || "auto"}`),
  add: async () => ({id: "log"}),
  get: async () => {
    const found = [...docs.keys()].filter((k) => k.startsWith(`${path}/`));
    return {empty: !found.length, docs: found.map((k) => ({id: k.split("/").pop(), ref: ref(k), data: () => docs.get(k)}))};
  },
});
const firestore = () => ({
  doc: ref,
  collection: col,
  batch: () => {
    const ops = [];
    return {
      set: (r, data, opts) => ops.push(() => r.set(data, opts)),
      delete: (r) => ops.push(() => docs.delete(r.path)),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
});
firestore.FieldValue = {serverTimestamp: () => "now"};
const file = {
  exists: async () => [true],
  getMetadata: async () => [{size: 10}],
  download: async () => [Buffer.from("page")],
};
const adminStub = {firestore, storage: () => ({bucket: () => ({file: () => file})})};

let model = async () => {
  throw new Error("model not set");
};
const asked = [];
const origLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request.startsWith("firebase-admin/")) return modularAdminModules(adminStub)[request];
  if (request === "firebase-functions/v2/https") {
    return {HttpsError: FakeHttpsError, onCall: () => () => {}};
  }
  if (request === "./anthropicClient") {
    return {callClaude: async (_key, opts) => {
      asked.push(opts);
      return model(opts, asked.length);
    }};
  }
  if (request === "../aiService") {
    return {getAnthropicApiKey: () => "k", getUserRole: async () => "admin", isAdminRole: () => true};
  }
  return origLoad.call(this, request, ...rest);
};
const {runPastPaperImport} = require("./pastPaperImport");

const question = (n) => ({
  type: "mcq", prompt: `Which town is number ${n} on the map list of towns?`,
  options: [`Town ${n}a`, `Town ${n}b`, `Town ${n}c`, `Town ${n}d`],
  correctAnswer: 0, sourceNumber: n, confidence: 0.9,
});
const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => question(a + i));
const reply = (questions, stopReason = "tool_use") =>
  ({parsed: {questions}, usage: {inputTokens: 1, outputTokens: 1}, stopReason});
const text = (opts) => opts.messages[0].content.map((c) => c.text || "").join("\n");

let passed = 0;
async function test(name, fn) {
  docs = new Map();
  asked.length = 0;
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}
const quiet = console.warn;
console.warn = () => {};
const run = () => runPastPaperImport({uid: "admin", paperId: "p1", quizId: "q1", apiKey: "k", isAdmin: true});
const seed = (assets) => {
  docs.set("pastPapers/p1", {title: "Social Studies 2024", grade: "7", subject: "social_studies", assets});
  docs.set("quizzes/q1", {createdBy: "admin"});
};
const page = (n) => ({
  kind: "image", contentType: "image/png", path: `papers/a/p1/${n}.png`,
  storagePath: `papers/a/p1/${n}.png`, order: n,
});
const saved = () => [...docs.keys()].filter((k) => k.startsWith("quizzes/q1/questions/"));

(async () => {
  console.log("pastPaperImportCoverage");

  await test("a cut-off reply is continued and its half-read last question read again", async () => {
    seed([page(1)]);
    model = async (_opts, n) => {
      if (n === 1) {
        return reply([...range(1, 5), {...question(6), prompt: "Which town is", options: []}], "max_tokens");
      }
      return n === 2 ? reply(range(6, 9)) : reply([]);
    };
    const out = await run();
    assert.equal(asked[0].allowTruncated, true);
    assert.deepEqual(out.report.blockers, []);
    assert.equal(saved().length, 9);
    const sixth = docs.get("quizzes/q1/questions/q006");
    assert.equal(sixth.options.length, 4);
    assert.equal(sixth.aiConfidence, 0.9);
    assert.equal(out.report.truncationHit, false);
  });

  await test("a reply cut off with nothing in it is asked for again a few at a time", async () => {
    seed([page(1)]);
    model = async (opts, n) => {
      if (n === 1) return {...reply([], "max_tokens"), parsed: {}};
      assert.match(text(opts), /AT MOST the next 15 questions/);
      if (n === 2) return reply(range(1, 15));
      return n === 3 ? reply(range(16, 20)) : reply([]);
    };
    const out = await run();
    assert.deepEqual(out.report.blockers, []);
    assert.equal(saved().length, 20);
    assert.equal(out.report.truncationHit, false);
  });

  await test("pages whose every reply is cut off stop the import", async () => {
    seed([1, 2, 3, 4, 5, 6, 7, 8].map(page));
    docs.set("quizzes/q1/questions/q020", {text: "from the last good import"});
    let first = true;
    model = async (opts) => {
      if (/--- Uploaded page [5-8] ---/.test(text(opts))) return reply([], "max_tokens");
      // A Part heading alone says nothing about the pages that were not read.
      const out = first ? reply(range(1, 10)) : reply([]);
      if (first) out.parsed.parts = [{label: "Part A", firstNumber: 1, lastNumber: 10, instruction: ""}];
      first = false;
      return out;
    };
    const out = await run();
    assert.equal(out.report.gated, true);
    assert.deepEqual(saved(), ["quizzes/q1/questions/q020"]);
  });

  await test("pages that could not be read stop the import and leave the quiz alone", async () => {
    seed([1, 2, 3, 4, 5, 6, 7, 8].map(page));
    docs.set("quizzes/q1/questions/q020", {text: "from the last good import"});
    let first = true;
    model = async (opts) => {
      if (/--- Uploaded page [5-8] ---/.test(text(opts))) throw new Error("busy");
      const out = first ? reply(range(1, 10)) : reply([]);
      first = false;
      return out;
    };
    const out = await run();
    assert.equal(out.report.gated, true);
    assert.match(out.report.blockers.join(" "), /Could not read uploaded pages 5–8/);
    assert.deepEqual(saved(), ["quizzes/q1/questions/q020"]);
  });

  console.warn = quiet;
  console.log(`\npastPaperImportCoverage: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
