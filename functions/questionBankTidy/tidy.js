/**
 * tidyQuestionBank (body): clears the copies waiting on /admin/question-review.
 * Rules: tidyCore.js. Admins only, the same people the Firestore rules already
 * let change these rows one at a time.
 *
 *   {action: 'plan'}                      counts and groups. Writes nothing.
 *   {action: 'putAway', run, groups}      groups: lists of ids from a plan
 *   {action: 'choose', run, ids, right}   the question with the right answer
 *   {action: 'undo', run}                 puts a clean-up back
 *
 * `run` is one press of a button, made up by the page, so a clean-up sent in
 * several calls is one thing to undo. Each group is read again and worked out
 * again inside its own transaction: ids only say where to look, and a question
 * that changed since the plan is left alone.
 */

const core = require("./tidyCore");

const LIMITS = Object.freeze({groupsPerCall: 100, idsPerCall: 1500, idsPerGroup: 200, undoPerCall: 400, page: 1000, atOnce: 20});

class BadRequest extends Error {}

const idsOf = (list, max) => {
  const ids = Array.isArray(list) ? [...new Set(list)] : [];
  if (ids.length < 2 || ids.length > max || ids.some((id) => typeof id !== "string" || !/^[^/]{1,128}$/.test(id))) {
    throw new BadRequest("Send the ids of the questions that go together.");
  }
  return ids;
};

const runOf = (run) => {
  if (typeof run !== "string" || !/^[\w-]{8,64}$/.test(run)) throw new BadRequest("This clean-up has no name.");
  return run;
};

const toRow = (snap) => ({...snap.data(), id: snap.id});

async function readAll(query, documentId) {
  const rows = [];
  let after = null;
  for (;;) {
    let q = query.select(...core.TIDY_FIELDS).orderBy(documentId);
    if (after) q = q.startAfter(after);
    const snap = await q.limit(LIMITS.page).get();
    rows.push(...snap.docs.map(toRow));
    if (snap.docs.length < LIMITS.page) return rows;
    after = snap.docs[snap.docs.length - 1].id;
  }
}

async function plan({bank, documentId}) {
  const [waiting, shared] = await Promise.all([
    readAll(bank.where("reviewStatus", "in", [...core.WAITING]), documentId),
    readAll(bank.where("masterEligible", "==", true), documentId),
  ]);
  const rows = new Map([...shared, ...waiting].map((r) => [r.id, r]));
  const {copies, answers} = core.planTidy([...rows.values()]);
  const ms = (r) => (r.createdAt && typeof r.createdAt.toMillis === "function" ? r.createdAt.toMillis() : null);
  return {
    waiting: waiting.length,
    putAway: copies.reduce((n, g) => n + g.putAway.length, 0),
    groups: copies.map((g) => ({
      keep: g.keep.id, shared: g.keep.masterEligible === true, topic: g.keep.topic || "",
      copies: g.putAway.map((r) => ({id: r.id, source: r.source || "", savedAt: ms(r)})),
    })),
    answers: answers.map((versions) => versions.map((v) => ({
      id: v.keep.id, shared: v.rows.some((r) => r.masterEligible === true), ids: v.rows.map((r) => r.id),
    }))),
  };
}

/** Work one group out and write it, together or not at all. Returns how many were put away. */
function settleGroup({db, bank, ids, writesFor}) {
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...ids.map((id) => bank.doc(id)), {fieldMask: [...core.TIDY_FIELDS]});
    const writes = writesFor(snaps.filter((s) => s.exists).map(toRow)) || [];
    for (const {id, update} of writes) tx.update(bank.doc(id), update);
    return writes.filter((w) => w.update.reviewStatus === "merged" || w.update.reviewStatus === "private_saved").length;
  });
}

async function eachOf(items, work) {
  const results = [];
  for (let i = 0; i < items.length; i += LIMITS.atOnce) {
    results.push(...await Promise.allSettled(items.slice(i, i + LIMITS.atOnce).map(work)));
  }
  return results;
}

/** Remembered beside the checker's own state, so Undo is still there tomorrow. */
async function remember({db, run, uid, done, serverTimestamp, increment}) {
  const ref = db.doc("agentControl/qix");
  const last = ((await ref.get()).data() || {}).tidy || {};
  await ref.set({tidy: {
    run, by: uid, at: serverTimestamp(), putAway: last.run === run ? increment(done) : done,
  }}, {merge: true});
}

