/**
 * functions/dailyQuiz/dailyQuizFns.js
 *
 * The Daily Quiz's public surface: one read path, one submit path, one cron.
 *
 * ── ONE read path ────────────────────────────────────────────────────
 *
 * `getTodaysQuiz` is the ONLY thing that reads `dailyQuizzes`. Home, the
 * Games hub and anything else that shows the daily quiz call it and nothing
 * else touches the collection. That is the whole architectural point: the
 * bug this replaces was two readers of one daily quiz, one of them not
 * grade-filtered, so Home said "no quiz today" while another surface served
 * a Grade 4 quiz to a Grade 6 learner. Two readers of one collection will
 * always drift; one function cannot.
 *
 * The grade comes from the learner's PROFILE, server-side. It is never a
 * parameter, because a client-supplied grade is exactly how a learner ends
 * up on another grade's quiz — whether by a bug or on purpose.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {assertVerifiedAuth} = require("../authGuard");
const {getUserRole, isAdminRole} = require("../aiService");
const {resolveCallerAccess} = require("../consentGuard");
const {choiceEquals} = require("../grading/dailyExamGrading");
const {sendOpsAlert} = require("../opsAlert");
const {
  DAILY_QUIZ_GRADES,
  DAILY_QUIZ_QUESTION_COUNT,
  RUNWAY_ALERT_DAYS,
  scoreAttempt,
  planVoidRecredit,
  canEditQuiz,
  seedFor,
  seedHex,
  selectQuestions,
} = require("./dailyQuizCore");
const svc = require("./dailyQuizService");
const {publicLearnerName} = require("../gamesLeaderboard/gamesLeaderboardCore");

/**
 * Settings › Privacy › "Only me" is labelled "Hidden from leaderboards". The
 * games board honours it (gamesLeaderboardCore.resolveBoardEligibility); this
 * board must too. The learner keeps their quiz, score and feedback — only the
 * public row is withheld.
 */
function hiddenFromBoards(user) {
  return user?.learnerSettings?.privacy?.profileVisibility === "private";
}

// ── Handlers, not builders ───────────────────────────────────────────
//
// Every export here is a bare handler; the `onCall` / `onSchedule` builders
// that carry region, schedule and timeout live in functions/index.js. That
// split is a repo RULE rather than a style: `test:functions-manifest` freezes
// each export's options by reading index.js, and a module that wraps its own
// builder moves its region and runtime options out of that guard's sight.
/** Read the learner's grade from their own profile. Never from the client. */
async function resolveLearnerGrade(db, uid) {
  const snap = await db.collection("users").doc(uid).get();
  if (!snap.exists) throw new HttpsError("not-found", "We could not find your account.");
  const grade = snap.data()?.grade;
  const normalised = String(grade ?? "").trim();
  if (!normalised) {
    throw new HttpsError(
        "failed-precondition",
        "Choose your grade to start today's quiz.",
        {reason: "no-grade"},
    );
  }
  return {grade: normalised, user: snap.data() || {}};
}

/**
 * May this learner's score reach the weekly board?
 *
 * A learner still waiting on their guardian MAY PLAY — they simply do not
 * appear on the board, per the published /child-safety promise. So this
 * resolves to a boolean rather than throwing the way `assertLearnerCapability`
 * does: a refusal here must cost the child their rank, never their quiz.
 * Fails CLOSED — an unreadable consent state means no leaderboard write.
 */
async function mayRank(db, uid) {
  try {
    const {access, user} = await resolveCallerAccess(uid, db);
    // A staff account may carry a grade purely to PREVIEW the learner side
    // (the picker in LearnerGradeGate). It plays, it never ranks.
    if (["admin", "superAdmin"].includes(user?.role)) return false;
    return Boolean(access?.capabilities?.includes("leaderboard"));
  } catch (err) {
    console.warn("[dailyQuiz] leaderboard consent lookup failed:", err?.message || err);
    return false;
  }
}

/**
 * The account check and the profile read, side by side.
 *
 * Both callables are reached from Zambia, run in us-central1 and read
 * Firestore in africa-south1, so every read the handler waits on is a trip
 * across the ocean and back (a quarter of a second or more). Done one after
 * the other they were most of what a learner sat through. The profile read
 * STARTS alongside the account check, but nothing is used until that check
 * has passed — a suspended or unverified caller still gets the guard's
 * refusal, and the read it started is simply thrown away.
 */
