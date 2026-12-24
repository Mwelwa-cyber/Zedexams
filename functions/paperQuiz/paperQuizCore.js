"use strict";

/**
 * The past-paper quiz's server-side DECISIONS, with no Firestore in them.
 *
 * The handler next door does the I/O; everything that can be got wrong lives
 * here so it can be driven under plain node — an attempt that expired while
 * the app was shut, a second start on a paper already in progress, a resume
 * three days later, a submission that arrived after the grace window.
 *
 * The marking itself is NOT here. It is in `functions/shared/paperQuiz/
 * marking.js`, which the browser imports too, because practice marks in the
 * browser and exam marks here and they have to agree. This module owns the
 * things only a server can decide: identity, expiry, and what a resumed
 * attempt is allowed to be.
 */

/** The attempt document id. One per learner per paper per START. */
function attemptDocId({uid, paperId, startedAtMs}) {
  return `${uid}_${paperId}_${startedAtMs}`;
}

/** `practiceProgress/{uid}_{paperId}` — one per learner per paper (§4.2). */
function practiceProgressId(uid, paperId) {
  return `${uid}_${paperId}`;
}

/** `learnerTopicStats/{uid}_{topicId}` — flat, so a batch write is one path each. */
function topicStatId(uid, topicId) {
  return `${uid}_${topicId}`;
}

const ATTEMPT_STATUS = Object.freeze({
  IN_PROGRESS: "in_progress",
  SUBMITTED: "submitted",
  EXPIRED: "expired",
  ABANDONED: "abandoned",
});

/** The statuses that mean the attempt is over. */
const TERMINAL_STATUSES = Object.freeze([
  ATTEMPT_STATUS.SUBMITTED,
  ATTEMPT_STATUS.EXPIRED,
  ATTEMPT_STATUS.ABANDONED,
]);

/**
 * How long an exam runs is NOT decided here.
 *
 * It is `resolveExamSpec` in `functions/shared/paperQuiz/examSpec.js`, which
 * the browser imports too — the cover a learner reads before tapping Start and
 * the `expiresAtMs` this handler stamps have to be the same number, and while
 * this module held its own copy of the rule they were only the same by
 * coincidence (both defaulted to 90). `paperQuizFns.js` loads the shared
 * module with the same `await import(...)` it already uses for marking and
 * passes the answer into `buildAttempt` below.
 */

/**
 * What to do when `startAttempt` is called and an attempt already exists.
 *
 * ── The rule that makes §1's "only one thing ends an exam early" true ────
 *
 * A refresh, a crash, a battery death, a phone call, a rotate, a low-memory
 * webview restart and an accidental pull-to-refresh all arrive here as
 * "startAttempt on a paper that already has a live attempt". Every one of them
 * must RESUME. Only the exit sheet's "Leave — don't count this" abandons, and
 * that is a different callable.
 *
 * So the answer is never "start a fresh one" while a live attempt is inside
 * its window. It is `resume`, or — once the window has passed with no
 * submission, which is what a learner who closed the app and never came back
 * looks like — `expire`, which finalises the old attempt on whatever it holds
 * rather than deleting it. Deleting would lose the answers; leaving it
 * `in_progress` forever would block the paper for good.
 */
function decideStart({existing, nowMs, mode}) {
  if (!existing) return {action: "create"};
  const status = existing.status;
  if (TERMINAL_STATUSES.includes(status)) return {action: "create"};

  const expired = attemptClockHasRunOut(existing, nowMs);

  // A learner who left an exam running and came back to start PRACTICE gets
  // their practice. The exam is finalised on what it holds rather than
  // silently continuing underneath — but it is never discarded, because those
  // answers were real work. (The reverse — a live exam and a request to start
  // an exam — is the refresh case and resumes.)
  if (mode && mode !== existing.mode) {
    return {action: expired ? "expire" : "finalize_other", finalize: existing};
  }
  if (expired) return {action: "expire", finalize: existing};
  return {action: "resume", attempt: existing};
}

