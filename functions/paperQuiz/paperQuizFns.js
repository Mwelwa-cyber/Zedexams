"use strict";

/**
 * §5 — the server rules that make exam mode honest.
 *
 *   startAttempt(paperId, mode)   → questions, stripped for exam; the clock
 *   patchAttempt(attemptId, …)    → answers persist AS THEY ARE GIVEN (§1)
 *   submitAttempt(attemptId, …)   → the server marks; the client never does
 *   abandonAttempt(attemptId)     → the ONE thing that ends an exam early
 *
 * ── What the client is trusted with, exactly ─────────────────────────────
 *
 * The chosen option index, a flag list, and which paper. Nothing else is read
 * from any payload: not the score, not the correctness, not the elapsed time,
 * not the status, not `unverifiedTiming` beyond the one bit §5.5 defines. The
 * uid comes from `request.auth`, the grade and the entitlement are re-read
 * server-side, the clock is the server's. `paperQuizFns.test.js` pins that as
 * a list of fields the handlers must never grow, because "we ignore it" is a
 * claim about absence and absence is what a later refactor quietly reverses.
 *
 * ── The residual, stated rather than implied ─────────────────────────────
 *
 * A published past-paper quiz's questions are PUBLICLY READABLE by
 * `firestore.rules` (the `publicAccess && isPublished` arm), because the
 * anonymous free preview and the SEO archive depend on it. So stripping the
 * key here stops the APP showing an answer early; it does not stop a
 * determined learner reading the collection directly. That is the same threat
 * model the rules already accept for every practice quiz ("practice quizzes
 * still grade client-side by design"), and it is worth being exact about what
 * the strip does buy: the CLOCK, the RECORD and the SCORE are the server's,
 * and those are what a result has to be trustworthy about. Closing the gap
 * properly means closing the public read arm, which costs the anonymous
 * preview — a product decision, not a patch.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");

const {assertVerifiedAuth} = require("../authGuard");
const core = require("./paperQuizCore");

const ATTEMPTS = "paperQuizAttempts";
const PROGRESS = "practiceProgress";
const TOPIC_STATS = "learnerTopicStats";

/** The shared rules. ESM, so imported inside the async handler (never top-level). */
async function shared() {
  const [marking, gate, spec, stimulus] = await Promise.all([
    import("../shared/paperQuiz/marking.js"),
    import("../shared/paperQuiz/explanationGate.js"),
    import("../shared/paperQuiz/examSpec.js"),
    import("../shared/paperQuiz/stimulus.js"),
  ]);
  return {marking, gate, spec, stimulus};
}

function db() {
  return getFirestore();
}

/** The paper, or a refusal a learner can read. */
async function loadPaper(paperId) {
  if (!paperId || typeof paperId !== "string") {
    throw new HttpsError("invalid-argument", "Which paper?");
  }
  const snap = await db().collection("pastPapers").doc(paperId).get();
  if (!snap.exists) throw new HttpsError("not-found", "We could not find that paper.");
  const paper = {id: snap.id, ...snap.data()};
  if (paper.status !== "published") {
    throw new HttpsError("failed-precondition", "That paper is not available yet.");
  }
  return paper;
}

/** The paper's linked quiz and its questions, in paper order. */
async function loadQuestions(paper) {
  const quizId = paper.quizId;
  if (!quizId) {
    throw new HttpsError("failed-precondition", "This paper's quiz is still being prepared.");
  }
  const snap = await db()
      .collection("quizzes").doc(quizId)
      .collection("questions").orderBy("order", "asc").get();
  const questions = snap.docs.map((d) => ({id: d.id, ...d.data()}));
  if (questions.length === 0) {
    throw new HttpsError("failed-precondition", "This paper's quiz has no questions yet.");
  }
  return {quizId, questions};
}

/**
 * The quiz's shared stimuli (maps, diagrams, comprehension passages), keyed by
 * passage id. A question inside one carries only a `passageId`; the map image
 * itself lives on `quizzes/{id}.passages[]`, so a payload built from the
 * questions subcollection alone shows the questions and never the map.
 * Best-effort: a failed read yields no stimuli rather than blocking the paper.
 */
async function loadPassages(quizId) {
  try {
    const snap = await db().collection("quizzes").doc(quizId).get();
    const list = snap.exists && Array.isArray(snap.data().passages) ? snap.data().passages : [];
    const byId = new Map();
    list.forEach((p) => {
      if (p && typeof p === "object" && p.id) byId.set(String(p.id), p);
    });
    return byId;
  } catch (err) {
    console.warn("[paperQuiz] could not read quiz passages", quizId, err?.message || err);
    return new Map();
  }
}