async function verifiedLearner(request, db) {
  const uid = request.auth?.uid ? String(request.auth.uid) : "";
  const profile = uid ? resolveLearnerGrade(db, uid) : null;
  // The guard's refusal must be what the caller sees, so a failed profile
  // read is held until after it rather than surfacing as unhandled.
  if (profile) profile.catch(() => {});
  const verifiedUid = await assertVerifiedAuth(request);
  const {grade, user} = await profile;
  return {uid: verifiedUid, grade, user};
}

// ── §1  getTodaysQuiz — the one read path ────────────────────────────

exports.getTodaysQuizHandler = async (request) => {
  const db = getFirestore();
  const date = svc.today();
  const callerUid = request.auth?.uid ? String(request.auth.uid) : "";

  // `alreadyPlayed` rides along so the client can render the "already
  // played" card without a second round trip — the card is on Home, which
  // is the most latency-sensitive screen in the product.
  //
  // The attempt and the leaderboard consent depend only on WHO is asking,
  // not on the grade, so they are read at the same time as the profile
  // rather than after it. Nothing from them is used until the account check
  // inside verifiedLearner has passed.
  const attemptRead = callerUid
    ? db.collection(svc.ATTEMPTS).doc(svc.attemptDocId(callerUid, date)).get()
    : null;
  if (attemptRead) attemptRead.catch(() => {});
  // mayRank never throws (it fails closed to false), so it needs no catch.
  const rankRead = callerUid ? mayRank(db, callerUid) : Promise.resolve(false);

  const {uid, grade} = await verifiedLearner(request, db);
  const attemptSnap = await attemptRead;
  const attempt = attemptSnap.exists ? attemptSnap.data() : null;

  // LAZY SELF-HEAL. If the cron died, the first learner to open the app
  // builds the document and everyone else in that grade gets the same one —
  // the seed guarantees it is the same five the cron would have written.
  // A failed cron must never surface to a learner as "no quiz today".
  let doc;
  try {
    const ensured = await svc.ensureDailyQuiz(db, {
      grade, date, createdBy: "selfheal", actorUid: uid,
    });
    doc = ensured.doc;
  } catch (err) {
    console.error("[dailyQuiz] build failed", {grade, date, err: err?.message || err});
    throw new HttpsError("unavailable", "We could not load today's quiz. Please try again.");
  }

  const ranked = doc.status !== "thin";
  let questions = [];
  if (ranked) {
    questions = await svc.loadLearnerQuestions(db, doc.questionIds);
  }

  // §5 — the only honest empty state. A thin bank becomes a labelled
  // practice set, never a card with nothing to tap.
  if (!ranked || questions.length < DAILY_QUIZ_QUESTION_COUNT) {
    const practice = await svc.buildPracticeSet(db, {grade, uid, date});
    return {
      date,
      grade,
      ranked: false,
      status: "practice",
      reason: "thin_bank",
      questions: practice.questions,
      subjects: practice.subjects,
      alreadyPlayed: Boolean(attempt),
      result: attempt ? publicResult(attempt) : null,
      canRank: false,
    };
  }

  return {
    date,
    grade,
    ranked: true,
    status: doc.status,
    seed: doc.seed,
    questions,
    subjects: doc.subjects || [],
    voidedQuestionIds: doc.voidedQuestionIds || [],
    alreadyPlayed: Boolean(attempt),
    result: attempt ? publicResult(attempt) : null,
    // Read at the top beside the profile (see above) — same gate, same
    // fail-closed answer, one fewer trip.
    canRank: await rankRead,
  };
};

/** The parts of a stored attempt a client may see. */
function publicResult(attempt) {
  return {
    correct: attempt.correct ?? 0,
    credited: attempt.credited ?? 0,
    total: attempt.total ?? DAILY_QUIZ_QUESTION_COUNT,
    points: attempt.points ?? 0,
    allCorrect: Boolean(attempt.allCorrect),
    ranked: Boolean(attempt.ranked),
    submittedAt: attempt.submittedAt || null,
    perQuestion: (attempt.perQuestion || []).map((r) => ({
      questionId: r.questionId,
      subject: r.subject,
      correct: Boolean(r.correct),
      chosen: r.chosen ?? null,
      correctAnswer: r.correctAnswer ?? null,
      explanation: r.explanation || "",
      voided: Boolean(r.voided),
    })),
  };
}

// ── §4  answerDailyQuizQuestion — the server marks it, one at a time ──