/**
 * Has this attempt's exam clock run out?
 *
 * A PRACTICE attempt stores `expiresAtMs: null` and has no clock, so it can
 * never run out. That is tested for explicitly: `Number(null)` is 0, which is
 * finite, so reading a null expiry as a number made every practice attempt
 * look "expired at the epoch". The next Start then closed it and opened a
 * blank one, and the learner's practice answers vanished from the screen.
 */
function attemptClockHasRunOut(attempt, nowMs) {
  const raw = attempt?.expiresAtMs;
  if (raw === null || raw === undefined) return false;
  const expiresAt = Number(raw);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return false;
  return nowMs > expiresAt;
}

/**
 * The attempt document a fresh start writes.
 *
 * `expiresAtMs` is stored as a NUMBER beside the server timestamp, and that is
 * not redundancy. The clock the client counts against has to be readable in
 * the callable's own response — a `serverTimestamp()` sentinel is not a value
 * until the write lands and is re-read, so returning one would cost a second
 * round trip on the single most latency-sensitive action in the flow, or hand
 * the client a null to guess from.
 */
function buildAttempt({uid, paperId, quizId, mode, nowMs, durationMinutes, questionCount, strictForward, unverifiedTiming, clientVersion}) {
  const isExam = mode === "exam";
  return {
    learnerId: uid,
    paperId: String(paperId),
    quizId: String(quizId || ""),
    mode,
    status: ATTEMPT_STATUS.IN_PROGRESS,
    startedAtMs: nowMs,
    // Practice has no clock (§1), so it gets no expiry — and `null` rather
    // than a far-future number, because a number would make every "is this
    // still running" check somewhere silently mean "for the next century".
    expiresAtMs: isExam ? nowMs + durationMinutes * 60_000 : null,
    durationMinutes: isExam ? durationMinutes : null,
    submittedAtMs: null,
    answers: {},
    flags: [],
    timeUsedSec: 0,
    score: {right: 0, total: Number(questionCount) || 0, percent: 0},
    bySection: [],
    weakTopics: [],
    strictForward: strictForward === true,
    // §5.5: an offline exam start is allowed (Zambian connectivity), anchored
    // to the device clock and flagged. Such attempts count for the child's own
    // history but never for any leaderboard.
    unverifiedTiming: unverifiedTiming === true,
    clientVersion: String(clientVersion || ""),
  };
}

/**
 * What the client is told about an attempt it is resuming or starting.
 *
 * `serverNowMs` rides along so the client can measure its own clock skew
 * (`examClock.clockOffset`). A Zambian phone minutes out of true would
 * otherwise be shown minutes of an exam it does not have, or an exam that
 * never ends.
 */
function attemptSummary(attempt, {serverNowMs}) {
  return {
    attemptId: attempt.attemptId || null,
    mode: attempt.mode,
    status: attempt.status,
    startedAtMs: attempt.startedAtMs ?? null,
    expiresAtMs: attempt.expiresAtMs ?? null,
    durationMinutes: attempt.durationMinutes ?? null,
    answers: attempt.answers || {},
    flags: Array.isArray(attempt.flags) ? attempt.flags : [],
    strictForward: attempt.strictForward === true,
    unverifiedTiming: attempt.unverifiedTiming === true,
    // When an answer last reached the server, so a resuming client can tell
    // whether its own copy of the answers is newer (a tap that never got
    // through before the page closed). Null when nothing has been patched.
    updatedAtMs: millisOf(attempt.updatedAt),
    serverNowMs,
  };
}

