/**
 * functions/dailyQuiz/quizWidgetFns.js
 *
 * The two callables behind the Android "Question of the day" widget. The
 * rules are in quizWidgetCore.js (pure, `test:quiz-widget-core`); this file
 * only reads and writes.
 *
 *   issueQuizWidgetKey  — the signed-in learner's APP asks for a widget key
 *                         (verified account required). Returns the key once;
 *                         only its SHA-256 is stored.
 *   quizWidget          — the WIDGET calls this with that key, with no
 *                         Firebase sign-in of its own:
 *                           { key, action: "today" }
 *                           { key, action: "answer", questionId, chosen, elapsedMs }
 *                         It runs the app's own Today's Quiz handlers as that
 *                         learner, so marking, points and the board are
 *                         exactly the ones Home uses.
 *
 * A learner keeps at most MAX_KEYS_PER_LEARNER live keys (one per phone);
 * issuing another retires the oldest, so repeated calls cannot pile rows up.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, Timestamp} = require("firebase-admin/firestore");
const {assertVerifiedAuth} = require("../authGuard");
const core = require("./quizWidgetCore");
const dailyQuizFns = require("./dailyQuizFns");

const OWNERS = "quizWidgetOwners";
const MAX_KEYS_PER_LEARNER = 3;

let plainTextFn = null;
/** Stored rich text (HTML, Tiptap) as words. The module is ESM, hence the import. */
async function plainText() {
  if (!plainTextFn) {
    const {toPlainText} = await import("../shared/text/richPlainText.js");
    plainTextFn = (value) => (value === null || value === undefined ? "" : toPlainText(value));
  }
  return plainTextFn;
}

exports.issueQuizWidgetKeyHandler = async (request) => {
  const uid = await assertVerifiedAuth(request);
  const db = getFirestore();
  const nowMs = Date.now();
  const key = core.newKey();
  const hash = core.hashKey(key);
  const expiresAtMs = core.expiryFor(nowMs);

  const ownerRef = db.collection(OWNERS).doc(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ownerRef);
    const kept = (Array.isArray(snap.exists ? snap.data()?.keys : null) ? snap.data().keys : [])
        .filter((k) => k && typeof k.hash === "string");
    const next = [...kept, {hash, at: nowMs}];
    const retired = next.length > MAX_KEYS_PER_LEARNER
      ? next.slice(0, next.length - MAX_KEYS_PER_LEARNER)
      : [];
    for (const old of retired) tx.delete(db.collection(core.COLLECTION).doc(old.hash));
    tx.set(db.collection(core.COLLECTION).doc(hash), {
      uid,
      createdAt: Timestamp.fromMillis(nowMs),
      expiresAt: Timestamp.fromMillis(expiresAtMs),
    });
    tx.set(ownerRef, {keys: next.slice(-MAX_KEYS_PER_LEARNER), updatedAt: Timestamp.fromMillis(nowMs)});
  });

  return {key, expiresAt: expiresAtMs, reissueAfterDays: core.REISSUE_AFTER_DAYS};
};

/** The learner a widget key stands for, or an `unauthenticated` refusal the widget understands. */
async function widgetLearner(db, key) {
  const refuse = () => new HttpsError(
      "unauthenticated",
      "Open ZedExams to set up the widget again.",
      {reason: "widget-key"},
  );
  if (!core.isKeyShaped(key)) throw refuse();
  const snap = await db.collection(core.COLLECTION).doc(core.hashKey(key)).get();
  const uid = core.keyOwner(snap.exists ? snap.data() : null, Date.now());
  if (!uid) throw refuse();
  return uid;
}

exports.quizWidgetHandler = async (request) => {
  const db = getFirestore();
  const data = request.data || {};
  const uid = await widgetLearner(db, data.key);
  // The app's handlers read the caller from request.auth. A key carries no
  // email claim, so the email check passes here exactly as it does for any
  // account without an email; the key was only ever issued to a verified
  // account, and the account check (suspended, deleted) still runs inside.
  const auth = {uid, token: {}};
  const plain = await plainText();

  if (data.action === "today") {
    const payload = await dailyQuizFns.getTodaysQuizHandler({auth, data: {}});
    return {quiz: core.widgetPayload(payload, plain)};
  }

  if (data.action === "answer") {
    const questionId = String(data.questionId || "");
    const chosen = Number(data.chosen);
    if (!questionId || !Number.isInteger(chosen) || chosen < 0 || chosen >= core.MAX_WIDGET_OPTIONS) {
      throw new HttpsError("invalid-argument", "An answer needs a question and one of its options.");
    }
    const res = await dailyQuizFns.answerDailyQuizQuestionHandler({
      auth,
      data: {questionId, chosen, elapsedMs: Number(data.elapsedMs) || 0},
    });
    return {answer: core.widgetAnswer({...res, chosen: res.chosen ?? chosen}, null, plain)};
  }

  throw new HttpsError("invalid-argument", "Unknown widget action.");
};