// The learner-safe stimulus copy and how it attaches live in
// ../shared/paperQuiz/stimulus.js, shared with the browser's own fallback.

/**
 * May this learner sit the paper as an exam?
 *
 * Re-derived here from the learner's own profile — never read from the
 * payload. The client's copy of this rule (`quiz/lib/examAccess.js`) keeps the
 * cover's Exam card honest; this one is the control, because the other runs on
 * the learner's device.
 */
async function assertMayStart(uid, paper, mode, questionCount) {
  if (mode !== "exam") return;
  const profileSnap = await db().collection("users").doc(uid).get();
  const profile = profileSnap.exists ? profileSnap.data() : {};
  if (hasEntitlement(profile)) return;
  // A paper whose free set covers all of it is sittable by everybody — the
  // case that keeps a short or demo paper from being gated by a rule aimed at
  // long ones.
  //
  // Read off the paper directly rather than through the browser's
  // `services/entitlements/freeSet.js`: `firebase deploy` uploads only the
  // `functions/` directory, so anything this file reaches for in `src/` exists
  // on a developer's machine and is ABSENT at runtime — an import that throws
  // on the first real call and passes every local check. A paper declaring no
  // free set falls through to the refusal below, which is the safe direction:
  // it offers practice rather than opening an exam.
  const declared = Number(paper?.freeSet?.toQuestion);
  if (Number.isFinite(declared) && declared >= questionCount) return;
  throw new HttpsError(
      "permission-denied",
      "Exam mode covers the whole paper. Practise the free section for now — your marks and answers are free either way.",
  );
}

// The entitlement rule lives in paperQuizCore.js (pure, node-tested); see
// hasEntitlement there for why it reads exactly these fields.
const {hasEntitlement} = core;

// ── startAttempt ─────────────────────────────────────────────────────────

/**
 * Begin — or, far more often than anyone expects, RESUME — an attempt.
 *
 * §1: "A refresh, a reload, a crash, a battery death, a phone call, a rotate,
 * a low-memory webview restart, an accidental pull-to-refresh — none of these
 * end an attempt." Every one of them reaches the server as this call, and
 * `core.decideStart` is what turns them all into a resume.
 */
exports.startAttemptHandler = async (request) => {
  const uid = await assertVerifiedAuth(request);
  const {marking, gate, spec, stimulus} = await shared();
  const paperId = String(request.data?.paperId || "");
  const mode = request.data?.mode === "practice" ? "practice" : "exam";
  const strictForward = request.data?.strictForward === true;
  const clientVersion = String(request.data?.clientVersion || "").slice(0, 40);

  const paper = await loadPaper(paperId);
  const {quizId, questions} = await loadQuestions(paper);
  await assertMayStart(uid, paper, mode, questions.length);

  // The paper's own length — the SAME resolution the cover ran in the browser
  // (functions/shared/paperQuiz/examSpec.js), so the clock this call stamps is
  // the number the learner was shown before they tapped Start.
  const examSpec = spec.resolveExamSpec({paper, questions});

  const nowMs = Date.now();
  const store = db();

  // The live attempt for this learner + paper, if there is one. Ordered by
  // start so a learner with a history gets the LATEST, which is the only one
  // that can still be running.
  const liveSnap = await store.collection(ATTEMPTS)
      .where("learnerId", "==", uid)
      .where("paperId", "==", paperId)
      .where("status", "==", core.ATTEMPT_STATUS.IN_PROGRESS)
      .orderBy("startedAtMs", "desc")
      .limit(1)
      .get();
  const existing = liveSnap.empty
    ? null
    : {attemptId: liveSnap.docs[0].id, ...liveSnap.docs[0].data()};

  const decision = core.decideStart({existing, nowMs, mode});

  // An attempt whose window passed with no submission is finalised on what it
  // holds. Never deleted (that loses real answers) and never left running
  // (that blocks the paper for good).
  if (decision.action === "expire" || decision.action === "finalize_other") {
    await finalizeStale(decision.finalize, nowMs, decision.action, {questions, marking, paper});
  }

  let attempt;
  let attemptId;
  if (decision.action === "resume") {
    attempt = decision.attempt;
    attemptId = attempt.attemptId;
  } else {
    attemptId = core.attemptDocId({uid, paperId, startedAtMs: nowMs});
    attempt = core.buildAttempt({
      uid,
      paperId,
      quizId,
      mode,
      nowMs,
      durationMinutes: examSpec.durationMinutes,
      questionCount: questions.length,
      strictForward,
      // §5.5 — the client tells us it started offline; nothing else about the
      // clock is taken from it, and a flagged attempt never reaches a
      // leaderboard.
      unverifiedTiming: request.data?.unverifiedTiming === true,
      clientVersion,
    });
    if (mode === "practice") {
      attempt.answers = await unfinishedPracticeAnswers(uid, paperId, questions);
    }
    await store.collection(ATTEMPTS).doc(attemptId).set({
      ...attempt,
      startedAt: FieldValue.serverTimestamp(),
    });
  }

  // §5.1 / §5.4. The exam gets the key stripped; practice gets the whole
  // question because it reveals on tap and works offline. BOTH pass the
  // explanation gate, so an unapproved draft never travels either way.
  const stimulated = stimulus.attachStimuli(questions, await loadPassages(quizId));
  const payload = mode === "exam"
    ? stimulated.map((q) => gate.applyExplanationGate(marking.stripForExam(q)))
    : stimulated.map((q) => marking.forPractice(q));

  return {
    attempt: core.attemptSummary({...attempt, attemptId}, {serverNowMs: nowMs}),
    resumed: decision.action === "resume" || Object.keys(attempt.answers || {}).length > 0,
    paper: {
      id: paper.id,
      title: paper.title || "",
      subject: paper.subject || "",
      grade: paper.grade ?? null,
      year: paper.year ?? null,
      source: paper.source || "",
      durationMinutes: examSpec.durationMinutes,
      // How that number was arrived at, so a resumed runner can say "About"
      // exactly where the cover did rather than promising an estimate is fact.
      durationSource: examSpec.durationSource,
      durationExact: examSpec.exact,
      sections: Array.isArray(paper.sections) ? paper.sections : [],
    },
    questions: payload,
  };
};

