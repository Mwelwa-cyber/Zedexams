/**
 * Qix works through the questions already waiting on /admin/question-review.
 *
 * The trigger (questionReview.js) reads a question once, when it is saved. What
 * it could not settle then waited for a person, and thousands did: most were
 * "possible duplicates", because that test compares words only, so every
 * "Which one comes next?" picture question looked like the same question.
 *
 * Every 30 minutes this takes the next questions on the list. Free steps come
 * first (no answer, a lost picture, the same question already shared, compared
 * by what the pictures contain). Only what is left is read by the AI, within a
 * small daily number and half of the month's AI budget.
 *
 * It works only while an admin has Auto-approve on (agentControl/qix
 * .autoApprove) and Qix is not paused. It deletes nothing. Rules:
 * questionSweepCore.js. State for the page: agentControl/qix.sweep.
 */

const {FieldPath, FieldValue, getFirestore} = require("firebase-admin/firestore");
const {getStorage} = require("firebase-admin/storage");
const {parseStoragePathFromUrl} = require("../storageCleanup/helpers");
const {questionImageUrls} = require("../questionBankImages/bankImageOwnershipCore");
const {buildAiReviewUpdate, safeParseJson} = require("./questionReviewCore");
const {isHiddenFromBank} = require("../questionBankTidy/specialPapers");
const core = require("./questionSweepCore");

const QUEUE = ["needs_admin", "duplicate"];
const HEARTBEAT = "opsMonitorState/questionSweepHeartbeat";
// Never the embedding: 1536 numbers a row that nothing here reads.
const FIELDS = [
  "ownerId", "data", "type", "grade", "subject", "topic", "subtopic", "difficulty", "marks", "version",
  "fingerprint", "reviewStatus", "duplicateOf", "aiReview", "autoReview", "source",
  "answerCheck.settled",
];
// Copies of one wording to compare with. "Which one comes next?" has many.
const SAME_WORDS_LIMIT = 100;

const isNotFound = (err) => Boolean(err) && Number(err.code) === 404;

/** Reads each picture's hash once a run. A picture is missing only when Storage says so. */
function pictureReader(bucket) {
  const cache = new Map();
  const look = async (url) => {
    const path = parseStoragePathFromUrl(url, bucket.name);
    if (!path) return {unknown: true};
    try {
      const [meta] = await bucket.file(path).getMetadata();
      const hash = meta && (meta.md5Hash || meta.crc32c);
      return hash ? {hash: `img:${hash}`} : {unknown: true};
    } catch (err) {
      return isNotFound(err) ? {missing: true} : {unknown: true};
    }
  };
  return async (question) => {
    const out = {hashes: new Map(), missing: false, unknown: false};
    for (const url of questionImageUrls(question)) {
      if (!cache.has(url)) cache.set(url, await look(url));
      const seen = cache.get(url);
      if (seen.missing) out.missing = true;
      else if (seen.unknown) out.unknown = true;
      else out.hashes.set(url, seen.hash);
    }
    return out;
  };
}

/** The question already in the shared bank that is this one exactly, or null. */
async function findSharedCopy(db, row, identity, readPictures) {
  if (!identity) return null;
  const candidates = new Map();
  const add = (d) => {
    if (d.exists && d.id !== row.id && d.get("masterEligible") === true) candidates.set(d.id, {data: d.get("data"), source: d.get("source")});
  };
  if (row.duplicateOf) add(await db.collection("questionBank").doc(row.duplicateOf).get());
  if (row.fingerprint) {
    const same = await db.collection("questionBank")
      .where("fingerprint", "==", row.fingerprint).where("masterEligible", "==", true)
      .select("masterEligible", "data", "source").limit(SAME_WORDS_LIMIT).get();
    same.docs.forEach(add);
  }
  for (const [id, {data, source}] of candidates) {
    const other = safeParseJson(data);
    if (!core.knowsShared(other, source)) continue;
    const pictures = await readPictures(other);
    if (pictures.missing || pictures.unknown) continue;
    if (core.questionIdentity(other, pictures.hashes) === identity) return id;
  }
  return null;
}

/** The shared question the checker said this one repeats, to show it beside. */
async function sharedLookalike(db, row, readPictures) {
  if (!row.duplicateOf) return null;
  const snap = await db.collection("questionBank").doc(row.duplicateOf).get();
  if (!snap.exists || snap.get("masterEligible") !== true) return null;
  const question = safeParseJson(snap.get("data"));
  if (!question) return null;
  const pictures = await readPictures(question);
  return pictures.missing || pictures.unknown || !core.knowsShared(question, snap.get("source")) ? null : {id: snap.id, question};
}

