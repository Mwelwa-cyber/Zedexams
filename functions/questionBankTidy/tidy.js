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
const rowsOf = require("./bankRows");
const {BadRequest, idsOf, runOf, readAll, eachOf, settleGroup, remember} = rowsOf;

const LIMITS = Object.freeze({...rowsOf.LIMITS, groupsPerCall: 100});

/** A row that left the list or the shared bank, not the one that was kept. */
const wasPutAway = (update) => update.reviewStatus === "merged" || update.reviewStatus === "private_saved";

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
    notCompared: core.countUnknown(waiting),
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
      db, bank, ids, counts: wasPutAway, writesFor: (rows) => core.planTidy(rows).copies.flatMap((g) => core.copyWrites(g, stamp)),
    }));
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length) console.warn("[question bank tidy] groups not saved", failed.length, failed[0].reason && failed[0].reason.message);
    const putAway = results.reduce((n, r) => n + (r.value || 0), 0);
    if (putAway) await remember({db, field: "tidy", run, uid, done: putAway, serverTimestamp, increment});
    return {putAway, failed: failed.length};
  }

  if (action === "choose") {
    const ids = idsOf(data.ids, LIMITS.idsPerGroup);
    const putAway = await settleGroup({
      db, bank, ids, counts: wasPutAway, writesFor: (rows) => core.answerWrites(rows, data.right, stamp),
    });
    if (putAway) await remember({db, field: "tidy", run, uid, done: putAway, serverTimestamp, increment});
    return {putAway};
  }

  if (action === "undo") return rowsOf.undo({db, bank, field: "tidy", run, serverTimestamp, deleteField});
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