/**
 * The answers of the practice run this learner left unfinished on this paper
 * (core.practiceSeedAnswers says which count). A failed read gives a blank run
 * rather than stopping the learner from practising.
 */
async function unfinishedPracticeAnswers(uid, paperId, questions) {
  try {
    const snap = await db().collection(PROGRESS).doc(core.practiceProgressId(uid, paperId)).get();
    return core.practiceSeedAnswers({
      progress: snap.exists ? snap.data() : null,
      questionIds: questions.map((q) => q.id),
    });
  } catch (err) {
    console.warn("[paperQuiz] could not read practice progress", paperId, err?.message || err);
    return {};
  }
}

/** The per-topic marks and paper details a marked exam is stored with. */
function examFields(rows, paper, marking) {
  return core.examResultFields({paper, topicUpdates: marking.topicStatUpdates(rows)});
}

/**
 * Finalise an attempt the learner never came back to.
 *
 * An exam whose clock ran out is marked on the answers it holds
 * (`core.staleFinalizeUpdate`), so a learner who was shown "Time is up!" keeps
 * that result in their history and best score. The attempt is on the same
 * paper as this start (the lookup is by paper), so the questions already
 * loaded are the right ones to mark against.
 */
async function finalizeStale(attempt, nowMs, action, {questions, marking, paper} = {}) {
  if (!attempt?.attemptId) return;
  let marked = null;
  try {
    const ref = db().collection(ATTEMPTS).doc(attempt.attemptId);
    // Read again inside the transaction: a late hand-in or a second start may
    // have closed this attempt since the lookup, and only the call that closes
    // it may count its topics.
    marked = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const live = snap.exists ? snap.data() : null;
      if (live?.status !== core.ATTEMPT_STATUS.IN_PROGRESS) return null;
      let result = null;
      if (action === "expire" && live.mode === "exam" && marking && Array.isArray(questions)) {
        const answers = marking.pruneAnswers(live.answers || {}, questions);
        // An exam opened and left holds nothing to mark. Marking it would give
        // the learner a 0% they never earned and count every question wrong in
        // its topic.
        if (Object.keys(answers).length > 0) {
          result = marking.markSubmission({questions, answers});
        }
      }
      tx.update(ref, {
        ...core.staleFinalizeUpdate({
          attempt: live, action, nowMs, marked: result,
          resultFields: result ? examFields(result.rows, paper, marking) : null,
        }),
        submittedAt: FieldValue.serverTimestamp(),
      });
      return result;
    });
  } catch (err) {
    // A failure here must not stop the learner starting. The stale attempt
    // stays `in_progress` and the next start finalises it again.
    console.warn("[paperQuiz] could not finalise stale attempt", attempt.attemptId, err?.message || err);
    return;
  }
  // Topic mastery counts a timed-out exam like a late hand-in (§4.3). Never
  // the leaderboard: an expired attempt is not a full go.
  if (marked) {
    await applyTopicStats(attempt.learnerId, marked.rows, {
      subject: paper?.subject || "",
      grade: paper?.grade ?? null,
      marking,
    });
  }
}

