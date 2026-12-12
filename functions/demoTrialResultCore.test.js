/**
 * Regression: bulkGrantDemoTrials returned generated passwords for accounts
 * whose password it never set (reused + error rows). Plain node assertions.
 */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {buildDemoTrialResultRow} = require("./demoTrialResultCore");

let passed = 0;
function test(name, fn) {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
}
const row = {name: "Chanda Mwale", email: "chanda.mwale@zedexams.com", password: "Xy7kPq2mNb4r"};

test("a newly created account returns the password it was created with", () => {
  const r = buildDemoTrialResultRow(row, {status: "created", uid: "u1"});
  assert.strictEqual(r.password, row.password);
  assert.strictEqual(r.uid, "u1");
});

test("a reused account returns NO password (createUser never set it)", () => {
  const r = buildDemoTrialResultRow(row, {status: "reused", uid: "u2"});
  assert.strictEqual(r.password, "");
  assert.match(r.note, /unchanged/);
});

test("an error row returns no password and no uid", () => {
  const r = buildDemoTrialResultRow(row, {status: "error", uid: "u3", error: "boom"});
  assert.deepStrictEqual([r.password, r.uid, r.error], ["", "", "boom"]);
});

test("bulkGrantDemoTrials builds every result row through the helper", () => {
  const src = fs.readFileSync(path.join(__dirname, "paymentHandlers.js"), "utf8");
  const start = src.indexOf("bulkGrantDemoTrials: async");
  assert.ok(start > 0);
  const body = src.slice(start);
  assert.ok(!/results\.push\(\{/.test(body), "a result row is built inline, bypassing the helper");
  assert.strictEqual((body.match(/results\.push\(buildDemoTrialResultRow\(/g) || []).length, 3);
});

console.log(`\n${passed} passed`);
