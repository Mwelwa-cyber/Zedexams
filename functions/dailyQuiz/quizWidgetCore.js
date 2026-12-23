/**
 * functions/dailyQuiz/quizWidgetCore.js
 *
 * Pure rules for the Android "Question of the day" home screen widget
 * (android/.../QuizWidgets.java). No Firebase, so `node` tests it directly
 * (`test:quiz-widget-core`).
 *
 * ── What the widget is ───────────────────────────────────────────────
 *
 * It shows the learner's OWN Today's Quiz, one question at a time, and marks
 * a tap right there on the home screen: the same five questions, the same
 * once-a-day rule, the same 10 points on the same weekly board. Nothing is
 * marked on the phone. A tap is sent to `quizWidget`, which hands it to the
 * very handler the app's quiz page uses (answerDailyQuizQuestionHandler), so
 * the widget cannot score differently from Home and the answer key never
 * reaches the phone before the learner has committed to an answer.
 *
 * ── Why the widget has a key of its own ──────────────────────────────
 *
 * A widget runs while the app is closed, and the app's sign-in lives in the
 * web layer (capacitor.config.json: skipNativeAuth), so the native side has
 * no Firebase ID token to send. The app therefore asks `issueQuizWidgetKey`
 * for a random key once the learner has placed the widget, and hands it to
 * the widget. The server keeps only the key's SHA-256 (`quizWidgetKeys/
 * {hash}` → uid + expiry), so a leaked database row cannot be replayed. The
 * key can do exactly two things: read that learner's Today's Quiz and answer
 * it. Every call still passes the account check (suspended / deleted
 * accounts are refused), and the key expires on its own.
 */

const crypto = require("node:crypto");

/** 32 random bytes, base64url: 43 characters. */
const KEY_BYTES = 32;
const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
/** A key lives this long; the app replaces it well before (REISSUE_AFTER_DAYS). */
const KEY_LIFETIME_DAYS = 60;
/** The app asks for a fresh key once its current one is this old. */
const REISSUE_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The widget draws two rows of two: more answers than this go to the app. */
const MAX_WIDGET_OPTIONS = 4;
const MIN_WIDGET_OPTIONS = 2;
/**
 * Longer than this and the words would not fit the large widget's lines at
 * its usual size (3 lines of 15sp bold for the question, 2 half-width lines
 * of 13sp bold for an answer). A tap is final and scored, so a question must
 * never be answered from cut-off words. These are the server's limits for
 * every installed version; the widget also measures the words against its own
 * size on the phone (QuizWidgets.fits), which is what covers the small one.
 */
const MAX_QUESTION_CHARS = 85;
const MAX_OPTION_CHARS = 30;
/** The words shown beside "Answer in ZedExams", where nothing is answered. */
const MAX_SHOWN_CHARS = 220;
const MAX_EXPLANATION_CHARS = 220;

const COLLECTION = "quizWidgetKeys";

function newKey(randomBytes = crypto.randomBytes) {
  return randomBytes(KEY_BYTES).toString("base64url");
}

function isKeyShaped(key) {
  return typeof key === "string" && KEY_PATTERN.test(key);
}

/** The stored id for a key: its SHA-256, hex. The key itself is never stored. */
function hashKey(key) {
  return crypto.createHash("sha256").update(String(key), "utf8").digest("hex");
}

function expiryFor(nowMs) {
  return nowMs + KEY_LIFETIME_DAYS * DAY_MS;
}

/** The uid a stored key row stands for, or null when it is missing or expired. */
function keyOwner(row, nowMs) {
  if (!row || typeof row !== "object") return null;
  const uid = typeof row.uid === "string" ? row.uid : "";
  if (!uid) return null;
  const exp = row.expiresAt;
  const expMs = typeof exp === "number"
    ? exp
    : (exp && typeof exp.toMillis === "function" ? exp.toMillis() : NaN);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return null;
  return uid;
}