// ── patchAttempt ─────────────────────────────────────────────────────────

/**
 * Persist answers and flags as they are given (§1).
 *
 * "Never batched in memory until submit, because memory is exactly what a
 * reload destroys." Debounced on the client; idempotent here.
 *
 * A patch that arrives after the paper closed is ACCEPTED into the document
 * but changes no status — the learner may genuinely have tapped an option a
 * second before the clock ran out on a slow connection, and refusing it loses
 * a mark they earned. What it cannot do is reopen a submitted attempt.
 */
exports.patchAttemptHandler = async (request) => {
  const uid = await assertVerifiedAuth(request);
  const attemptId = String(request.data?.attemptId || "");
  if (!attemptId) throw new HttpsError("invalid-argument", "Which attempt?");

  const ref = db().collection(ATTEMPTS).doc(attemptId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "That attempt is not there.");
  const attempt = snap.data();
  if (attempt.learnerId !== uid) throw new HttpsError("permission-denied", "Not your attempt.");
  if (attempt.status !== core.ATTEMPT_STATUS.IN_PROGRESS) {
    // Already finished. Reported as a success with `accepted: false` rather
    // than an error: a debounced patch racing the submit button is ordinary,
    // and an error toast for it would fire on a perfectly normal submission.
    return {accepted: false, status: attempt.status};
  }

  const {questions} = await loadQuestions(await loadPaper(attempt.paperId));
  const questionIds = questions.map((q) => q.id);

  const answers = core.sanitizeAnswerPatch(request.data?.answers, {questionIds});
  const update = {updatedAt: FieldValue.serverTimestamp()};
  Object.keys(answers).forEach((qid) => {
    // Dot-path writes, so two patches for different questions cannot clobber
    // each other — which is what a whole-map write would do the moment the
    // debounce fires twice from two components.
    update[`answers.${qid}`] = answers[qid] === null
      ? FieldValue.delete()
      : answers[qid];
  });
  if (Array.isArray(request.data?.flags)) {
    update.flags = core.sanitizeFlags(request.data.flags, {questionIds});
  }
  await ref.update(update);
  return {accepted: true, status: attempt.status};
};

// ── submitAttempt ────────────────────────────────────────────────────────

/**
 * Mark the paper. The client never does (§5.2).
 *
 * Returns the FULL marked paper with explanations — which is the moment the
 * answers stop being secret, because the learner has finished. Everything
 * still passes the explanation gate: finishing an exam does not approve a
 * draft.
 */