/**
 * Work out what happens to one question.
 * @returns {Promise<{outcome: string, reason?: string, original?: string, extra?: object}>}
 *   outcome: approve | merge | aside | wait (needs the AI, not now) | failed (the AI did not answer) | keep
 */
async function decide({db, row, readPictures, ai, serverTimestamp}) {
  const question = safeParseJson(row.data);
  const problem = core.problemWith(question);
  if (problem) return {outcome: "aside", reason: problem};
  // It may have lost a map or passage: neither shared nor put away by itself.
  if (!core.knowsShared(question, row.source)) return {outcome: "keep"};

  const pictures = await readPictures(question);
  if (pictures.missing) return {outcome: "aside", reason: "no_picture"};
  if (pictures.unknown) return {outcome: "keep"};

  const copy = await findSharedCopy(db, row, core.questionIdentity(question, pictures.hashes), readPictures);
  if (copy) return {outcome: "merge", original: copy};

  // A duplicate was never read by the checker, so it has no verdict yet.
  let verdict = row.reviewStatus === "duplicate" ? null : core.verdictOf(row.aiReview);
  let extra = {};
  if (!verdict) {
    if (core.attemptsOn(row) >= core.LIMITS.attempts) return {outcome: "keep"};
    if (!ai.left()) return {outcome: "wait"};
    const lookalike = await sharedLookalike(db, row, readPictures);
    const parsed = await ai.review({row, question, lookalike: lookalike && lookalike.question});
    verdict = parsed && core.verdictOf(parsed);
    if (!verdict) return {outcome: "failed"};
    const {aiReview} = buildAiReviewUpdate(parsed, {
      hasTopic: Boolean(String(row.topic || "").trim()), serverTimestamp,
    });
    extra = {aiReview};
    if (lookalike && parsed.sameAsOther === true) return {outcome: "merge", original: lookalike.id, extra};
  }

  // A person decided this answer (questionBankAnswers): the checker's doubt about it is over.
  if (verdict === "approve" || (verdict === "doubt" && core.answerSettled(row))) return {outcome: "approve", extra};
  if (verdict === "rejected") return {outcome: "aside", reason: "rejected", extra};

  if (!core.canAskAgain(question)) return {outcome: "aside", reason: "doubt", extra};
  if (core.attemptsOn(row) >= core.LIMITS.attempts) return {outcome: "keep"};
  // Keep the first check when the second has to wait, so it is not paid for twice.
  const later = (outcome) => ({outcome, ...(extra.aiReview ? {note: {...extra, reviewStatus: "needs_admin"}} : {})});
  if (!ai.left()) return later("wait");
  const opinion = await ai.answerBlind({row, question});
  if (!opinion) return later("failed");
  return core.secondOpinionAgrees(question, opinion) ?
    {outcome: "approve", extra} : {outcome: "aside", reason: "doubt", extra};
}

/** Write, unless somebody changed the question since it was read. */
async function saveIfUnchanged(db, row, update) {
  const ref = db.collection("questionBank").doc(row.id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("reviewStatus") !== row.reviewStatus || snap.get("data") !== row.data) return false;
    tx.update(ref, update);
    return true;
  });
}

async function readPage(db, cursor, size) {
  let q = db.collection("questionBank").where("reviewStatus", "in", QUEUE).orderBy(FieldPath.documentId());
  if (cursor) q = q.startAfter(cursor);
  const snap = await q.select(...FIELDS).limit(size).get();
  return snap.docs.map((d) => ({...d.data(), id: d.id}));
}

/**
 * One run. Everything outside is passed in, so a plain-node test drives it.
 * @param {{db, bucket, review: Function, answerBlind: Function, getBudget: Function}} deps
 */
