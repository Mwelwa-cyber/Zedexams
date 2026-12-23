/**
 * functions/dailyExamGradingFns.js
 *
 * Server-authoritative Daily Exam endpoints. These exist so the answer key
 * never reaches a learner who is mid-exam, and so the score is computed by
 * a trusted server rather than the browser:
 *
 *   getExamQuestions  — returns the exam's questions. Answer-key fields are
 *                       stripped UNLESS the caller already has a submitted
 *                       attempt (then the corrections/review screen needs
 *                       them). Reads via the admin SDK so the questions
 *                       subcollection can stay closed to clients in rules.
 *   submitDailyExam   — grades the attempt server-side, writes the score +
 *                       submitted state + lock flip. Idempotent: a second
 *                       call on an already-submitted attempt is a no-op.
 *
 * Practice quizzes are deliberately NOT touched — practice mode shows
 * answers live by design and keeps its existing client flow.
 */

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("./authGuard");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {gradeAttempt, stripAnswerKey} = require("./grading/dailyExamGrading");
const {getUserRole} = require("./aiService");

// Matches the region of every other Cloud Function in this project
// (functions/index.js, functions/tts.js) — not a new function group.
const REGION = "us-central1";

// This module performs NO Anthropic / AI work, so it intentionally does
// not wire functions/usageMeter.js — there is nothing to meter here.

// Re-apply the questions read policy from firestore.rules. Callable
// invocations use the admin SDK, which bypasses security rules, so
// without this any signed-in user who knows a quiz id could pull another
// teacher's unpublished draft (or, via a self-created attempt fed to
// submitDailyExam, its full answer key). Mirror the rule exactly:
//   - admin                         → allowed (moderation)
//   - quiz owner (createdBy == uid)  → allowed (owner preview)
//   - everyone else                 → only a PUBLISHED daily_exam
// This server path is daily-exam only by design; practice quizzes keep
// their existing client flow and are never served from here.
// getUserRole reads Firestore and may reject; that rejection is left
// uncaught ON PURPOSE — an authz gate must fail closed, so a role-lookup
// error aborts the call rather than falling through to access.
async function assertExamAccess(uid, quizData) {
  const role = await getUserRole(uid);
  if (role === "admin") return;
  if (quizData.createdBy === uid) return;
  if (quizData.isPublished === true && (quizData.quizType || "") === "daily_exam") {
    return;
  }
  throw new HttpsError(
    "permission-denied",
    "You don't have access to this exam.",
  );
}

// Signed-in + email-verified (shared guard; see authGuard.js).
function requireAuth(request) {
  return assertVerifiedAuth(request);
}

function asString(v, max) {
  return typeof v === "string" ? v.slice(0, max) : "";
}

// Defensive sanitiser for the learner-submitted answer map. Mirrors the
// bounds in src/shared/schemas/attempt.js (answersMap) so a hostile client can't
// bloat the attempt doc or smuggle weird shapes server-side.
function sanitizeAnswers(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  let count = 0;
  for (const key of Object.keys(raw)) {
    if (count >= 2000) break;
    if (typeof key !== "string" || key.length < 1 || key.length > 200) continue;
    const v = raw[key];
    if (typeof v === "string") {
      out[key] = v.slice(0, 50_000);
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      out[key] = v;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      // text answers: { given, correct }; hotspot: { x, y }. Keep a small
      // shallow projection only.
      const o = {};
      if ("correct" in v) o.correct = v.correct === true;
      if ("given" in v && typeof v.given === "string") o.given = v.given.slice(0, 50_000);
      if ("x" in v && Number.isFinite(Number(v.x))) o.x = Number(v.x);
      if ("y" in v && Number.isFinite(Number(v.y))) o.y = Number(v.y);
      out[key] = o;
    }
    count += 1;
  }
  return out;
}

async function loadQuestions(db, examId) {
  const qSnap = await db
    .collection("quizzes").doc(examId)
    .collection("questions").orderBy("order", "asc").get();
  return qSnap.docs.map((d) => ({id: d.id, ...d.data()}));
}

exports.getExamQuestions = onCall(
  {region: REGION, timeoutSeconds: 20},
  async (request) => {
    const uid = await requireAuth(request);
    const examId = asString(request.data?.examId, 200);
    const attemptId = asString(request.data?.attemptId, 200);
    if (!examId) {
      throw new HttpsError("invalid-argument", "examId is required.");
    }

    const db = getFirestore();
    const quizSnap = await db.collection("quizzes").doc(examId).get();
    if (!quizSnap.exists) {
      throw new HttpsError("not-found", "Exam not found.");
    }

    // Full (with answer keys) only when the caller already submitted THIS
    // exam attempt — the corrections screen. Otherwise strip the keys.
    let includeAnswerKey = false;
    if (attemptId) {
      const aSnap = await db.collection("exam_attempts").doc(attemptId).get();
      if (aSnap.exists) {
        const a = aSnap.data();
        if (a.userId === uid && a.examId === examId && a.status === "submitted") {
          includeAnswerKey = true;
        }
      }
    }
    // The caller's own submitted attempt is itself the access: only
    // submitDailyExam can write one, and it checks access first. The exam's
    // quizType cannot decide it, because every past daily exam has since been
    // demoted from "daily_exam" and the corrections screen would be refused.
    if (!includeAnswerKey) await assertExamAccess(uid, quizSnap.data());

    const questions = await loadQuestions(db, examId);
    return {
      questions: includeAnswerKey ? questions : questions.map(stripAnswerKey),
      answerKeyIncluded: includeAnswerKey,
    };
  },
);