exports.submitAttemptHandler = async (request) => {
  const uid = await assertVerifiedAuth(request);
  const {marking, gate, stimulus} = await shared();
  const attemptId = String(request.data?.attemptId || "");
  if (!attemptId) throw new HttpsError("invalid-argument", "Which attempt?");

  const store = db();
  const ref = store.collection(ATTEMPTS).doc(attemptId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "That attempt is not there.");
  const attempt = snap.data();
  if (attempt.learnerId !== uid) throw new HttpsError("permission-denied", "Not your attempt.");

  const paper = await loadPaper(attempt.paperId);
  const {quizId, questions} = await loadQuestions(paper);
  // The review shows each question's passage/map again, so the marked paper
  // carries the same stimulus the start call did. Display only: marking reads
  // the stored questions, which never hold one.
  const passages = await loadPassages(quizId);

  // Already submitted: return the recorded result rather than re-marking. A
  // learner who double-taps submit, or whose phone retried the call on a flaky
  // connection, must not get a second — possibly different — verdict.
  if (attempt.status !== core.ATTEMPT_STATUS.IN_PROGRESS) {
    return buildResult({attempt, questions, gate, marking, attemptId, stimulus, passages});
  }

  const nowMs = Date.now();
  const lastAnswers = core.sanitizeAnswerPatch(
      request.data?.answers, {questionIds: questions.map((q) => q.id)});
  // The status is checked again and the result written in ONE transaction. Two
  // hand-ins at the same moment both pass the check above; only the one that
  // closes the attempt here goes on to count topics and board points.
  const closed = await store.runTransaction(async (tx) => {
    const freshSnap = await tx.get(ref);
    if (!freshSnap.exists) throw new HttpsError("not-found", "That attempt is not there.");
    const live = freshSnap.data();
    if (live.status !== core.ATTEMPT_STATUS.IN_PROGRESS) return {live, update: null, marked: null};

    // The stored answers are the authority; a `answers` payload is merged over
    // them so a final tap that never made it through `patchAttempt` still
    // counts. Both are pruned to this paper's questions.
    const answers = marking.pruneAnswers({...(live.answers || {}), ...lastAnswers}, questions);
    const marked = marking.markSubmission({questions, answers});
    const status = marking.submissionStatus({
      expiresAtMs: live.expiresAtMs,
      receivedAtMs: nowMs,
    });
    const update = {
      status: live.mode === "exam" ? status : core.ATTEMPT_STATUS.SUBMITTED,
      answers,
      submittedAtMs: nowMs,
      submittedAt: FieldValue.serverTimestamp(),
      timeUsedSec: core.timeUsedSeconds(live, nowMs),
      score: {right: marked.right, total: marked.total, percent: marked.percent},
      bySection: marked.bySection,
      weakTopics: marked.weakTopics,
      // Practice is never a result, so it carries none of these.
      ...(live.mode === "exam" ? examFields(marked.rows, paper, marking) : {}),
    };
    tx.update(ref, update);
    return {live, update, marked};
  });
  if (!closed.update) {
    return buildResult({attempt: closed.live, questions, gate, marking, attemptId, stimulus, passages});
  }
  const {live, update, marked} = closed;

  // §4.3 — topic mastery, incremented by BOTH modes. This is what makes the
  // app intelligent across papers rather than clever inside one.
  await applyTopicStats(uid, marked.rows, {
    subject: paper.subject || "",
    grade: paper.grade ?? null,
    marking,
  });

  // The past papers weekly board (Z-Study, 2026-12): a learner's FIRST
  // on-time exam attempt at a paper earns 20 points plus 1 per percent. Best
  // effort, like the topic stats above — the paper is already submitted, and
  // the board is a view of it. Required lazily so the plain-node tests of
  // this file need nothing new.
  let boardNote = null;
  let boardPoints = null;
  try {
    const {boardPaperAttempt} = require("../papersLeaderboard/rollup");
    const board = await boardPaperAttempt({db: store, attempt: {...live, ...update}, attemptId});
    boardNote = core.boardNoteFor(board);
    boardPoints = core.boardPointsFor(board);
  } catch (err) {
    console.error("[paperQuiz] papers board update failed:", err?.message || err);
  }

  return {
    ...buildResult({
      attempt: {...live, ...update},
      questions,
      gate,
      marking,
      attemptId,
      stimulus,
      passages,
    }),
    // Why this hand-in earned no board points, when the learner could not
    // otherwise tell (only an earlier full try of the paper). Null otherwise.
    boardNote,
    // The points written to this week's board for this hand-in, or null.
    boardPoints,
  };
};

/** The marked paper a client renders, with the gate applied to every question. */
function buildResult({attempt, questions, gate, marking, attemptId, stimulus, passages}) {
  const answers = attempt.answers || {};
  const marked = marking.markSubmission({questions, answers});
  return {
    attemptId,
    mode: attempt.mode,
    status: attempt.status,
    startedAtMs: attempt.startedAtMs ?? null,
    submittedAtMs: attempt.submittedAtMs ?? null,
    timeUsedSec: attempt.timeUsedSec ?? 0,
    unverifiedTiming: attempt.unverifiedTiming === true,
    score: attempt.score || {right: marked.right, total: marked.total, percent: marked.percent},
    bySection: attempt.bySection || marked.bySection,
    weakTopics: attempt.weakTopics || marked.weakTopics,
    rows: marked.rows,
    // The answers are no longer secret — the paper is finished. The
    // explanation gate still is: finishing does not approve a draft.
    questions: stimulus.attachStimuli(questions, passages).map((q) => gate.applyExplanationGate(q)),
  };
}

/**
 * Fold this attempt's rows into `learnerTopicStats/{uid}_{topicId}` (§4.3).
 *
 * `FieldValue.increment`, so two devices submitting near-simultaneously add up
 * instead of overwriting. A failure is logged and swallowed: mastery is
 * derived data that the next attempt repairs, and a learner must never lose a
 * submitted paper because a rollup write failed.
 */