/** How long after midnight a quiz begun the evening before may be finished. */
const AFTER_MIDNIGHT_GRACE_HOURS = 3;

/**
 * Yesterday's quiz, for a learner who began it before midnight Lusaka and is
 * still on it. Their next answer belongs to the day they started: judged
 * against today's quiz it would be refused as "not in today's quiz" and the
 * attempt could never be finished. Only an attempt that already EXISTS
 * qualifies, so nobody can start a day late.
 */
async function startedBeforeMidnight(db, {uid, grade, today, isInQuiz}) {
  if (svc.lusakaNowParts().hour >= AFTER_MIDNIGHT_GRACE_HOURS) return null;
  const date = svc.shiftDate(today, -1);
  const quizRef = db.collection(svc.QUIZZES).doc(svc.quizDocId(grade, date));
  const [quizSnap, attemptSnap] = await Promise.all([
    quizRef.get(),
    db.collection(svc.ATTEMPTS).doc(svc.attemptDocId(uid, date)).get(),
  ]);
  return attemptSnap.exists && isInQuiz(quizSnap) ? {date, quizRef, quizSnap} : null;
}

/**
 * Record ONE answer and return the feedback for it.
 *
 * ── Why this is incremental rather than one submit at the end ────────
 *
 * The learner is shown whether they were right the moment they tap, with a
 * line of why — feedback that arrives after all five is feedback nobody
 * reads. But the client cannot mark anything: it has never seen the answer
 * key, and shipping the key so it could would defeat the whole design.
 *
 * So the answer is marked HERE, per question, and the key for that one
 * question comes back with the verdict. That leaks nothing: the learner has
 * already committed to an answer for it, and the answer is final (a second
 * call for the same question returns the first verdict rather than
 * re-marking, so nobody can walk the options).
 *
 * The attempt FINALISES on the last answer — score, bonus and the
 * leaderboard write all happen in that same call. There is no separate
 * submit to lose.
 *
 * The client sends the CHOSEN OPTION and nothing else. No score, no
 * correctness, no points field is read from the payload — `test:daily-quiz-
 * scoring` pins that, because "we ignore it" is a claim about absence and
 * absence is what a later refactor quietly reintroduces.
 */
