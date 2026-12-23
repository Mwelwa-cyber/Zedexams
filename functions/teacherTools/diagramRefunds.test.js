/**
 * The three callables that spend a `diagram` slot (rebuild a table, redraw a
 * figure, generate a diagram) must give it back when nothing was delivered.
 *
 * Run: node functions/teacherTools/diagramRefunds.test.js
 */
const assert = require("node:assert");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const USAGE = {plan: "free", used: 1, period: "202612"};
let spent = 0;
let refunds = [];
let refundFails = false;
let imageFetch = async () => null;

const meter = {
  assertAndIncrement: async () => {
    spent += 1;
    return USAGE;
  },
  refundGeneration: async (...args) => {
    refunds.push(args);
    if (refundFails) throw new Error("refund broke");
  },
};
const query = {where: () => query, limit: () => query, get: async () => ({docs: []})};
const modular = modularAdminModules({firestore: () => ({collection: () => query})});
const stubs = {
  "firebase-functions/v2/https": {HttpsError, onCall: (_opts, handler) => handler},
  "authGuard": {assertVerifiedAuth: async () => "u1"},
  "rateLimit": {assertCallableRateLimit: async () => {}},
  "generatorRateLimit": {assertGeneratorRateLimit: async () => {}},
  "aiService": {getUserRole: async () => "teacher", isStaffRole: () => true},
  "usageMeter": meter,
  "safeImageFetch": {fetchTrustedImage: (...a) => imageFetch(...a)},
  "openaiClient": {callOpenAIImage: async () => {
    throw new HttpsError("unavailable", "image model down");
  }},
  "anthropicClient": {callClaude: async () => ({
    parsed: {headers: ["Item", "Price"], rows: [["Pen", "K5"]]},
  })},
};
const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  if (modular[request]) return modular[request];
  if (stubs[request]) return stubs[request];
  const local = request.startsWith(".") && stubs[request.replace(/^(\.\.?\/)+/, "")];
  return local || realLoad.call(this, request, ...rest);
};
// The two importer callables load their dependencies when they are created, and
// the model clients when they run, so the hook stays for the whole file.
const secret = {value: () => "key"};
const rebuild = require("./testPaperImport/rebuildTable").createRebuildTableFromImage(secret);
const redraw = require("./testPaperImport/redrawTestPaperDiagram").createRedrawTestPaperDiagram(secret);
const generate = require("./generateDiagram").createGenerateDiagram(secret);

let passed = 0;
async function test(name, fn) {
  spent = 0;
  refunds = [];
  refundFails = false;
  imageFetch = async () => null;
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
const FAILS = [
  ["rebuildTableFromImage", rebuild, {imageUrl: "x"}, /Could not read the table image/],
  ["redrawTestPaperDiagram", redraw,
    {handling: "redraw", detected: {kind: "plant", caption: "Plant", labels: ["stem"]}, forceNew: true}, /image model down/],
  ["generateDiagram", generate, {prompt: "A plant with its parts", provider: "openai"}, /image model down/],
];

(async () => {
  for (const [name, handler, data, message] of FAILS) {
    await test(`${name}: a failure gives the slot back`, async () => {
      await assert.rejects(handler({data, auth: {uid: "u1"}}), message);
      assert.strictEqual(spent, 1);
      assert.deepStrictEqual(refunds, [["u1", USAGE, "diagram"]]);
    });
    await test(`${name}: a broken refund does not hide the real error`, async () => {
      refundFails = true;
      await assert.rejects(handler({data, auth: {uid: "u1"}}), message);
    });
  }

  await test("rebuildTableFromImage: a table that was read is charged once", async () => {
    imageFetch = async () => ({buffer: Buffer.from("x"), contentType: "image/png"});
    const res = await rebuild({data: {imageUrl: "x"}, auth: {uid: "u1"}});
    assert.strictEqual(res.action, "rebuilt_table");
    assert.strictEqual(spent, 1);
    assert.strictEqual(refunds.length, 0);
  });

  await test("redrawTestPaperDiagram: keeping the original takes no slot", async () => {
    await redraw({data: {handling: "keep_original", detected: {}, originalUrl: "x"}, auth: {uid: "u1"}});
    assert.strictEqual(spent, 0);
    assert.strictEqual(refunds.length, 0);
  });

  console.log(`\ndiagramRefunds: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
