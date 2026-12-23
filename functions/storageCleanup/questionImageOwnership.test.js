const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {ownedPathsToDelete} = require("./questionImageOwnership");
const {deletablePaths} = require("../questionBankImages/bankImageOwnershipCore");
const {collectQuestionImagePaths, ownedLessonPaths} = require("./helpers");

const B = "examsprepzambia.firebasestorage.app";
const url = (p) => `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(p)}?alt=media&token=t`;
const T = Date.parse("2026-12-23T10:00:00.500Z");

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err && err.message}`);
  }
}

/** `ownerAt(ms)` is the parent's createdBy at that time, or null when it does not exist. */
function fakeDb({ownerAt = () => "t1", library = []} = {}) {
  return {
    async runTransaction(fn, opts) {
      assert.strictEqual(opts.readOnly, true);
      const owner = ownerAt(opts.readTime);
      return fn({get: async () => ({exists: owner !== null, data: () => ({createdBy: owner})})});
    },
    collection: (c) => ({where: (field, op, value) => ({limit: () => ({
      get: async () => ({empty: !library.some((r) => r[0] === c && r[1] === field && r[2] === value)}),
    })})}),
  };
}

/** The trigger's own two steps, over a question showing `shown`. */
function run(shown, db) {
  const question = {imageUrl: url(shown[0]), optionMedia: shown.slice(1).map((p) => ({imageUrl: url(p)}))};
  return ownedPathsToDelete({
    db, bucketName: B, question, parentRef: {}, eventTime: new Date(T).toISOString(),
    timestampFromMillis: (ms) => ms,
    paths: deletablePaths(collectQuestionImagePaths(question, B)),
  });
}

(async () => {
  await test("the paper owner's own pictures are still cleaned up", async () => {
    assert.deepStrictEqual(await run([
      "assessment-images/t1/a.png", "quiz-images/t1/b.png",
      "papers/t1/p9/tick-pages/p1-x.jpg", "papers/t1/p9/figures/q1-x.jpg",
    ], fakeDb()), [
      "assessment-images/t1/a.png", "quiz-images/t1/b.png",
      "papers/t1/p9/tick-pages/p1-x.jpg", "papers/t1/p9/figures/q1-x.jpg",
    ]);
  });

  await test("a shared or saved picture is never deleted with the question", async () => {
    assert.deepStrictEqual(await run([
      "picture-bank/uploads/a.png", "picture-bank/staged/d/b.png",
      "visual-studio/t1/c.png", "question-bank-images/x/1-d.png",
    ], fakeDb()), []);
  });

  await test("another account's file, or a paper's own PDF and cover, is never deleted", async () => {
    assert.deepStrictEqual(await run([
      "assessment-images/t2/a.png", "quiz-images/admin/b.png", "papers/t1/p9/paper.pdf",
      "papers/t1/p9/cover/c.jpg", "invoices/t1/i.pdf", "papers/loose.pdf",
    ], fakeDb()), []);
  });

  await test("a picture the Picture Bank, Diagram Library or My Visuals shows is kept", async () => {
    const p = "assessment-images/admin/diagrams/1.png";
    const own = {ownerAt: () => "admin"};
    assert.deepStrictEqual(await run([p], fakeDb(own)), [p]);
    assert.deepStrictEqual(await run([p], fakeDb({...own, library: [["pictureBank", "url", url(p)]]})), []);
    assert.deepStrictEqual(await run([p], fakeDb({...own, library: [["diagramAssets", "art.url", url(p)]]})), []);
    assert.deepStrictEqual(await run([p], fakeDb({...own, library: [["visualAssets", "imageUrl", url(p)]]})), []);
  });

  await test("deleting the whole paper still cleans up: its owner is read from before the event", async () => {
    const ownerAt = (ms) => (ms < T ? "t1" : null);
    assert.deepStrictEqual(await run(["assessment-images/t1/a.png"], fakeDb({ownerAt})), ["assessment-images/t1/a.png"]);
  });

  await test("an owner swapped in the same batch does not decide whose files go", async () => {
    const ownerAt = (ms) => (ms < T ? "t1" : "victim");
    assert.deepStrictEqual(await run(["quiz-images/victim/a.png"], fakeDb({ownerAt})), []);
  });

  await test("an unknown owner deletes nothing", async () => {
    assert.deepStrictEqual(await run(["assessment-images/t1/a.png"], fakeDb({ownerAt: () => null})), []);
  });

  await test("a lesson deletes only files in its author's own lesson folders", () => {
    assert.deepStrictEqual(ownedLessonPaths([
      "lesson-files/t1/b/a.pdf", "lesson-presentations/t1/b/s.png", "lesson-images/t1/b/i.png",
      "slide-notes-images/t1/d/x.png", "lesson-files/t2/b/a.pdf", "papers/t1/p/paper.pdf",
      "picture-bank/uploads/a.png",
    ], "t1"), [
      "lesson-files/t1/b/a.pdf", "lesson-presentations/t1/b/s.png", "lesson-images/t1/b/i.png",
      "slide-notes-images/t1/d/x.png",
    ]);
    assert.deepStrictEqual(ownedLessonPaths(["lesson-files/undefined/b/a.pdf"], undefined), []);
  });

  await test("every trigger goes through the ownership check", () => {
    const q = fs.readFileSync(path.join(__dirname, "onQuestionChange.js"), "utf8");
    assert.strictEqual((q.match(/await ownedPathsToDelete\(/g) || []).length, 2);
    const l = fs.readFileSync(path.join(__dirname, "onLessonChange.js"), "utf8");
    assert.strictEqual((l.match(/safeDelete\(bucket/g) || []).length, 2);
    assert.strictEqual((l.match(/of ownedLessonPaths\(/g) || []).length, 2);
  });

  if (failed) {
    console.log(`\n${failed} test(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll question image ownership tests passed.");
})();