/** "Ab".."ab" trimmed to `max` characters with an ellipsis. */
function clip(text, max) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** A stored MCQ key as an option index, or null. Same reading as pastPaperPoolCore.keyIndex. */
function keyIndex(correctAnswer, optionCount) {
  if (correctAnswer === "" || correctAnswer === null || correctAnswer === undefined) return null;
  const n = Number(correctAnswer);
  if (!Number.isInteger(n) || n < 0 || n >= optionCount) return null;
  return n;
}

/**
 * One question as the widget draws it. `answerable` is false for anything
 * the widget cannot show whole — not multiple choice, more than four
 * answers, or words too long for its lines — and the widget then offers the
 * app for that question instead of a cut-off version of it.
 *
 * `plain` turns stored rich text (HTML, Tiptap) into words.
 */
function widgetQuestion(question, plain) {
  const q = question || {};
  const text = plain(q.text);
  const options = (Array.isArray(q.options) ? q.options : []).map((o) => plain(o));
  const answerable = String(q.type || "mcq") === "mcq"
    && options.length >= MIN_WIDGET_OPTIONS
    && options.length <= MAX_WIDGET_OPTIONS
    && options.every((o) => o.length > 0 && o.length <= MAX_OPTION_CHARS)
    && text.length > 0
    && text.length <= MAX_QUESTION_CHARS;
  return {
    id: String(q.id || ""),
    subject: clip(q.subject, 40),
    source: clip(q.source, 40),
    text: clip(text, MAX_SHOWN_CHARS),
    options: answerable ? options : [],
    answerable,
  };
}

/** One answered question: what was picked, whether it was right, and why. */
function widgetVerdict(row, options, plain) {
  const r = row || {};
  const count = Array.isArray(options) ? options.length : 0;
  const chosen = keyIndex(r.chosen, count || MAX_WIDGET_OPTIONS);
  return {
    questionId: String(r.questionId || ""),
    chosen,
    correct: Boolean(r.correct),
    correctIndex: keyIndex(r.correctAnswer, count || MAX_WIDGET_OPTIONS),
    explanation: clip(plain(r.explanation), MAX_EXPLANATION_CHARS),
    voided: Boolean(r.voided),
  };
}

function widgetResult(result) {
  if (!result) return null;
  return {
    credited: Number(result.credited) || 0,
    total: Number(result.total) || 0,
    points: Number(result.points) || 0,
    ranked: Boolean(result.ranked),
    finished: Boolean(result.submittedAt),
  };
}

/**
 * getTodaysQuiz's payload, cut down to what the widget draws: words only, no
 * ids beyond the questions', nothing about other learners.
 */
function widgetPayload(payload, plain) {
  const p = payload || {};
  const questions = (Array.isArray(p.questions) ? p.questions : []).map((q) => widgetQuestion(q, plain));
  const optionsById = new Map(questions.map((q) => [q.id, q.options]));
  const rows = Array.isArray(p.result?.perQuestion) ? p.result.perQuestion : [];
  return {
    date: String(p.date || ""),
    ranked: Boolean(p.ranked),
    questions,
    answered: rows.map((r) => widgetVerdict(r, optionsById.get(String(r.questionId)), plain)),
    result: widgetResult(p.result),
  };
}

/** answerDailyQuizQuestion's reply, cut down the same way. */
function widgetAnswer(res, options, plain) {
  const r = res || {};
  const verdict = widgetVerdict({
    questionId: r.questionId,
    chosen: r.chosen,
    correct: r.correct,
    correctAnswer: r.correctAnswer,
    explanation: r.explanation,
    voided: r.voided,
  }, options, plain);
  return {
    ...verdict,
    answeredCount: Number(r.answeredCount) || 0,
    total: Number(r.total) || 0,
    result: widgetResult(r.result),
  };
}

module.exports = {
  COLLECTION,
  KEY_LIFETIME_DAYS,
  REISSUE_AFTER_DAYS,
  MAX_WIDGET_OPTIONS,
  MAX_QUESTION_CHARS,
  MAX_OPTION_CHARS,
  newKey,
  isKeyShaped,
  hashKey,
  expiryFor,
  keyOwner,
  keyIndex,
  widgetQuestion,
  widgetPayload,
  widgetAnswer,
};