exports.answerDailyQuizQuestionHandler = async (request) => {
  const db = getFirestore();
  let date = svc.today();
  const {uid, grade, user} = await verifiedLearner(request, db);

  const questionId = String(request.data?.questionId || "");
  if (!questionId) throw new HttpsError("invalid-argument", "questionId is required.");
  const chosen = request.data?.chosen;
  const elapsedMs = Math.max(0, Math.min(Number(request.data?.elapsedMs) || 0, 6 * 60 * 60 * 1000));

  let quizRef = db.collection(svc.QUIZZES).doc(svc.quizDocId(grade, date));
  let quizSnap = await quizRef.get();
  const isInQuiz = (snap) => snap.exists &&
    (snap.data().questionIds || []).map(String).includes(questionId);
  if (!isInQuiz(quizSnap)) {
    const started = await startedBeforeMidnight(db, {uid, grade, today: date, isInQuiz});
    if (started) ({date, quizRef, quizSnap} = started);
  }
  if (!quizSnap.exists) {
    throw new HttpsError("failed-precondition", "There is no ranked quiz for today.");
  }
  const quiz = quizSnap.data();
  if (quiz.status === "thin") {
    // A practice set scores nothing on the board, by design. Refusing the
    // write is what makes `ranked: false` true rather than decorative.
    throw new HttpsError("failed-precondition", "Today's practice set is not scored.");
  }
  const questionIds = (quiz.questionIds || []).map(String);
  if (!questionIds.includes(questionId)) {
    throw new HttpsError("invalid-argument", "That question is not in today's quiz.");
  }

  // The key marks the answer and also carries the subject stored on the row
  // (the weakest-subject lookup behind the practice fallback reads it back).
  // It used to be read twice — once as the key, once as the learner-safe
  // set just for the subject — which doubled the reads behind every tap.
  const key = await svc.loadAnswerKey(db, questionIds);
  const entry = key.get(questionId);
  const subject = entry?.subject || "";

  const attemptRef = db.collection(svc.ATTEMPTS).doc(svc.attemptDocId(uid, date));
  const outcome = await db.runTransaction(async (tx) => {
    // The voided list is read INSIDE the transaction. Read outside it, an
    // answer racing an admin void could be marked wrong against the old list
    // and committed after the void's re-credit sweep had already passed this
    // attempt — the learner then kept a wrong mark on a removed question.
    // Reading the quiz doc here serialises the two.
    //
    // The quiz and the attempt are read together: still both inside the
    // transaction, but in one trip rather than two.
    const [liveQuiz, snap] = await Promise.all([tx.get(quizRef), tx.get(attemptRef)]);
    const voided = new Set(((liveQuiz.exists ? liveQuiz.data() : quiz).voidedQuestionIds || []).map(String));
    const isVoid = voided.has(questionId);
    // A question whose bank row has gone missing is credited rather than marked
    // wrong: the learner answered what they were shown, and we can no longer
    // prove what the right answer was.
    const correct = isVoid || !entry ? true : choiceEquals(chosen, entry.correctAnswer);

    const existing = snap.exists ? snap.data() : null;
    const rows = existing?.perQuestion ? [...existing.perQuestion] : [];

    // ANSWERS ARE FINAL. A repeat call returns the recorded verdict without
    // re-marking, so a learner cannot tap through the options watching which
    // one comes back green.
    const already = rows.find((r) => String(r.questionId) === questionId);
    if (already) return {row: already, attempt: existing, replayed: true};
    if (existing?.status === "submitted") {
      return {row: null, attempt: existing, replayed: true};
    }

    const row = {
      questionId,
      subject,
      chosen: chosen ?? null,
      correct: Boolean(correct),
      correctAnswer: entry?.correctAnswer ?? null,
      explanation: entry?.explanation || "",
      voided: isVoid,
    };
    rows.push(row);

    const answeredAll = rows.length >= questionIds.length;
    const base = {
      uid,
      grade: String(grade),
      date,
      quizDocId: quizSnap.id,
      seed: quiz.seed || null,
      total: questionIds.length,
      perQuestion: rows,
      status: answeredAll ? "submitted" : "in_progress",
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (!answeredAll) {
      tx.set(attemptRef, {
        ...base,
        startedAt: existing?.startedAt || FieldValue.serverTimestamp(),
      }, {merge: true});
      return {row, attempt: {...base}, replayed: false, finalised: false};
    }

    const marks = rows.filter((r) => !r.voided).map((r) => (r.correct ? 1 : 0));
    const score = scoreAttempt({
      marks,
      voidedCount: rows.filter((r) => r.voided).length,
      count: questionIds.length,
    });
    const finalAttempt = {
      ...base,
      correct: score.correct,
      credited: score.credited,
      points: score.points,
      allCorrect: score.allCorrect,
      elapsedMs,
      submittedAt: FieldValue.serverTimestamp(),
    };
    tx.set(attemptRef, finalAttempt, {merge: true});
    return {row, attempt: finalAttempt, replayed: false, finalised: true, score};
  });

  // Only a genuinely finalised attempt moves the board, and only for a
  // learner whose guardian has approved. An unapproved learner keeps their
  // result and their feedback — they simply do not appear in the ranking.
  let weekId = null;
  let ranked = false;
  if (outcome.finalised) {
    ranked = await mayRank(db, uid);
    const boardHidden = hiddenFromBoards(user);
    // The attempt's flags and the board row do not depend on each other, so
    // they are written at the same time rather than one after the other.
    const flagsWrite = attemptRef.update({ranked, boardHidden});
    // Awaited below; the handler stops a failure here going unhandled while
    // the board write is still in flight.
    flagsWrite.catch(() => {});
    if (ranked && !boardHidden && outcome.score.points > 0) {
      try {
        weekId = await svc.bumpLeaderboard(db, {
          grade,
          uid,
          date,
          points: outcome.score.points,
          elapsedMs,
          // Same public-name policy as the games board: never the raw,
          // client-written profile string (it has carried email addresses).
          displayName: publicLearnerName(user.displayName || user.name),
        });
      } catch (err) {
        // A failed board write must not cost the learner their attempt — the
        // attempt is the record, the board is a derived view of it.
        console.error("[dailyQuiz] leaderboard write failed:", err?.message || err);
      }
    }
    await flagsWrite;
  }

  // The last answer's reply can be lost on a weak connection. Sending that
  // answer again replays the verdict, so a finished attempt's result rides
  // along with a replay too — without it the learner would never see their
  // score. `finalised` still marks only the call that did the finishing.
  let result = null;
  if (outcome.finalised) {
    result = {...publicResult({...outcome.attempt, ranked}), rankHidden: !ranked, weekId};
  } else if (outcome.replayed && outcome.attempt?.status === "submitted") {
    result = {
      ...publicResult(outcome.attempt),
      rankHidden: outcome.attempt.ranked === false,
      weekId: null,
    };
  }

  return {
    questionId,
    // The answer on record. On a replay that is the FIRST one given, which
    // need not be the option tapped this time.
    chosen: outcome.row?.chosen ?? null,
    correct: outcome.row ? Boolean(outcome.row.correct) : null,
    correctAnswer: outcome.row?.correctAnswer ?? null,
    explanation: outcome.row?.explanation || "",
    voided: Boolean(outcome.row?.voided),
    replayed: Boolean(outcome.replayed),
    finalised: Boolean(outcome.finalised),
    answeredCount: outcome.attempt?.perQuestion?.length || 0,
    total: questionIds.length,
    result,
  };
};


// ── §3  the nightly cron ─────────────────────────────────────────────

/**
 * 00:05 Africa/Lusaka, every grade. Nine small documents a night at most —
 * that is the entire output, and everything the learner sees hangs off them.
 *
 * One grade failing must not stop the others, so each is caught
 * individually. The whole run is idempotent: `ensureDailyQuiz` returns an
 * existing document untouched, and the seed means a rebuild would produce
 * the same five anyway.
 */
exports.buildDailyQuizzesHandler = async () => {
  const db = getFirestore();
  const date = svc.today();
  const results = await runBuildForAllGrades(db, date, "cron");
  await alertOnThinRunway(db, date);
  console.info("[dailyQuiz] cron complete", JSON.stringify(results));
  return null;
};

/** Shared by the cron and the console's "Run now" button, so they cannot drift. */
async function runBuildForAllGrades(db, date, createdBy, actorUid = null) {
  const results = [];
  for (const grade of DAILY_QUIZ_GRADES) {
    try {
      const {doc, created} = await svc.ensureDailyQuiz(db, {grade, date, createdBy, actorUid});
      results.push({
        grade,
        ok: true,
        created,
        status: doc.status,
        rulesRelaxed: doc.rulesRelaxed || [],
        questionCount: (doc.questionIds || []).length,
      });
    } catch (err) {
      console.error("[dailyQuiz] build failed", {grade, date, err: err?.message || err});
      results.push({grade, ok: false, error: err?.message || "build failed"});
      await svc.logEvent(db, {
        type: "build_failed", grade: String(grade), date, error: err?.message || "build failed",
      });
    }
  }
  return results;
}

/**
 * Email the content team when a grade's runway crosses 30 days — once a
 * month, not nightly. The real cause of an empty card is a starved bank,
 * not a dead cron, and this fires weeks before a child would ever see one.
 */
async function alertOnThinRunway(db, date) {
  let rows;
  try {
    rows = await svc.bankHealth(db, DAILY_QUIZ_GRADES);
  } catch (err) {
    console.error("[dailyQuiz] bank health failed:", err?.message || err);
    return;
  }
  for (const row of rows) {
    // `unknown` is a failed count, not a starved bank. Paging on it would
    // train the team to ignore the address.
    if (row.level !== "critical") continue;
    const claimed = await svc.claimRunwayAlert(db, {
      grade: row.grade, date, runwayDays: row.runwayDays,
    });
    if (!claimed) continue;
    await svc.logEvent(db, {
      type: "runway_alert", grade: row.grade, date,
      runwayDays: row.runwayDays, eligible: row.eligible,
    });
    try {
      await sendOpsAlert({
        severity: "warning",
        title: `Daily Quiz: Grade ${row.grade} has ${row.runwayDays} days of runway`,
        lines: [
          `Grade ${row.grade} has ${row.eligible} approved questions in the bank — ` +
            `${row.runwayDays} days of daily quizzes at five a day.`,
          `Below ${RUNWAY_ALERT_DAYS} days the content team needs to author more.`,
          "At zero, learners get the labelled practice set instead of a ranked quiz.",
          "This alert is sent once per grade per month.",
        ],
      });
    } catch (err) {
      console.error("[dailyQuiz] runway alert send failed:", err?.message || err);
    }
  }
}

// ── §6  the admin console ────────────────────────────────────────────

/** Staff only. The console is not a learner or parent surface. */
async function assertStaff(request) {
  const uid = await assertVerifiedAuth(request);
  // isAdminRole rather than a string compare: superAdmin is a strict
  // superset of admin everywhere in the app, and an "admin only" gate that
  // compares to "admin" alone locks out the project owner.
  if (!isAdminRole(await getUserRole(uid))) {
    throw new HttpsError("permission-denied", "Staff only.");
  }
  return uid;
}

/**
 * Everything the console's tabs need, in one call. Staff only, so it carries
 * the answer key and how many learners have played: a wrong key cannot be
 * spotted by somebody who is not shown it.
 *
 * One round trip rather than several: the console is opened rarely and read
 * whole, and five callables would each re-derive the same date and grade
 * list.
 */
exports.adminDailyQuizOverviewHandler = async (request) => {
  await assertStaff(request);
  const db = getFirestore();
  const date = String(request.data?.date || svc.today());
  const tomorrow = svc.shiftDate(date, 1);

  const [todayDocs, tomorrowDocs, health, events] = await Promise.all([
    loadRunRows(db, date),
    loadRunRows(db, tomorrow),
    svc.bankHealth(db, DAILY_QUIZ_GRADES),
    loadEvents(db, 60),
  ]);

  return {
    date,
    tomorrow,
    grades: DAILY_QUIZ_GRADES,
    today: todayDocs,
    preview: tomorrowDocs,
    health,
    events,
    cutoffHour: require("./dailyQuizCore").SWAP_CUTOFF_HOUR,
    nowHour: svc.lusakaNowParts().hour,
  };
};

async function loadRunRows(db, date) {
  const rows = [];
  for (const grade of DAILY_QUIZ_GRADES) {
    const snap = await db.collection(svc.QUIZZES).doc(svc.quizDocId(grade, date)).get();
    if (!snap.exists) {
      rows.push({grade, date, docId: svc.quizDocId(grade, date), exists: false, status: "queued"});
      continue;
    }
    const data = snap.data();
    const [questions, played] = await Promise.all([
      withAnswers(db, await svc.loadLearnerQuestions(db, data.questionIds || [])),
      countPlayed(db, grade, date),
    ]);
    rows.push({
      grade,
      date,
      docId: snap.id,
      exists: true,
      status: data.status,
      createdBy: data.createdBy,
      seed: data.seed,
      rulesRelaxed: data.rulesRelaxed || [],
      poolSize: data.poolSize ?? null,
      voidedQuestionIds: data.voidedQuestionIds || [],
      played,
      questions,
    });
  }
  return rows;
}

/**
 * The learner's questions with the right answer marked, for the console.
 * STAFF ONLY: both callers run after `assertStaff`, and no learner handler may
 * use it (`test:daily-quiz-scoring`). `correctIndex` is null when the stored
 * answer names none of the options, which is itself worth an admin's eye.
 */
async function withAnswers(db, questions) {
  const key = await svc.loadAnswerKey(db, questions.map((q) => q.id));
  return questions.map((q) => {
    const entry = key.get(q.id);
    // The learner sends the option's position, so this is the option the marker
    // would call right. Comparing the option's WORDS too would mark "1" for key 1.
    const at = (entry?.options || []).findIndex((_, i) => choiceEquals(i, entry.correctAnswer));
    return {...q, correctIndex: at >= 0 ? at : null};
  });
}

/** How many learners have started this grade-day. `null` when it cannot be read. */
async function countPlayed(db, grade, date) {
  try {
    const snap = await db.collection(svc.ATTEMPTS)
        .where("grade", "==", grade).where("date", "==", date).count().get();
    return snap.data().count;
  } catch (err) {
    console.warn("[dailyQuiz] play count failed:", err?.message || err);
    return null;
  }
}

async function loadEvents(db, limit) {
  try {
    const snap = await db.collection(svc.EVENTS).orderBy("at", "desc").limit(limit).get();
    return snap.docs.map((d) => {
      const data = d.data() || {};
      return {
        id: d.id,
        ...data,
        at: data.at?.toDate?.().toISOString() || null,
      };
    });
  } catch (err) {
    console.warn("[dailyQuiz] event read failed:", err?.message || err);
    return [];
  }
}

/**
 * Tab 2 — "How it picks". Re-runs the selector for a grade/date and reports
 * the pool count after each rule, WITHOUT writing anything. A read-only view
 * of a decision that has already been made must not be able to change it.
 */
exports.adminDailyQuizFunnelHandler = async (request) => {
  await assertStaff(request);
  const db = getFirestore();
  const grade = String(request.data?.grade || DAILY_QUIZ_GRADES[0]);
  const date = String(request.data?.date || svc.today());

  const [daily, recentDocs] = await Promise.all([
    svc.fetchDailyPool(db, grade),
    svc.fetchRecentQuizDocs(db, grade, date),
  ]);
  const pool = daily.pool;
  const stale = new Set(recentDocs.flatMap((d) => d.questionIds || []).map(String));
  const fresh = pool.filter((p) => !stale.has(String(p.id)));
  const selection = selectQuestions({pool, grade, date, recentDocs});
  const questions = await svc.loadLearnerQuestions(db, selection.questionIds);

  return {
    grade,
    date,
    seed: seedHex(seedFor(grade, date)),
    steps: [
      {key: "approved", label: "Approved bank + past papers", count: pool.length, unit: "questions"},
      {key: "fresh", label: "Not served in 30 days", count: fresh.length, unit: "remain"},
      {key: "slots", label: "Subject spread", count: DAILY_QUIZ_QUESTION_COUNT, unit: "slots"},
      {key: "mix", label: "Difficulty mix", count: "2·2·1", unit: "mix"},
      {key: "picked", label: "Seeded pick", count: selection.questionIds.length, unit: "chosen"},
    ],
    rulesRelaxed: selection.rulesRelaxed,
    status: selection.status,
    sources: {
      bank: daily.bankCount,
      pastPapers: daily.pastPaperCount,
      pastPaperError: daily.pastPaperError,
      bankSkipped: daily.bankSkipped || {},
    },
    questions,
  };
};

/** Run the build now, for every grade. Same code path as the cron. */
exports.adminRunDailyQuizNowHandler = async (request) => {
  const uid = await assertStaff(request);
  const db = getFirestore();
  const date = String(request.data?.date || svc.today());
  const results = await runBuildForAllGrades(db, date, "admin", uid);
  await svc.logEvent(db, {type: "admin_run", date, actorUid: uid, results});
  return {date, results};
};

/**
 * §6.3 — swap one question in a FUTURE quiz.
 *
 * The lock is `canEditQuiz`, and it is checked against the live attempt
 * count rather than a stored flag: "has anyone played" is a fact about the
 * database, and a flag would be one deploy away from disagreeing with it.
 */
exports.adminSwapDailyQuizQuestionHandler = async (request) => {
  const uid = await assertStaff(request);
  const db = getFirestore();
  const grade = String(request.data?.grade || "");
  const date = String(request.data?.date || "");
  const slot = Number(request.data?.slot);
  const replacementId = String(request.data?.questionId || "");
  if (!grade || !date || !Number.isInteger(slot) || slot < 0) {
    throw new HttpsError("invalid-argument", "grade, date and slot are required.");
  }

  const ref = db.collection(svc.QUIZZES).doc(svc.quizDocId(grade, date));
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "No quiz for that grade and date.");
    const data = snap.data();

    const attempts = await db.collection(svc.ATTEMPTS)
        .where("grade", "==", grade).where("date", "==", date).limit(1).get();
    const gate = canEditQuiz({
      quizDate: date,
      today: svc.today(),
      nowHour: svc.lusakaNowParts().hour,
      hasAttempts: !attempts.empty,
    });
    if (!gate.allowed) {
      throw new HttpsError("failed-precondition", swapRefusal(gate.reason), {reason: gate.reason});
    }

    const ids = [...(data.questionIds || [])];
    if (slot >= ids.length) throw new HttpsError("invalid-argument", "That slot does not exist.");
    if (ids.includes(replacementId)) {
      throw new HttpsError("invalid-argument", "That question is already in this quiz.");
    }
    const previous = ids[slot];
    ids[slot] = replacementId;
    tx.update(ref, {
      questionIds: ids,
      createdBy: "admin",
      lastEditedBy: uid,
      lastEditedAt: FieldValue.serverTimestamp(),
    });
    return {previous, replacementId, questionIds: ids};
  });

  await svc.logEvent(db, {
    type: "admin_swap", grade, date, slot, actorUid: uid,
    previousQuestionId: result.previous, questionId: result.replacementId,
  });
  return result;
};