exports.submitDailyExam = onCall(
  {region: REGION, timeoutSeconds: 30},
  async (request) => {
    const uid = await requireAuth(request);
    const attemptId = asString(request.data?.attemptId, 200);
    if (!attemptId) {
      throw new HttpsError("invalid-argument", "attemptId is required.");
    }
    const answers = sanitizeAnswers(request.data?.answers);

    const db = getFirestore();
    const attemptRef = db.collection("exam_attempts").doc(attemptId);

    const preSnap = await attemptRef.get();
    if (!preSnap.exists) {
      throw new HttpsError("not-found", "Attempt not found.");
    }
    const pre = preSnap.data();
    if (pre.userId !== uid) {
      throw new HttpsError("permission-denied", "This is not your attempt.");
    }
    if (pre.status === "submitted") {
      return {alreadySubmitted: true, attemptId};
    }

    // Block grading an attempt fabricated against a quiz the caller can't
    // access (unpublished draft / another teacher's quiz). Without this an
    // attacker could create their own exam_attempt pointing at any quiz id
    // and have the server grade — and via getExamQuestions leak — it.
    const quizSnap = await db.collection("quizzes").doc(pre.examId).get();
    if (!quizSnap.exists) {
      throw new HttpsError("not-found", "Exam not found.");
    }
    const quizData = quizSnap.data();
    await assertExamAccess(uid, quizData);

    const questions = await loadQuestions(db, pre.examId);

    const graded = await db.runTransaction(async (tx) => {
      const snap = await tx.get(attemptRef);
      if (!snap.exists) {
        throw new HttpsError("not-found", "Attempt not found.");
      }
      const attempt = snap.data();
      if (attempt.userId !== uid) {
        throw new HttpsError("permission-denied", "This is not your attempt.");
      }
      // Lost the race to a concurrent submit (double-tap / timer + tap).
      if (attempt.status === "submitted") return null;

      const startedAtMs = attempt.startedAt?.toMillis?.() ?? null;
      // Deadline for the timeTaken cap, derived entirely from server-side
      // values: startedAt is a serverTimestamp and durationMinutes comes
      // from the quiz doc. attempt.endTime is NOT used here — it was
      // computed from the learner's browser clock at startExam, so a
      // skewed device clock would distort the recorded time. The 30-min
      // fallback mirrors startExam's `durationMinutes || 30`.
      const durationMinutes =
        Number.isFinite(Number(quizData.durationMinutes)) && Number(quizData.durationMinutes) > 0 ?
          Number(quizData.durationMinutes) :
          30;
      const endTimeMs = Number.isFinite(startedAtMs) ?
        startedAtMs + durationMinutes * 60_000 :
        null;
      const result = gradeAttempt({
        attempt: {
          totalMarks: attempt.totalMarks || 0,
          totalQuestions: attempt.totalQuestions || 0,
          startedAtMs,
          endTimeMs,
        },
        questions,
        answers,
        nowMs: Date.now(),
      });

      // Privacy split: the top-level attempt doc is readable by any signed-in
      // user (it powers the daily leaderboard + activity feeds, which need
      // score/percentage/name). So it must carry ONLY leaderboard-safe fields.
      // The learner's raw `answers` (a top scorer's answers ARE the daily
      // answer key) and their personal analytics live in an owner-only
      // subcollection instead. See exam_attempts/private/{docId} in
      // firestore.rules and getExamAttempt() which re-merges them for the owner.
      const {
        topicBreakdown, strengths, weaknesses, performanceLevel, feedback,
        ...publicResult
      } = result;

      tx.update(attemptRef, {
        status: "submitted",
        submittedAt: FieldValue.serverTimestamp(),
        ...publicResult, // score, totalMarks, totalQuestions, percentage, timeTakenSeconds
      });
      tx.set(
        attemptRef.collection("private").doc("detail"),
        {
          // userId lets the Firestore rule authorise the owner's read without
          // a get() on the parent doc.
          userId: uid,
          answers,
          topicBreakdown, strengths, weaknesses, performanceLevel, feedback,
          updatedAt: FieldValue.serverTimestamp(),
        },
        {merge: true},
      );
      return result;
    });

    // Concurrent submit already finished it — treat as idempotent success.
    if (graded === null) {
      return {alreadySubmitted: true, attemptId};
    }

    // Flip the daily lock so the learner can't re-sit today. Best-effort:
    // the score is already saved; a lock write failure must not 500 the
    // submit. Lock id mirrors examService.lockId(userId, subject) on the
    // day the attempt was created.
    // NOTE: a failed flip leaves the lock 'in_progress' → the learner
    // could re-sit (quota bypass). The console.error below is logged at
    // ERROR severity precisely so a Cloud Logging alert can page on it;
    // do not downgrade it to warn/info.
    try {
      const lockId = `${pre.userId}_${pre.subject}_${pre.attemptDate}`;
      await db.collection("daily_exam_locks").doc(lockId)
        .set({status: "submitted"}, {merge: true});
    } catch (e) {
      console.error("submitDailyExam lock flip failed:", attemptId, e);
    }

    return {alreadySubmitted: false, attemptId, ...graded};
  },
);
