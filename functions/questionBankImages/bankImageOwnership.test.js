const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./bankImageOwnershipCore");
const {takeBankImageOwnership, createQuestionBankImagesOnWrite} = require("./bankImageOwnership");
const {shouldReviewQuestion} = require("../agents/questionReviewCore");

const B = "examsprepzambia.firebasestorage.app";
const url = (p, t = "tok") => `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(p)}?alt=media&token=${t}`;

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

function row(q, extra = {}) {
  return {ownerId: "t1", reviewStatus: "pending_review", fingerprint: "f", data: JSON.stringify(q), ...extra};
}

function fakeDb(docs) {
  const store = new Map(Object.entries(docs));
  const ref = (p) => ({path: p});
  return {
    store,
    collection: (c) => ({doc: (id) => ref(`${c}/${id}`)}),
    async runTransaction(fn) {
      const pending = [];
      await fn({
        async get(r) {
          return {exists: store.has(r.path), data: () => store.get(r.path)};
        },
        update(r, patch) {
          pending.push([r, patch]);
        },
      });
      if (fakeDb.beforeCommit) fakeDb.beforeCommit(store);
      for (const [r, patch] of pending) store.set(r.path, {...store.get(r.path), ...patch});
    },
  };
}

function fakeBucket(objects) {
  const store = new Map(Object.entries(objects));
  return {
    name: B, store,
    file(p) {
      return {
        path: p,
        async getMetadata() {
          if (!store.has(p)) {
            const e = new Error("No such object"); e.code = 404; throw e;
          }
          return [store.get(p)];
        },
        async copy(dest, opts) {
          // As the real library does: `metadata` is the flat custom metadata, the rest is top-level.
          assert.ok(Object.values(opts.metadata || {}).every((v) => typeof v === "string"), "custom metadata must be flat");
          store.set(dest.path, {...store.get(p), ...opts});
        },
        async delete() {
          store.delete(p);
        },
      };
    },
  };
}

