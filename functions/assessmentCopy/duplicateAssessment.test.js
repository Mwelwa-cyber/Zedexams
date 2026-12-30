const assert = require("node:assert");
const core = require("./duplicateAssessmentCore");
const {duplicateAssessmentWith} = require("./duplicateAssessment");

const BUCKET = "examsprepzambia.firebasestorage.app";
const url = (p, t = "tok") => `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(p)}?alt=media&token=${t}`;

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

// ── fakes ────────────────────────────────────────────────────────────────
function fakeDb(seed) {
  const docs = new Map(Object.entries(seed)); // path → data
  let auto = 0;
  const writes = [];
  function docRef(path) {
    return {
      id: path.split("/").pop(),
      path,
      async get() {
        return {exists: docs.has(path), id: path.split("/").pop(), data: () => docs.get(path)};
      },
      async set(data) {
        if (fakeDb.failOn && fakeDb.failOn(path)) throw new Error("write refused");
        docs.set(path, data); writes.push(path);
      },
      async delete() {
        docs.delete(path);
      },
      collection: (name) => colRef(`${path}/${name}`),
    };
  }
  function colRef(path) {
    return {
      doc: (id) => docRef(`${path}/${id || `auto${++auto}`}`),
      orderBy: () => ({
        async get() {
          const prefix = `${path}/`;
          const rows = [...docs.entries()]
            .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
            .map(([k, v]) => ({id: k.slice(prefix.length), data: () => v}))
            .sort((a, b) => (a.data().order || 0) - (b.data().order || 0));
          return {docs: rows};
        },
      }),
    };
  }
  return {
    docs, writes,
    collection: colRef,
    batch() {
      const ops = [];
      return {set: (ref, data) => ops.push([ref, data]), async commit() {
        for (const [ref, data] of ops) await ref.set(data);
      }};
    },
  };
}

function fakeBucket(objects) {
  const store = new Map(Object.entries(objects));
  return {
    name: BUCKET, store,
    file(path) {
      return {
        async getMetadata() {
          if (!store.has(path)) {
            const e = new Error("No such object"); e.code = 404; throw e;
          }
          return [store.get(path)];
        },
        async copy(dest, opts) {
          if (fakeBucket.failCopy) throw new Error("copy failed");
          // As the real library does: `metadata` is the flat custom metadata, the rest is top-level.
          assert.ok(Object.values(opts.metadata || {}).every((v) => typeof v === "string"), "custom metadata must be flat");
          store.set(dest.path, {...store.get(path), ...opts});
        },
        async delete() {
          store.delete(path);
        },
        path,
      };
    },
  };
}

function seedPaper() {
  return {
    "assessments/A1": {
      createdBy: "u1", title: "My Science Test", titleSource: "manual", grade: "4",
      passages: [{id: "p1", imageUrl: url("assessment-images/u1/passage.png")}],
      schoolLogoUrl: url("school-logos/u1/logo.png"),
      libraryMeta: {createdBy: "u1"},
      createdAt: "old", updatedAt: "old",
    },
    "assessments/A1/questions/q1": {order: 1, text: "One", imageUrl: url("assessment-images/u1/a.png"),
      optionMedia: [{imageUrl: url("assessment-images/u1/b.png")}, null]},
    "assessments/A1/questions/q2": {order: 2, text: "Two", imageUrl: url("assessment-images/u1/a.png"),
      images: [{url: "https://example.com/x.png"}]},
    "assessments/A1/questions/q3": {order: 3, text: "Three", imageUrl: url("assessment-images/u1/missing.png")},
  };
}
function seedBlobs() {
  return {
    "assessment-images/u1/passage.png": {contentType: "image/png"},
    "assessment-images/u1/a.png": {contentType: "image/png"},
    "assessment-images/u1/b.png": {contentType: "image/jpeg"},
  };
}
const deps = (db, bucket, extra = {}) => ({db, bucket, uid: "u1", role: "teacher", assessmentId: "A1",
  serverTimestamp: () => "NOW", newToken: (() => {
    let n = 0; return () => `t${++n}`;
  })(), ...extra});