async function runQuestionSweep({
  db, bucket, review, answerBlind, getBudget, limits = core.LIMITS,
  now = () => Date.now(), serverTimestamp = () => FieldValue.serverTimestamp(),
}) {
  const controlRef = db.doc("agentControl/qix");
  const control = (await controlRef.get()).data() || {};
  if (control.paused === true || control.autoApprove !== true) return {ran: false};

  const started = now();
  const day = core.lusakaDay(started);
  const before = control.sweep || {};
  const today = before.day === day ? before.today || {} : {};
  const tally = {
    approved: Number(today.approved) || 0, merged: Number(today.merged) || 0,
    aside: Number(today.aside) || 0, ai: Number(today.ai) || 0,
  };

  const allowance = core.aiAllowance({usedToday: tally.ai, budget: await getBudget(), limits});
  let calls = allowance.calls;
  let failures = 0;
  const counted = (fn) => async (args) => {
    calls -= 1;
    tally.ai += 1;
    const answer = await fn(args).catch((err) => {
      console.warn("[qix sweep] check failed", {questionId: args.row.id, message: err && err.message});
      return null;
    });
    failures = answer ? 0 : failures + 1;
    return answer;
  };
  const ai = {
    left: () => calls > 0 && failures < limits.failuresInARow,
    review: counted(review),
    answerBlind: counted(answerBlind),
  };

  const readPictures = pictureReader(bucket);
  let rows = await readPage(db, before.cursor || null, limits.rowsPerRun);
  // At the end of the list: start again from the top for what had to wait.
  if (!rows.length && before.cursor) rows = await readPage(db, null, limits.rowsPerRun);

  let cursor = rows.length === limits.rowsPerRun ? rows[rows.length - 1].id : null;
  let looked = 0;
  for (const row of rows) {
    if (now() - started > limits.runMs) {
      cursor = looked ? rows[looked - 1].id : before.cursor || null;
      break;
    }
    looked += 1;
    if (isHiddenFromBank(row)) continue;
    try {
      const d = await decide({db, row, readPictures, ai, serverTimestamp});
      if (d.outcome === "approve" || d.outcome === "merge" || d.outcome === "aside") {
        const update = {...(d.extra || {}), ...core.outcomeUpdate(d.outcome, {...d, serverTimestamp})};
        if (await saveIfUnchanged(db, row, update)) {
          tally[{approve: "approved", merge: "merged", aside: "aside"}[d.outcome]] += 1;
        }
      } else if (d.outcome === "failed") {
        await saveIfUnchanged(db, row, {
          ...(d.note || {}), autoReview: {attempts: core.attemptsOn(row) + 1, version: row.version || 1},
        });
      } else if (d.note) {
        await saveIfUnchanged(db, row, d.note);
      }
    } catch (err) {
      // One bad question must not stop the rest. It is still on the list.
      console.error("[qix sweep] question skipped", {questionId: row.id, message: err && err.message});
    }
  }

  const waiting = (await db.collection("questionBank").where("reviewStatus", "in", QUEUE).count().get()).data().count;
  const held = allowance.held || (failures >= limits.failuresInARow ? "ai_down" : null);
  const sweep = {lastRunAt: serverTimestamp(), cursor, day, today: tally, waiting, held};
  await controlRef.set({sweep}, {merge: true});
  return {ran: true, looked, ...sweep};
}

const SWEEP_OPTS = {
  maxInstances: 1,
  schedule: "every 30 minutes",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 540,
  memory: "512MiB",
};

function createQuestionReviewSweep(anthropicApiKeySecret) {
  // Here, not at the top: CI runs the test without the functions packages.
  const {onSchedule} = require("firebase-functions/v2/scheduler");
  return onSchedule({...SWEEP_OPTS, secrets: [anthropicApiKeySecret]}, async () => {
    const {askReviewer, askBlind} = require("./questionReview");
    const {getBudgetStatus} = require("../aiCostTracking");
    const db = getFirestore();
    const apiKey = anthropicApiKeySecret.value();
    const result = await runQuestionSweep({
      db,
      bucket: getStorage().bucket(),
      getBudget: getBudgetStatus,
      review: ({row, question, lookalike}) => askReviewer({apiKey, questionId: row.id, question, docData: row, lookalike}),
      answerBlind: ({row, question}) => askBlind({apiKey, question, docData: row}),
    });
    // Stamped when it had nothing to do as well: this proves the timetable, not the work.
    await db.doc(HEARTBEAT).set({checkedAt: new Date().toISOString(), ran: result.ran}, {merge: true});
    if (result.ran) {
      console.log(JSON.stringify({evt: "qix.sweep", looked: result.looked, ...result.today, waiting: result.waiting, held: result.held}));
    }
  });
}

module.exports = {createQuestionReviewSweep, runQuestionSweep};