(async () => {
  console.log("bank pictures — the rules");

  await test("only pictures in our bucket that the bank does not already own are planned, each once", () => {
    const r = row({
      imageUrl: url("assessment-images/t1/a.png"),
      images: [{url: url("assessment-images/t1/a.png")}, {url: url("question-bank-images/x/1-b.png")}],
      optionMedia: [{imageUrl: "https://example.com/c.png"}, {imageUrl: url("quiz-images/t1/d.png")}],
    });
    assert.deepStrictEqual(core.planBankImageCopies(r, B).map((p) => p.path).sort(),
      ["assessment-images/t1/a.png", "quiz-images/t1/d.png"]);
  });

  await test("a row with no picture, or unreadable data, plans nothing", () => {
    assert.strictEqual(core.planBankImageCopies(row({text: "x"}), B).length, 0);
    assert.strictEqual(core.planBankImageCopies({data: "{not json"}, B).length, 0);
  });

  await test("a paper/quiz question's cleanup never deletes a bank-owned picture", () => {
    assert.deepStrictEqual(
      core.deletablePaths(["assessment-images/t1/a.png", "question-bank-images/x/1-a.png",
        "picture-bank/uploads/a.png", "visual-studio/t1/a.png"]),
      ["assessment-images/t1/a.png"]);
  });

  await test("both cleanup triggers filter through deletablePaths", () => {
    const src = fs.readFileSync(path.join(__dirname, "../storageCleanup/onQuestionChange.js"), "utf8");
    assert.strictEqual((src.match(/deletablePaths\(collectQuestionImagePaths\(/g) || []).length, 2);
  });

  await test("rewriting returns the SAME string when nothing in it is mapped", () => {
    const json = JSON.stringify({imageUrl: url("assessment-images/t1/a.png")});
    assert.strictEqual(core.rewriteBankData(json, new Map([["other", "x"]])), json);
  });

  await test("a picture-only rewrite is recognised; anything else is not", () => {
    const before = row({text: "Count the stars.", imageUrl: url("assessment-images/t1/a.png")});
    const after = {...before, data: JSON.stringify({text: "Count the stars.", imageUrl: url("question-bank-images/b1/A/1-a.png", "new")}), imagesOwnedAt: 1};
    assert.strictEqual(core.isImageOwnershipRewrite(before, after, "b1"), true);
    const edited = {...after, data: JSON.stringify({text: "Count the moons.", imageUrl: url("question-bank-images/b1/A/1-a.png")})};
    assert.strictEqual(core.isImageOwnershipRewrite(before, edited, "b1"), false, "text edit");
    assert.strictEqual(core.isImageOwnershipRewrite(before, {...after, reviewStatus: "approved"}, "b1"), false, "other field");
    assert.strictEqual(core.isImageOwnershipRewrite(before, {...after, imagesOwnedAt: undefined}, "b1"), false, "no stamp");
    assert.strictEqual(core.isImageOwnershipRewrite({...before, imagesOwnedAt: 1}, after, "b1"), false, "stamp unchanged");
    assert.strictEqual(core.isImageOwnershipRewrite(null, after, "b1"), false, "a new row");
  });

  await test("a teacher's own stamped edit cannot pass as one (review finding)", () => {
    const before = row({text: "Q", imageUrl: url("assessment-images/t1/a.png")});
    const forged = (to) => ({...before, data: JSON.stringify({text: "Q", imageUrl: url(to)}), imagesOwnedAt: 99});
    assert.strictEqual(core.isImageOwnershipRewrite(before, forged("assessment-images/t1/NEW.png"), "b1"), false, "a new picture of their own");
    assert.strictEqual(core.isImageOwnershipRewrite(before, forged("question-bank-images/OTHER/x/1-a.png"), "b1"), false, "another row's picture");
    const owned = row({text: "Q", imageUrl: url("question-bank-images/b1/A/1-a.png")});
    assert.strictEqual(core.isImageOwnershipRewrite(owned, {...owned, data: JSON.stringify({text: "Q", imageUrl: url("question-bank-images/b1/B/1-z.png")}), imagesOwnedAt: 5}, "b1"), false, "bank-to-bank is never the trigger's move");
  });

  await test("Qix skips the picture-only rewrite but still reviews a new row and a real edit", () => {
    const before = row({text: "Q", imageUrl: url("assessment-images/t1/a.png")});
    const after = {...before, data: JSON.stringify({text: "Q", imageUrl: url("question-bank-images/b1/A/1-a.png")}), imagesOwnedAt: 5};
    assert.strictEqual(shouldReviewQuestion(after, before, "b1"), false);
    assert.strictEqual(shouldReviewQuestion(before, null, "b1"), true);
    assert.strictEqual(shouldReviewQuestion({...after, data: JSON.stringify({text: "Q2"})}, before, "b1"), true);
  });

  console.log("\nbank pictures — taking ownership");

  const seed = () => ({
    db: fakeDb({"questionBank/b1": row({
      text: "Count the stars.",
      imageUrl: url("assessment-images/t1/a.png"),
      optionMedia: [{imageUrl: url("assessment-images/t1/a.png")}, {imageUrl: url("assessment-images/t1/gone.png")}],
    })}),
    bucket: fakeBucket({"assessment-images/t1/a.png": {contentType: "image/png"}}),
  });

  await test("the row ends up pointing only at its own copies; the paper's file is untouched", async () => {
    const {db, bucket} = seed();
    const before = db.store.get("questionBank/b1");
    const res = await takeBankImageOwnership({db, bucket, bankId: "b1", row: before, newToken: () => "T", now: () => 7, attemptId: "A"});
    assert.strictEqual(res.rewritten, true);
    assert.strictEqual(res.copied, 1);
    const q = JSON.parse(db.store.get("questionBank/b1").data);
    assert.ok(q.imageUrl.includes(encodeURIComponent("question-bank-images/b1/A/1-a.png")), q.imageUrl);
    assert.strictEqual(q.optionMedia[0].imageUrl, q.imageUrl, "the shared picture is copied once");
    assert.ok(bucket.store.has("assessment-images/t1/a.png"), "the paper keeps its own file");
    assert.ok(bucket.store.has("question-bank-images/b1/A/1-a.png"));
  });

  await test("a row naming a file its owner may not open is not handed a copy", async () => {
    const secret = "invoices/t2/p1.pdf";
    const other = "assessment-images/t2/private.png";
    const db = fakeDb({"questionBank/b1": row({imageUrl: `gs://${B}/${secret}`, images: [{url: `gs://${B}/${other}`}]})});
    const bucket = fakeBucket({[secret]: {contentType: "application/pdf"}, [other]: {contentType: "image/png"}});
    const res = await takeBankImageOwnership({db, bucket, bankId: "b1", row: db.store.get("questionBank/b1")});
    assert.deepStrictEqual(res, {copied: 0, rewritten: false});
    assert.strictEqual(bucket.store.size, 2);
  });

  await test("a picture whose original is already gone keeps its URL (nothing to copy)", async () => {
    const {db, bucket} = seed();
    await takeBankImageOwnership({db, bucket, bankId: "b1", row: db.store.get("questionBank/b1"), newToken: () => "T"});
    const q = JSON.parse(db.store.get("questionBank/b1").data);
    assert.strictEqual(q.optionMedia[1].imageUrl, url("assessment-images/t1/gone.png"));
  });

  await test("the write it makes is one Qix will not review again", async () => {
    const {db, bucket} = seed();
    const before = db.store.get("questionBank/b1");
    await takeBankImageOwnership({db, bucket, bankId: "b1", row: before, newToken: () => "T", now: () => 9});
    assert.strictEqual(shouldReviewQuestion(db.store.get("questionBank/b1"), before, "b1"), false);
  });

  await test("running it again does nothing", async () => {
    const {db, bucket} = seed();
    await takeBankImageOwnership({db, bucket, bankId: "b1", row: db.store.get("questionBank/b1"), newToken: () => "T"});
    const res = await takeBankImageOwnership({db, bucket, bankId: "b1", row: db.store.get("questionBank/b1"), newToken: () => "T"});
    assert.deepStrictEqual(res, {copied: 0, rewritten: false});
  });

  await test("a row deleted meanwhile leaves no copied files behind", async () => {
    const {db, bucket} = seed();
    const r = db.store.get("questionBank/b1");
    db.store.delete("questionBank/b1");
    const res = await takeBankImageOwnership({db, bucket, bankId: "b1", row: r, newToken: () => "T"});
    assert.strictEqual(res.rewritten, false);
    assert.ok(![...bucket.store.keys()].some((k) => k.startsWith("question-bank-images/")));
  });

  await test("an edit made meanwhile is kept, not overwritten", async () => {
    const {db, bucket} = seed();
    const r = db.store.get("questionBank/b1");
    db.store.set("questionBank/b1", {...r, data: JSON.stringify({text: "Teacher's new wording", imageUrl: url("assessment-images/t1/a.png")})});
    await takeBankImageOwnership({db, bucket, bankId: "b1", row: r, newToken: () => "T"});
    const q = JSON.parse(db.store.get("questionBank/b1").data);
    assert.strictEqual(q.text, "Teacher's new wording");
    assert.ok(q.imageUrl.includes("question-bank-images"), "…and its picture is still taken over");
  });

  await test("the same write delivered twice: the losing run cannot delete the winner's picture (review finding)", async () => {
    const {db, bucket} = seed();
    const r = db.store.get("questionBank/b1");
    await takeBankImageOwnership({db, bucket, bankId: "b1", row: r, newToken: () => "T1", attemptId: "run1"});
    const res = await takeBankImageOwnership({db, bucket, bankId: "b1", row: r, newToken: () => "T2", attemptId: "run2"});
    assert.strictEqual(res.rewritten, false);
    const q = JSON.parse(db.store.get("questionBank/b1").data);
    const shown = decodeURIComponent(q.imageUrl.split("/o/")[1].split("?")[0]);
    assert.ok(bucket.store.has(shown), `the picture the row shows (${shown}) must still exist`);
    assert.ok(![...bucket.store.keys()].some((k) => k.includes("/run2/")), "the loser removed only its own copies");
  });

  await test("a failed copy is retried, not acknowledged — for up to a day (review finding)", async () => {
    let handler;
    createQuestionBankImagesOnWrite({
      onDocumentWritten: (opts, fn) => {
        assert.strictEqual(opts.retry, true);
        handler = fn;
        return fn;
      },
      getFirestore: () => ({collection: () => ({doc: () => ({})}), runTransaction: async () => {
        throw new Error("contention");
      }}),
      getStorage: () => ({bucket: () => fakeBucket({"assessment-images/t1/a.png": {}})}),
    });
    const ev = (time) => ({params: {bankId: "b1"}, time,
      data: {after: {exists: true, data: () => row({imageUrl: url("assessment-images/t1/a.png")})}}});
    await assert.rejects(handler(ev(new Date().toISOString())), /contention/);
    await handler(ev(new Date(Date.now() - 2 * 86400000).toISOString())); // gives up quietly
  });

  await test("the orphan audit reclaims unused bank pictures", () => {
    const src = fs.readFileSync(path.join(__dirname, "../../scripts/audit-storage.mjs"), "utf8");
    assert.ok(/"question-bank-images\/"/.test(src) && /\["quiz-images\/", "assessment-images\/", "question-bank-images\/"\]/.test(src));
  });

  await test("the bank prefix is not user-keyed — an author deleting their account keeps the Master Bank's pictures", () => {
    const {USER_KEYED_PREFIXES} = require("../storageCleanup/helpers");
    assert.ok(!USER_KEYED_PREFIXES.some((p) => core.BANK_IMAGE_PREFIX.startsWith(p) || p.startsWith(core.BANK_IMAGE_PREFIX)));
  });

  await test("the backfill plans through the same rules", async () => {
    const {planBackfill} = await import("../../scripts/backfill-bank-image-ownership.mjs");
    const todo = planBackfill([
      {id: "a", data: row({imageUrl: url("assessment-images/t1/a.png")})},
      {id: "b", data: row({imageUrl: url("question-bank-images/b/x/1-a.png")})},
    ], B);
    assert.deepStrictEqual(todo.map((t) => t.id), ["a"]);
  });

  if (failed) {
    console.log(`\n${failed} test(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll bank-image ownership tests passed.");
})();