/** A Firestore Timestamp, Date or number as epoch ms, or null. */
function millisOf(value) {
  if (value == null) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Answers a client may write onto a live attempt.
 *
 * §1: "Answers persist as they are given, debounced to the attempt document
 * and mirrored locally — never batched in memory until submit, because memory
 * is exactly what a reload destroys." So the runner PATCHES answers during the
 * exam, and this decides what that patch may contain: option indices for
 * questions on this paper, and nothing else. Never a score, never a status,
 * never a timestamp — those are the server's, and a client that could write
 * them could mark its own paper.
 */
function sanitizeAnswerPatch(patch, {questionIds}) {
  const known = new Set((questionIds || []).map(String));
  const out = {};
  Object.keys(patch || {}).forEach((k) => {
    const key = String(k);
    if (!known.has(key)) return;
    const v = patch[k];
    if (v === null) { out[key] = null; return; }  // deselecting is legitimate
    if (Number.isInteger(v) && v >= 0 && v < 64) out[key] = v;
  });
  return out;
}

/** Flags are question ids, deduped and bounded. Nothing else rides in. */
function sanitizeFlags(flags, {questionIds}) {
  const known = new Set((questionIds || []).map(String));
  const seen = new Set();
  (Array.isArray(flags) ? flags : []).forEach((f) => {
    const id = String(f);
    if (known.has(id)) seen.add(id);
  });
  return [...seen].slice(0, 500);
}

/**
 * Is this attempt still writable?
 *
 * The grace window is honoured here too, so a submission and a final answer
 * patch racing each other over a slow connection do not disagree about whether
 * the paper was still open.
 */
function attemptIsWritable(attempt, nowMs, graceSeconds = 20) {
  if (!attempt || attempt.status !== ATTEMPT_STATUS.IN_PROGRESS) return false;
  if (attempt.mode !== "exam") return true;   // practice has no clock
  const expires = Number(attempt.expiresAtMs);
  if (!Number.isFinite(expires)) return true;
  return nowMs <= expires + graceSeconds * 1000;
}

/**
 * How long the attempt took, for §4.2's `timeUsedSec`.
 *
 * Capped at the paper's duration: a submission that arrives inside the grace
 * window a moment after expiry would otherwise record 90m 07s on a 90-minute
 * paper, which reads as a bug every time anyone sees it.
 */
function timeUsedSeconds(attempt, submittedAtMs) {
  const start = Number(attempt?.startedAtMs);
  if (!Number.isFinite(start)) return 0;
  const used = Math.max(0, Math.floor((submittedAtMs - start) / 1000));
  const dur = Number(attempt?.durationMinutes);
  if (Number.isFinite(dur) && dur > 0) return Math.min(used, dur * 60);
  return used;
}

/**
 * The abandoned record (§4.2).
 *
 * "Abandoned attempts are written but carry NO SCORE and are excluded from
 * history, averages and weak-topic maths. They exist only so we can see in
 * PostHog how often children walk out and why."
 *
 * So this deliberately does not mark. Marking an abandoned attempt and then
 * filtering it out downstream is one forgotten filter away from a voided
 * paper appearing in a child's results.
 */
function buildAbandon(attempt, nowMs) {
  return {
    status: ATTEMPT_STATUS.ABANDONED,
    submittedAtMs: nowMs,
    timeUsedSec: timeUsedSeconds(attempt, nowMs),
    score: null,
    bySection: [],
    weakTopics: [],
  };
}

/**
 * The update that closes an attempt the learner never came back to.
 *
 * `expire` is an EXAM whose clock ran out with no submission reaching us (the
 * learner saw "Time is up!" but the hand-in failed, or the app was shut). It
 * is MARKED on the answers it holds, because those answers were given while
 * the paper was open and the learner was told time was up, not that the paper
 * was thrown away. `marked` is `markSubmission`'s answer for those answers;
 * without it (or for practice) nothing is scored. The status stays `expired`,
 * so the papers leaderboard, which counts `submitted` only, is unchanged.
 *
 * `finalize_other` (a live attempt in the OTHER mode) is closed `abandoned`
 * with no score, exactly as before.
 */
function staleFinalizeUpdate({attempt, action, nowMs, marked = null, resultFields = null}) {
  const expire = action === "expire";
  const update = {
    status: expire ? ATTEMPT_STATUS.EXPIRED : ATTEMPT_STATUS.ABANDONED,
    submittedAtMs: nowMs,
    timeUsedSec: timeUsedSeconds(attempt, nowMs),
  };
  if (expire && attempt?.mode === "exam" && marked && Number.isFinite(Number(marked.total))) {
    update.score = {right: marked.right, total: marked.total, percent: marked.percent};
    update.bySection = Array.isArray(marked.bySection) ? marked.bySection : [];
    update.weakTopics = Array.isArray(marked.weakTopics) ? marked.weakTopics : [];
    Object.assign(update, resultFields || {});
  }
  return update;
}

/**
 * What a marked EXAM carries so Home and My progress can count it by topic.
 *
 * The names are read by src/features/learnerHome/lib/paperResultsCore.js.
 * `topicScores` is built from `topicStatUpdates`, so it holds exactly the
 * questions that were marked: a withdrawn question and one nobody gave a topic
 * are left out, and a blank counts as wrong, as it does in the score.
 *
 * `paperIsOfficial` is false for a mock (and for a paper that states no
 * source), which is what keeps mocks out of the weak-topic lists. It is worked
 * out from the source, never read off the paper, as `startPaperAttempt`
 * (src/utils/pastPapers.js) does for a timed practice run.
 */
function examResultFields({paper, topicUpdates}) {
  const {OFFICIAL_SOURCES} = require("../pastPapersIndexHelpers");
  const scores = new Map();
  (Array.isArray(topicUpdates) ? topicUpdates : []).forEach((u) => {
    const label = String(u?.topic || "").trim();
    // Firestore refuses a field called __like_this__.
    if (!label || /^__.*__$/.test(label)) return;
    const seen = Number(u.seen) || 0;
    // Two topic ids can print the same name; the name is the key here.
    const at = scores.get(label) || {correct: 0, total: 0};
    at.correct += seen - (Number(u.wrong) || 0);
    at.total += seen;
    scores.set(label, at);
  });
  return {
    topicScores: Object.fromEntries(scores),
    subject: paper?.subject || null,
    grade: paper?.grade ?? null,
    paperTitle: paper?.title || null,
    paperSource: paper?.source || null,
    paperIsOfficial: OFFICIAL_SOURCES.includes(paper?.source),
  };
}

/**
 * The one line the results screen may say about the weekly board.
 *
 * Only for the case a learner cannot see for themselves: an on-time exam that
 * earned no points because an earlier full try of the same paper already
 * exists. Every other outcome (practice, offline, not signed up for the board,
 * a write that failed) says nothing, because either the screen already says
 * it or there is nothing true and useful to add.
 */
function boardNoteFor(boardResult) {
  const {NOT_FIRST_TRY} = require("../papersLeaderboard/papersLeaderboardCore").NOT_BOARDED;
  return boardResult && boardResult.reason === NOT_FIRST_TRY ? "not-first-try" : null;
}

/**
 * The weekly-board points this hand-in really earned, or null. Only what the
 * board reports as written: a learner who is not on the board (consent,
 * privacy, a later try, a failed write) is never told about points.
 */
function boardPointsFor(boardResult) {
  const points = Number(boardResult?.points);
  return boardResult?.written === true && Number.isInteger(points) && points > 0 ? points : null;
}

/**
 * What `savePracticeProgress` writes, and whether it overwrites or merges.
 *
 * A current client sends the WHOLE answered map of the run on screen with
 * `replace: true`, so a new run of the same paper starts the cursor again
 * instead of piling onto the last run's answers, and says `finished: true`
 * when the learner reached the end. An older app build sends one answer at a
 * time with no `replace`, and keeps the merge it always had.
 */
function practiceProgressWrite({uid, paperId, data, questionIds}) {
  const answered = sanitizeAnswerPatch(data?.answered, {questionIds});
  const n = Number(data?.lastQuestionN);
  const count = (questionIds || []).length;
  const doc = {
    learnerId: uid,
    paperId,
    lastQuestionN: Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), count) : 0,
    answered: Object.fromEntries(Object.entries(answered).filter(([, v]) => v !== null)),
  };
  const replace = data?.replace === true;
  if (replace) doc.finished = data?.finished === true;
  return {doc, merge: !replace};
}

