/**
 * tidyQuestionBank (body): clears the copies waiting on /admin/question-review.
 * Rules: tidyCore.js. Admins only, the same people the Firestore rules already
 * let change these rows one at a time.
 *
 *   {action: 'plan'}                      counts and groups. Writes nothing.
 *   {action: 'putAway', run, groups}      groups: lists of ids from a plan
 *   {action: 'choose', run, ids, right}   the question with the right answer
 *   {action: 'undo', run}                 puts a clean-up back
 *   {action: 'typedTwice'}                questions whose choices are typed in their words
 *                                         as well (stemChoicesCore.js). Writes nothing.
 *   {action: 'known'}                     which questions the bank holds, by fingerprint,
 *                                         for the import page. Writes nothing.
 *
 * `run` is one press of a button, made up by the page, so a clean-up sent in
 * several calls is one thing to undo. Each group is read again and worked out
 * again inside its own transaction: ids only say where to look, and a question
 * that changed since the plan is left alone.
 */

const {eachAtOnce} = require("../questionBankImages/sharedParts");
const core = require("./tidyCore");
const {withoutTypedChoices} = require("./stemChoicesCore");
const rowsOf = require("./bankRows");
const {notHidden} = require("./specialPapers");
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
  const {copies, answers} = core.planTidy(notHidden([...rows.values()]));
  const ms = (r) => (r.createdAt && typeof r.createdAt.toMillis === "function" ? r.createdAt.toMillis() : null);
  return {
    waiting: notHidden(waiting).length,
    notCompared: core.countUnknown(notHidden(waiting)),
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

const parse = (data) => {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
};

/**
 * Bank questions whose choices are typed twice, each with its words as they are
 * and as they would be, and the published quizzes that show the same fault. A
 * quiz holds its own copy, so it is only named here.
 * @returns {{found: {id, ids: string[], shared: boolean, before: string, after: string}[], quizzes: {id, title, numbers: number[]}[]}}
 */
async function typedTwice({db, bank, documentId}) {
  const read = (query) => readAll(query, documentId, ["data", "masterEligible", "subject"]);
  const [waiting, shared, quizzes] = await Promise.all([
    read(bank.where("reviewStatus", "in", [...core.WAITING])), read(bank.where("masterEligible", "==", true)),
    readAll(db.collection("quizzes").where("isPublished", "==", true), documentId, ["title"]),
  ]);
  const groups = new Map();
  for (const row of new Map(notHidden([...shared, ...waiting]).map((r) => [r.id, r])).values()) {
    const question = parse(row.data);
    const after = withoutTypedChoices(question);
    if (!after) continue;
    const key = JSON.stringify([question.text, question.options, question.correctAnswer, question.imageUrl || "", question.passage || null]);
    const same = groups.get(key) || {id: row.id, ids: [], shared: false, before: question.text, after};
    same.ids.push(row.id);
    if (row.masterEligible === true) Object.assign(same, {id: same.shared ? same.id : row.id, shared: true});
    groups.set(key, same);
  }
  const named = await eachAtOnce(quizzes, async ({id, title}) => {
    const {docs} = await db.collection("quizzes").doc(id).collection("questions").select("text", "textJSON", "options", "optionMedia", "order").get();
    const list = docs.map((d) => d.data()).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    // As the quiz page reads it: `textJSON` first.
    const twice = (q) => withoutTypedChoices({...q, text: q.textJSON ? JSON.stringify(q.textJSON) : q.text});
    return {id, title: title || "", numbers: list.flatMap((q, i) => (twice(q) ? [i + 1] : []))};
  });
  return {
    found: [...groups.values()].sort((a, b) => Number(b.shared) - Number(a.shared) || (a.id < b.id ? -1 : 1)),
    quizzes: named.filter((quiz) => quiz.numbers.length),
  };
}

/** Only what the import page compares with: a whole row carries 1,536 numbers nothing there uses. */
async function known({bank, documentId}) {
  const rows = await readAll(bank, documentId, ["fingerprint", "ownerId", "masterEligible", "reviewStatus"]);
  return {rows: rows.filter((r) => r.fingerprint).map((r) => ({
    id: r.id, fingerprint: r.fingerprint, ownerId: r.ownerId || "", masterEligible: r.masterEligible === true, reviewStatus: r.reviewStatus || "",
  }))};
}

/**
 * @param {{db, uid: string, data: object, documentId, serverTimestamp, deleteField, increment}} deps
 *   everything outside is passed in, so a plain-node test drives it
 */
async function tidyQuestionBank({db, uid, data, documentId, serverTimestamp, deleteField, increment}) {
  const bank = db.collection("questionBank");
  const {action} = data || {};
  if (action === "plan") return plan({bank, documentId});
  if (action === "typedTwice") return typedTwice({db, bank, documentId});
  if (action === "known") return known({bank, documentId});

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