async function applyTopicStats(uid, rows, {subject, grade, marking}) {
  const updates = marking.topicStatUpdates(rows, {subject, grade});
  if (updates.length === 0) return;
  try {
    const batch = db().batch();
    const now = FieldValue.serverTimestamp();
    updates.slice(0, 400).forEach((u) => {
      const ref = db().collection(TOPIC_STATS).doc(core.topicStatId(uid, u.topicId));
      batch.set(ref, {
        learnerId: uid,
        topicId: u.topicId,
        topic: u.topic,
        section: u.section,
        subject: u.subject,
        grade: u.grade,
        seen: FieldValue.increment(u.seen),
        wrong: FieldValue.increment(u.wrong),
        lastSeenAt: now,
        ...(u.wrong > 0 ? {lastWrongAt: now} : {}),
      }, {merge: true});
    });
    await batch.commit();
  } catch (err) {
    console.warn("[paperQuiz] topic stats write failed", err?.message || err);
  }
}

// ── abandonAttempt ───────────────────────────────────────────────────────

/**
 * The ONE thing that ends an exam early (§1).
 *
 * Reached only from the exit sheet's "Leave — don't count this". The record is
 * written but carries NO SCORE and is excluded from history, averages and
 * weak-topic maths — it exists so we can see how often children walk out and
 * why (§4.2). It deliberately does not mark: marking it and filtering it out
 * downstream is one forgotten filter away from a voided paper appearing in a
 * child's results.
 */
exports.abandonAttemptHandler = async (request) => {
  const uid = await assertVerifiedAuth(request);
  const attemptId = String(request.data?.attemptId || "");
  if (!attemptId) throw new HttpsError("invalid-argument", "Which attempt?");

  const ref = db().collection(ATTEMPTS).doc(attemptId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "That attempt is not there.");
  const attempt = snap.data();
  if (attempt.learnerId !== uid) throw new HttpsError("permission-denied", "Not your attempt.");
  if (attempt.status !== core.ATTEMPT_STATUS.IN_PROGRESS) {
    return {status: attempt.status};
  }
  const nowMs = Date.now();
  // A PRACTICE run the learner finished is closed here too, so the next
  // Practice starts a fresh run rather than resuming a finished one. Practice
  // is never recorded, so it is closed exactly like a walk-out (no score) and
  // only labelled so the two can be told apart.
  const completedPractice = request.data?.completed === true && attempt.mode === "practice";
  // Checked again in the transaction: a paper handed in at the same moment
  // must keep its result.
  const status = await db().runTransaction(async (tx) => {
    const freshSnap = await tx.get(ref);
    if (!freshSnap.exists) throw new HttpsError("not-found", "That attempt is not there.");
    const live = freshSnap.data();
    if (live.status !== core.ATTEMPT_STATUS.IN_PROGRESS) return live.status;
    tx.update(ref, {
      ...core.buildAbandon(live, nowMs),
      ...(completedPractice ? {practiceCompleted: true} : {}),
      submittedAt: FieldValue.serverTimestamp(),
    });
    return core.ATTEMPT_STATUS.ABANDONED;
  });
  return {status};
};

// ── practice progress ────────────────────────────────────────────────────

/**
 * Practice's resume cursor (§4.2). A cursor and which questions were answered
 * — never whether they were right, because §1 says practice is not recorded
 * and the way that promise breaks is a resume document that accumulates enough
 * to be reported on later.
 */
exports.savePracticeProgressHandler = async (request) => {
  const uid = await assertVerifiedAuth(request);
  const paperId = String(request.data?.paperId || "");
  if (!paperId) throw new HttpsError("invalid-argument", "Which paper?");
  const {questions} = await loadQuestions(await loadPaper(paperId));
  const {doc, merge} = core.practiceProgressWrite({
    uid,
    paperId,
    data: request.data,
    questionIds: questions.map((q) => q.id),
  });
  const ref = db().collection(PROGRESS).doc(core.practiceProgressId(uid, paperId));
  const write = {...doc, updatedAt: FieldValue.serverTimestamp()};
  if (merge) await ref.set(write, {merge: true});
  else await ref.set(write);
  return {saved: true};
};

module.exports.ATTEMPTS = ATTEMPTS;
module.exports.PROGRESS = PROGRESS;
module.exports.TOPIC_STATS = TOPIC_STATS;
module.exports.hasEntitlement = hasEntitlement;