/**
 * @param {{db, uid: string, data: object, documentId, serverTimestamp, deleteField, increment}} deps
 *   everything outside is passed in, so a plain-node test drives it
 */
async function tidyQuestionBank({db, uid, data, documentId, serverTimestamp, deleteField, increment}) {
  const bank = db.collection("questionBank");
  const {action} = data || {};
  if (action === "plan") return plan({bank, documentId});

  const run = runOf(data && data.run);
  const stamp = {run, uid, serverTimestamp};

  if (action === "putAway") {
    const groups = Array.isArray(data.groups) ? data.groups.map((g) => idsOf(g, LIMITS.idsPerGroup)) : [];
    if (!groups.length || groups.length > LIMITS.groupsPerCall || groups.flat().length > LIMITS.idsPerCall) {
      throw new BadRequest(`Send 1 to ${LIMITS.groupsPerCall} groups.`);
    }
    const results = await eachOf(groups, (ids) => settleGroup({
      db, bank, ids, writesFor: (rows) => core.planTidy(rows).copies.flatMap((g) => core.copyWrites(g, stamp)),
    }));
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length) console.warn("[question bank tidy] groups not saved", failed.length, failed[0].reason && failed[0].reason.message);
    const putAway = results.reduce((n, r) => n + (r.value || 0), 0);
    if (putAway) await remember({db, run, uid, done: putAway, serverTimestamp, increment});
    return {putAway, failed: failed.length};
  }

  if (action === "choose") {
    const ids = idsOf(data.ids, LIMITS.idsPerGroup);
    const putAway = await settleGroup({db, bank, ids, writesFor: (rows) => core.answerWrites(rows, data.right, stamp)});
    if (putAway) await remember({db, run, uid, done: putAway, serverTimestamp, increment});
    return {putAway};
  }

  if (action === "undo") {
    const snap = await bank.where("tidy.run", "==", run).select("tidy").limit(LIMITS.undoPerCall).get();
    const results = await eachOf(snap.docs, ({id}) => db.runTransaction(async (tx) => {
      const [now] = await tx.getAll(bank.doc(id), {fieldMask: [...core.TIDY_FIELDS]});
      const back = now.exists && core.undoUpdate(toRow(now), run, {serverTimestamp, deleteField});
      // Dealt with since: it stays as it is, and only the mark goes.
      if (now.exists) tx.update(bank.doc(id), back || {tidy: deleteField()});
      return back ? 1 : 0;
    }));
    if (results.some((r) => r.status === "rejected")) throw new Error("some questions could not be put back");
    const done = snap.docs.length < LIMITS.undoPerCall;
    if (done) await db.doc("agentControl/qix").set({tidy: deleteField()}, {merge: true});
    return {back: results.reduce((n, r) => n + r.value, 0), done};
  }
  throw new BadRequest("Unknown action.");
}

/** The callable's body. The builder (region, memory, cap) is in index.js. */
async function tidyQuestionBankHandler(request) {
  // Here, not at the top: CI runs the test without the functions packages.
  const {HttpsError} = require("firebase-functions/v2/https");
  const {FieldPath, FieldValue, getFirestore} = require("firebase-admin/firestore");
  const {assertVerifiedAuth} = require("../authGuard");
  const {assertCallableRateLimit} = require("../rateLimit");
  const {getUserRole, isAdminRole} = require("../aiService");
  await assertVerifiedAuth(request);
  await assertCallableRateLimit(request, {action: "tidyQuestionBank", userPerMin: 60});
  if (!isAdminRole(await getUserRole(request.auth.uid))) throw new HttpsError("permission-denied", "Admins only.");
  try {
    return await tidyQuestionBank({
      db: getFirestore(), uid: request.auth.uid, data: request.data, documentId: FieldPath.documentId(),
      serverTimestamp: () => FieldValue.serverTimestamp(), deleteField: () => FieldValue.delete(),
      increment: (n) => FieldValue.increment(n),
    });
  } catch (err) {
    if (err instanceof BadRequest) throw new HttpsError("invalid-argument", err.message);
    console.error("[question bank tidy] failed", err);
    throw new HttpsError("internal", "The question bank could not be tidied just now.");
  }
}

module.exports = {LIMITS, tidyQuestionBank, tidyQuestionBankHandler};