function swapRefusal(reason) {
  if (reason === "attempts_exist") {
    return "A learner has already played this quiz. Void the question instead of editing it.";
  }
  if (reason === "past_cutoff") return "Swaps close at 23:00. This quiz is locked.";
  return "Only a future quiz can be edited.";
}

/**
 * §6.3 — void a question in a LIVE quiz.
 *
 * The answer to an error found after midnight. Never edit a live quiz:
 * every player is credited its ten points and the card says the question was
 * removed. The bank row itself is not touched. Fair beats perfect.
 *
 * Existing attempts are re-credited in the same pass, because a learner who
 * already played is precisely who was harmed by the bad question.
 */
exports.adminVoidDailyQuizQuestionHandler = async (request) => {
  const uid = await assertStaff(request);
  const db = getFirestore();
  const grade = String(request.data?.grade || "");
  const date = String(request.data?.date || "");
  const questionId = String(request.data?.questionId || "");
  const reason = String(request.data?.reason || "").slice(0, 500);
  if (!grade || !date || !questionId) {
    throw new HttpsError("invalid-argument", "grade, date and questionId are required.");
  }

  const ref = db.collection(svc.QUIZZES).doc(svc.quizDocId(grade, date));
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "No quiz for that grade and date.");
  if (!(snap.data().questionIds || []).map(String).includes(questionId)) {
    throw new HttpsError("invalid-argument", "That question is not in this quiz.");
  }

  await ref.update({
    voidedQuestionIds: FieldValue.arrayUnion(questionId),
    lastEditedBy: uid,
    lastEditedAt: FieldValue.serverTimestamp(),
  });

  // Re-credit everyone who already played. Bounded by the grade-day, which
  // is at most one attempt per learner.
  //
  // Each attempt is re-read and rewritten in its OWN transaction together
  // with its leaderboard entry. The old loop updated the attempt from a
  // query snapshot and wrote the board in two further writes, which could:
  // overwrite answers a learner submitted between the query and the update;
  // pay a zero-point finisher onto the board with no day and no name; and,
  // if a board write failed after the attempt was marked voided, lose the
  // points for good (a retry skips a voided row). The rules are
  // planVoidRecredit's (dailyQuizCore.js), unit-tested there.
  const attempts = await db.collection(svc.ATTEMPTS)
      .where("grade", "==", grade).where("date", "==", date).get();
  const weekId = svc.weekIdFor(date);
  let recredited = 0;
  let failed = 0;
  for (const doc of attempts.docs) {
    try {
      const learnerUid = String(doc.data().uid || "");
      const entryRef = db.collection(svc.LEADERBOARDS).doc(grade)
          .collection("weeks").doc(weekId)
          .collection("entries").doc(learnerUid);
      const userRef = db.collection("users").doc(learnerUid);
      const changed = await db.runTransaction(async (tx) => {
        const snap = await tx.get(doc.ref);
        if (!snap.exists) return false;
        const data = snap.data();
        const plan = planVoidRecredit(data, questionId);
        if (plan.skip) return false;
        let userSnap = null;
        if (plan.board && plan.board.addDay && learnerUid) userSnap = await tx.get(userRef);

        tx.update(doc.ref, {perQuestion: plan.perQuestion, ...(plan.scoreFields || {})});
        if (plan.board && learnerUid) {
          const entry = {
            uid: learnerUid,
            grade,
            weekId,
            points: FieldValue.increment(plan.board.points),
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (plan.board.addDay) {
            // First time this day reaches the board: count the day, its
            // tie-break time and the public name, as the finalising write does.
            const user = userSnap && userSnap.exists ? userSnap.data() : {};
            entry.daysPlayed = FieldValue.increment(1);
            entry.totalElapsedMs = FieldValue.increment(plan.board.elapsedMs);
            entry.displayName = publicLearnerName(user.displayName || user.name);
          }
          tx.set(entryRef, entry, {merge: true});
        }
        return true;
      });
      if (changed) recredited += 1;
    } catch (err) {
      failed += 1;
      console.error("[dailyQuiz] void re-credit failed for", doc.id, err?.message || err);
    }
  }

  await svc.logEvent(db, {
    type: "admin_void", grade, date, questionId, actorUid: uid, reason, recredited, failed,
  });
  // A failed attempt is safe to retry: voiding again re-credits exactly the
  // attempts whose row is not voided yet, and nothing else.
  return {questionId, recredited, failed};
};

module.exports.DAILY_QUIZ_GRADES = DAILY_QUIZ_GRADES;
module.exports.runBuildForAllGrades = runBuildForAllGrades;
module.exports.alertOnThinRunway = alertOnThinRunway;