/**
 * The answers a new PRACTICE run opens with.
 *
 * Starting an exam closes the live practice run on that paper, but practice
 * promises "your place is saved as you go", and the Papers list goes on
 * offering to carry it on from its cursor document. So the next practice run
 * takes its answers from there.
 *
 * Only a run KNOWN to be unfinished: `finished: false` is written by clients
 * that also say when a run ends. A cursor without the field (an older build)
 * may be a finished run, and one with every question answered is over.
 */
function practiceSeedAnswers({progress, questionIds}) {
  if (!progress || progress.finished !== false) return {};
  const clean = sanitizeAnswerPatch(progress.answered, {questionIds});
  const answers = Object.fromEntries(Object.entries(clean).filter(([, v]) => v !== null));
  return Object.keys(answers).length < (questionIds || []).length ? answers : {};
}

/**
 * The entitlement read, kept deliberately small and local.
 *
 * It mirrors `hasPremiumAccess` (src/engines/payment-engine/subscriptionConfig.js),
 * a browser module this runtime cannot import, and `hasValidEntitlement()` in
 * firestore.rules: a paid flag AND (an explicit lifetime grant OR a
 * `subscriptionExpiry` still in the future).
 *
 * The expiry is the whole control, because nothing ever clears the paid flags
 * — no cron flips `premium` back at the end of a period. This used to read
 * `subscriptionExpiresAt` / `premiumUntil` / `planExpiresAt`, none of which any
 * activation path writes (activation writes `subscriptionExpiry`), and then
 * fall back to the flags alone — so every learner who had EVER paid kept
 * server-side exam access forever after their plan lapsed.
 *
 * An unreadable or absent expiry is NOT premium unless the grant is lifetime,
 * which fails closed toward practice — and practice is a real, complete,
 * useful thing to be failed closed into.
 */