(async () => {
  console.log("duplicateAssessment — pure rules");

  await test("a teacher-named title gains (copy); a generated one is left to regenerate", () => {
    assert.deepStrictEqual(core.copyTitle({title: "Mock A", titleSource: "manual"}), {title: "Mock A (copy)", titleSource: "manual"});
    assert.deepStrictEqual(core.copyTitle({title: "GRADE 4 SCIENCE - END OF TERM 2 TEST - 2026", titleSource: "auto"}),
      {title: "GRADE 4 SCIENCE - END OF TERM 2 TEST - 2026", titleSource: "auto"});
    assert.strictEqual(core.copyTitle({title: "x".repeat(300), titleSource: "manual"}).title.length, core.TITLE_MAX);
  });

  await test("only Storage objects in our bucket are planned, each once", () => {
    const seed = seedPaper();
    const qs = ["q1", "q2", "q3"].map((k) => seed[`assessments/A1/questions/${k}`]);
    const plan = core.planBlobCopies({...seed["assessments/A1"], id: "A1"}, qs, BUCKET);
    assert.deepStrictEqual(plan.map((p) => p.path).sort(), [
      "assessment-images/u1/a.png", "assessment-images/u1/b.png",
      "assessment-images/u1/missing.png",
    ]);
  });

  await test("pictures on the paper document (passages, school logo) are shared, not copied", () => {
    const plan = core.planBlobCopies({
      schoolLogoUrl: url("school-logos/u1/logo.png"),
      passages: [{imageUrl: url("assessment-images/u1/passage.png")}],
    }, [], BUCKET);
    assert.strictEqual(plan.length, 0);
  });

  await test("a file the caller could not open is never copied, whatever URL the question names", () => {
    const may = (path, {type = "image/png", tokens = "secret", token = "guess"} = {}) => core.mayCopyObject({
      url: url(path, token), path, ownerUid: "u1",
      meta: {contentType: type, metadata: {firebaseStorageDownloadTokens: tokens}},
    });
    for (const p of ["assessment-images/u2/a.png", "assessment-images/u10/a.png", "syllabus-uploads/v1/a.png",
      "user-branding/u2/signature.png", "invoices/u2/i.png", "question-bank-images/x/1-a.png"]) {
      assert.strictEqual(may(p), false, p);
    }
    assert.strictEqual(may("papers/a/p.pdf", {type: "application/pdf"}), false, "not a picture");
    for (const p of ["assessment-images/u1/a.png", "picture-bank/uploads/a.png", "quiz-images/u2/a.png", "visual-studio/u2/a.png"]) {
      assert.strictEqual(may(p), true, p);
    }
    assert.strictEqual(may("assessment-images/admin/diagrams/a.png", {token: "secret"}), true, "the caller holds its own link");
  });

  await test("a refused picture is skipped and the rest of the paper is still copied", async () => {
    const seed = seedPaper();
    const stolen = url("syllabus-uploads/v1/a.png");
    seed["assessments/A1/questions/q3"].imageUrl = stolen;
    const db = fakeDb(seed);
    const bucket = fakeBucket({...seedBlobs(), "syllabus-uploads/v1/a.png": {contentType: "image/png"}});
    const res = await duplicateAssessmentWith(deps(db, bucket));
    assert.strictEqual(res.copiedImages, 2);
    assert.ok([...bucket.store.values()].every((m) => !(m.metadata && m.metadata.copiedFrom === "syllabus-uploads/v1/a.png")));
  });

  await test("only the owner may copy; a stranger is told the paper does not exist", () => {
    assert.strictEqual(core.authorizeCopy({assessment: {createdBy: "u1"}, uid: "u2", role: "teacher"}).code, "not-found");
    assert.strictEqual(core.authorizeCopy({assessment: {createdBy: "u1"}, uid: "u1", role: "learner"}).code, "permission-denied");
    assert.strictEqual(core.authorizeCopy({assessment: {createdBy: "u1"}, uid: "u1", role: "teacher"}).ok, true);
  });

  console.log("\nduplicateAssessment — the copy owns its pictures");

  await test("every question picture the copy shows is a NEW object it owns", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const res = await duplicateAssessmentWith(deps(db, bucket));
    const qs = [...db.docs.entries()].filter(([k]) => k.startsWith(`assessments/${res.assessmentId}/questions/`)).map(([, v]) => v);
    const shown = qs.flatMap(core.questionImageUrls);
    const original = new Set([url("assessment-images/u1/a.png"), url("assessment-images/u1/b.png")]);
    for (const u of shown) assert.ok(!original.has(u), `shared URL survived: ${u}`);
    assert.strictEqual(res.copiedImages, 2);
    for (const p of bucket.store.keys()) {
      if (p.includes("/copies/")) assert.ok(p.startsWith(`assessment-images/u1/copies/${res.assessmentId}/`), p);
    }
  });

  await test("a passage picture stays shared — nothing deletes it, so nothing is orphaned", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const res = await duplicateAssessmentWith(deps(db, bucket));
    assert.strictEqual(db.docs.get(`assessments/${res.assessmentId}`).passages[0].imageUrl, url("assessment-images/u1/passage.png"));
  });

  await test("a picture shared by two questions is copied once and both use the copy", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const res = await duplicateAssessmentWith(deps(db, bucket));
    const qs = [...db.docs.entries()].filter(([k]) => k.startsWith(`assessments/${res.assessmentId}/questions/`)).map(([, v]) => v)
      .sort((a, b) => a.order - b.order);
    assert.strictEqual(qs[0].imageUrl, qs[1].imageUrl);
  });

  await test("a missing original, an external URL and the school logo keep their URLs", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const res = await duplicateAssessmentWith(deps(db, bucket));
    const qs = [...db.docs.entries()].filter(([k]) => k.startsWith(`assessments/${res.assessmentId}/questions/`)).map(([, v]) => v)
      .sort((a, b) => a.order - b.order);
    assert.strictEqual(qs[2].imageUrl, url("assessment-images/u1/missing.png"));
    assert.strictEqual(qs[1].images[0].url, "https://example.com/x.png");
    assert.strictEqual(db.docs.get(`assessments/${res.assessmentId}`).schoolLogoUrl, url("school-logos/u1/logo.png"));
  });

  await test("content, order and ownership carry over; the original is not written to", async () => {
    const seed = seedPaper(); const db = fakeDb(seed); const bucket = fakeBucket(seedBlobs());
    const before = JSON.stringify([...db.docs.entries()].filter(([k]) => k.startsWith("assessments/A1")));
    const res = await duplicateAssessmentWith(deps(db, bucket));
    const after = JSON.stringify([...db.docs.entries()].filter(([k]) => k.startsWith("assessments/A1")));
    assert.strictEqual(after, before);
    const paper = db.docs.get(`assessments/${res.assessmentId}`);
    assert.strictEqual(paper.title, "My Science Test (copy)");
    assert.strictEqual(paper.createdBy, "u1");
    assert.strictEqual(paper.copiedFrom, "A1");
    assert.strictEqual(paper.questionCount, 3);
    assert.strictEqual(paper.createdAt, "NOW");
    const qs = [...db.docs.entries()].filter(([k]) => k.startsWith(`assessments/${res.assessmentId}/questions/`)).map(([, v]) => v);
    assert.deepStrictEqual(qs.map((q) => q.text).sort(), ["One", "Three", "Two"]);
    for (const q of qs) assert.ok(!("_id" in q));
  });

  await test("the paper document is written LAST, after its questions", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const res = await duplicateAssessmentWith(deps(db, bucket));
    assert.strictEqual(db.writes[db.writes.length - 1], `assessments/${res.assessmentId}`);
  });

  await test("a failed write leaves no copy, no stray questions and no copied files", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    fakeDb.failOn = (p) => /^assessments\/auto\d+$/.test(p);
    await assert.rejects(duplicateAssessmentWith(deps(db, bucket)));
    fakeDb.failOn = null;
    assert.ok(![...db.docs.keys()].some((k) => k.startsWith("assessments/auto")));
    assert.ok(![...bucket.store.keys()].some((k) => k.includes("/copies/")));
  });

  await test("a failed blob copy writes nothing at all", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    fakeBucket.failCopy = true;
    await assert.rejects(duplicateAssessmentWith(deps(db, bucket)));
    fakeBucket.failCopy = false;
    assert.strictEqual(db.writes.length, 0);
  });

  await test("a copy still running when another fails is waited for, then removed", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const realFile = bucket.file.bind(bucket);
    bucket.file = (path) => {
      const f = realFile(path);
      if (path === "assessment-images/u1/a.png") {
        return {...f, copy: async (dest, opts) => {
          await new Promise((r) => setTimeout(r, 30)); return f.copy(dest, opts);
        }};
      }
      if (path === "assessment-images/u1/b.png") {
        return {...f, copy: async () => {
          throw new Error("copy failed");
        }};
      }
      return f;
    };
    await assert.rejects(duplicateAssessmentWith(deps(db, bucket)));
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(![...bucket.store.keys()].some((k) => k.includes("/copies/")), "a late copy was left behind");
    assert.strictEqual(db.writes.length, 0);
  });

  await test("someone else's paper is refused without reading its questions", async () => {
    const db = fakeDb(seedPaper()); const bucket = fakeBucket(seedBlobs());
    const res = await duplicateAssessmentWith(deps(db, bucket, {uid: "u2"}));
    assert.strictEqual(res.error, "not-found");
    assert.strictEqual(db.writes.length, 0);
  });

  if (failed) {
    console.log(`\n${failed} test(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll duplicateAssessment tests passed.");
})();
