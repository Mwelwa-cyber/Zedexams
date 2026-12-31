/**
 * Gives bank questions saved before 30 December 2026 back the picture or
 * passage they shared with their neighbours, read from the paper they came
 * from. The rules, and what stays unknown, are in sharedPartsCore.js.
 *
 * Counting writes nothing. Bringing back adds `passage` to a row's question
 * (null when its papers show it stood alone) and touches nothing else a
 * teacher wrote; `shared.run` on the row lets the last press be undone.
 */

const core = require("./sharedPartsCore");
const {knowsShared} = require("../agents/questionSweepCore");

const LIMITS = Object.freeze({page: 500, atOnce: 60, undoPerCall: 400});
const SKIPPED = new Set(["merged", "rejected", "pending_review"]); // gone, or being read by the checker now
const ROW_FIELDS = ["ownerId", "source", "createdAt", "reviewStatus", "data", "hasDiagram"];
const QUESTION_FIELDS = ["text", "textJSON", "options", "passageId", "imageUrl", "images", "optionMedia"];

function readJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Does the work on each item, `atOnce` at a time, and answers in the same order. */
async function eachAtOnce(items, work) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({length: Math.min(LIMITS.atOnce, items.length)}, worker));
  return results;
}

async function readAll(query, documentId) {
  const all = [];
  let after = null;
  for (;;) {
    let q = query.orderBy(documentId);
    if (after) q = q.startAfter(after);
    const {docs} = await q.limit(LIMITS.page).get();
    all.push(...docs);
    if (docs.length < LIMITS.page) return all;
    after = docs[docs.length - 1].id;
  }
}

/** Every paper of these owners, and every published quiz (the admin import used them all). */
async function readPapers({db, documentId, owners}) {
  const papers = [];
  for (const kind of ["quizzes", "assessments"]) {
    const docs = await readAll(db.collection(kind).select("createdBy", "isPublished", "passages"), documentId);
    papers.push(...await eachAtOnce(docs, async (doc) => {
      const {createdBy, isPublished, passages} = doc.data();
      const published = kind === "quizzes" && isPublished === true;
      if (!owners.has(createdBy) && !published) return null;
      const parts = new Map((Array.isArray(passages) ? passages : []).filter((p) => p && p.id).map((p) => [p.id, core.sharedPartOf(p)]));
      const questions = await db.collection(kind).doc(doc.id).collection("questions").select(...QUESTION_FIELDS).get();
      return {id: doc.id, kind, ownerId: createdBy, published, questions: questions.docs.map((q) => core.paperQuestion(q.data(), parts))};
    }));
  }
  return papers.filter(Boolean);
}

/**
 * What each row that does not know its shared part would get: {items: [{row, result}], read}.
 * `read` is how many papers and questions they were compared with.
 */
async function plan({db, documentId}) {
  const rows = (await readAll(db.collection("questionBank").select(...ROW_FIELDS), documentId))
    .map((d) => ({...d.data(), id: d.id})).filter((r) => !SKIPPED.has(r.reviewStatus))
    .map((r) => ({...r, question: readJson(r.data), savedAt: r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : 0}))
    .filter((r) => r.question && !knowsShared(r.question, r.source));
  if (!rows.length) return {items: [], read: {papers: 0, questions: 0}};
  const papers = await readPapers({db, documentId, owners: new Set(rows.map((r) => r.ownerId))});
  const results = core.findSharedParts(rows, papers);
  return {
    items: rows.map((row) => ({row, result: results.get(row.id)})),
    read: {papers: papers.length, questions: papers.reduce((n, p) => n + p.questions.filter(Boolean).length, 0)},
  };
}

const hasPicture = (part) => Boolean(part.imageUrl || part.imageDiagram);

/** {pictures, words, alone, unsure, lost}: how many questions of each kind. */
function countPlan(items) {
  const n = {pictures: 0, words: 0, alone: 0, unsure: 0, lost: 0};
  for (const {result} of items) {
    if (result.state === "found") n[hasPicture(result.part) ? "pictures" : "words"] += 1;
    else n[result.state === "none" ? "alone" : result.state] += 1;
  }
  return n;
}

async function countShared(deps) {
  const {items, read} = await plan(deps);
  return {...countPlan(items), read};
}

async function bringShared({db, documentId, run, serverTimestamp}) {
  const items = (await plan({db, documentId})).items.filter(({result}) => result.state === "found" || result.state === "none");
  const saved = await eachAtOnce(items, ({row, result}) => db.runTransaction(async (tx) => {
    const ref = db.collection("questionBank").doc(row.id);
    const now = await tx.get(ref);
    // Changed by somebody since it was read: left for the next look.
    if (!now.exists || now.data().data !== row.data) return null;
    const part = result.state === "found" ? result.part : null;
    tx.update(ref, {
      data: JSON.stringify({...row.question, passage: part}),
      shared: {run, hadDiagram: row.hasDiagram === true},
      ...(part && hasPicture(part) ? {hasDiagram: true} : {}),
      updatedAt: serverTimestamp(),
    });
    return {result};
  }).catch((err) => {
    console.warn("[bank pictures] a question was not saved", row.id, err && err.message);
    return null;
  }));
  const done = saved.filter(Boolean);
  return {...countPlan(done), failed: items.length - done.length};
}

/** Takes back what one press added, a part at a time. The page calls again until `done`. */
async function undoShared({db, run, serverTimestamp, deleteField}) {
  const {docs} = await db.collection("questionBank").where("shared.run", "==", run).limit(LIMITS.undoPerCall).get();
  await eachAtOnce(docs, (doc) => db.runTransaction(async (tx) => {
    const ref = db.collection("questionBank").doc(doc.id);
    const now = await tx.get(ref);
    if (!now.exists) return;
    const {data, shared} = now.data();
    const {passage: _added, ...question} = readJson(data) || {};
    tx.update(ref, {
      ...(Object.keys(question).length ? {data: JSON.stringify(question)} : {}),
      ...(shared && shared.hadDiagram === false ? {hasDiagram: false} : {}),
      shared: deleteField(), updatedAt: serverTimestamp(),
    });
  }));
  const done = docs.length < LIMITS.undoPerCall;
  if (done) await db.doc("agentControl/qix").set({shared: deleteField()}, {merge: true});
  return {back: docs.length, done};
}

module.exports = {LIMITS, eachAtOnce, countShared, bringShared, undoShared};