function hasEntitlement(profile, nowMs = Date.now()) {
  if (!profile) return false;
  // `superAdmin` is the spelling the rest of the product uses
  // (src/utils/permissions.js, teacherTools/usageMeter.js); `super_admin` is
  // kept because it was accepted here before and costs nothing.
  if (profile.role === "admin" || profile.role === "superAdmin" ||
      profile.role === "super_admin") return true;
  // The opt-in learner free trial (functions/learnerTrial/) is full access
  // while learnerTrialEndsAt is in the future, with no paid flags written.
  if (require("../learnerTrial/learnerTrialCore").hasActiveLearnerTrial(profile, nowMs)) return true;
  const paidFlag =
    profile.premium === true ||
    profile.isPremium === true ||
    profile.paymentStatus === "active" ||
    profile.subscriptionStatus === "active" ||
    profile.plan === "premium";
  if (!paidFlag) return false;
  if (profile.subscriptionLifetime === true) return true;
  const until = profile.subscriptionExpiry;
  let ms = NaN;
  if (until && typeof until.toMillis === "function") ms = until.toMillis();
  else if (until instanceof Date) ms = until.getTime();
  else if (until != null) ms = Number(new Date(until).getTime());
  return Number.isFinite(ms) && ms > nowMs;
}

module.exports = {
  ATTEMPT_STATUS,
  TERMINAL_STATUSES,
  attemptDocId,
  practiceProgressId,
  topicStatId,
  decideStart,
  attemptClockHasRunOut,
  staleFinalizeUpdate,
  examResultFields,
  boardNoteFor,
  boardPointsFor,
  practiceProgressWrite,
  practiceSeedAnswers,
  buildAttempt,
  attemptSummary,
  sanitizeAnswerPatch,
  sanitizeFlags,
  attemptIsWritable,
  timeUsedSeconds,
  buildAbandon,
  hasEntitlement,
};
