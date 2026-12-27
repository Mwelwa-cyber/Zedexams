"use strict";

/**
 * teacherTrialCore — pure decisions behind the Free starter.
 *
 * The Free starter (2026-12-27) is what the free teacher trial became: a set
 * number of papers (STARTER_PAPERS) counted in total, with no days. It keeps
 * the trial's fields (teacherPlan "trial", teacherTrialStartedAt, ...) and adds
 * teacherTrialKind "papers". A trial WITHOUT that kind is an old 3-day one: it
 * runs to its date and nothing here starts another.
 *
 * Three callers:
 *   - onUserCreated.js offers it on document creation, resolveTeacherTrialGrant().
 *   - existingTeacherOffer.js starts it on the teacher's tap.
 *   - expiryReminder.js decides who gets which email. A starter's end is set
 *     only when its last paper is made; it closes the downloads.
 *
 * No Firestore, no clock of its own (`now` is always passed in) — same
 * pattern as functions/guardianConsent/userAgeBootstrapCore.js, for the same
 * reason: the boundary cases (day math, the reminder window) are testable
 * under plain `node` instead of argued about against a live emulator.
 */

const {
  PLAN_LIMITS,
  STARTER_KIND,
  STARTER_NAME,
  STARTER_DOWNLOAD_DAYS,
  STARTER_FOR_PAST_TRIALS,
  starterPapersText,
  normalizeTeacherPlan,
} = require("../teacherTools/teacherPlans");
const {PLANS} = require("../plans");

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

// How long before teacherTrialEndsAt the reminder email may fire, and how
// long a firing is remembered before another window would otherwise re-fire
// it. One email per trial: the window is wide (48h) precisely so a daily
// cron catches every trial exactly once even if a run is missed — narrower
// would risk a trial ending inside the gap between two runs with no email
// sent at all.
const REMINDER_WINDOW_HOURS = 48;

/**
 * Should this freshly-created user document be granted a free trial?
 *
 * Only ever fires for a brand-new `teacher` role document with no plan
 * already on it — the second condition is the idempotency guard: this is
 * called from an onCreate trigger, which by construction only ever sees a
 * document once, but a defensive check costs nothing and means a future
 * caller (a repair script, a retried event) can never grant a second trial
 * on top of a plan a payment already set.
 *
 * @param {object} user   The users/{uid} document as written at create time.
 * @return {{teacherPlan: 'trial', teacherTrialKind: 'papers'}|null}
 */
function resolveTeacherTrialGrant(user) {
  if (!user || typeof user !== "object") return null;
  if (user.role !== "teacher") return null;
  // Anything already on teacherPlan — including a value from an admin grant
  // flow (bulk demo trials, a Google Play purchase mid-flight) — means this
  // account already has a plan decision made for it. Never overwrite one.
  if (user.teacherPlan !== undefined && user.teacherPlan !== null) return null;

  return {
    teacherPlan: "trial",
    teacherTrialKind: STARTER_KIND,
  };
}

/**
 * The key for one free trial per school (STARTER_ONE_PER_SCHOOL, off since
 * 2026-12-27; still stamped, so it can be turned back on). The only detail
 * a teacher signup gives that two accounts at one school share is the free
 * text `school` field, so the key is that text made comparable: lower case,
 * punctuation and extra spaces dropped, and the word "school" removed, so
 * "SANGA SECONDARY SCHOOL", "Sanga Secondary School." and "sanga secondary"
 * all match. It does NOT treat "Sanga Sec" and "Sanga Secondary" as one, and
 * an empty school gives no key (the trial is then granted as before).
 *
 * @param {string} school
 * @return {string|null}
 */
function schoolTrialKey(school) {
  if (typeof school !== "string") return null;
  const key = school
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && w !== "school" && w !== "schools")
    .join(" ");
  return key.length >= 3 ? key : null;
}

/**
 * Is this teacher's trial due its one "ending soon" reminder?
 *
 * All three must hold: the plan is (still, literally) 'trial', the recorded
 * end falls inside the reminder window ahead of `now`, and no reminder has
 * been sent yet. A trial already reminded, already converted (teacherPlan
 * moved on to 'pro'/'max'), or already lapsed (end is in the past — the
 * daily cron will have had an earlier, timely run inside the window; a
 * missed window is not backfilled, since "your trial ended already" is not
 * the message this reminder exists to send) is never due again.
 *
 * @param {object} user  users/{uid} fields: teacherPlan, teacherTrialEndsAtMs,
 *   teacherTrialReminderSentAtMs (all already unwrapped from Firestore
 *   Timestamps by the caller — this function takes plain numbers so it stays
 *   dependency-free).
 * @param {Date} [now]
 * @return {boolean}
 */
function isTrialReminderDue(user, now = new Date()) {
  if (!user || typeof user !== "object") return false;
  if (user.teacherPlan !== "trial") return false;
  if (user.teacherTrialReminderSentAtMs) return false;
  const endsAtMs = Number(user.teacherTrialEndsAtMs);
  if (!Number.isFinite(endsAtMs)) return false;
  const nowMs = now.getTime();
  // A starter's end is written when its last paper is made, so its first email
  // is due from that moment. An old 3-day trial's is due near its end.
  const windowMs = user.teacherTrialKind === STARTER_KIND ?
    STARTER_DOWNLOAD_DAYS * MS_PER_DAY :
    REMINDER_WINDOW_HOURS * 60 * 60 * 1000;
  return endsAtMs > nowMs && endsAtMs - nowMs <= windowMs;
}

/**
 * How many whole days remain until `endsAtMs`, floored at 1 — the reminder
 * copy always says "ends soon" language a teacher can act on ("tomorrow",
 * "in 2 days"), never "in 0 days" or a negative count from a rounding edge.
 */
/**
 * The slice of users the reminder cron should READ: trials ending inside the
 * widest reminder window, i.e. (now, now + STARTER_DOWNLOAD_DAYS days].
 *
 * The cron used to select `teacherPlan == "trial"` with a 500-row cap. Nothing
 * resets teacherPlan when a trial ends, so every expired trial stays "trial"
 * forever and keeps matching; once 500 teachers had ever trialled, each run
 * read the same 500 (by document order) and newer trials silently never got
 * their reminder. A range on the END DATE reads only trials that can be due,
 * which is a handful a day however many have ever existed. isTrialReminderDue
 * still makes the final call (teacherPlan, already-sent, exact window).
 */
function trialReminderQueryWindow(now = new Date()) {
  const fromMs = now.getTime();
  return {fromMs, toMs: fromMs + Math.max(
      REMINDER_WINDOW_HOURS * 60 * 60 * 1000,
      STARTER_DOWNLOAD_DAYS * MS_PER_DAY,
  )};
}

function daysRemaining(endsAtMs, now = new Date()) {
  const ms = Number(endsAtMs) - now.getTime();
  return Math.max(1, Math.ceil(ms / MS_PER_DAY));
}

/**
 * The trial-ending reminder email, as plain data — no nodemailer, no
 * Firebase, so the copy is reviewable and testable without sending anything.
 *
 * @param {{displayName?: string, endsAtMs: number, now?: Date}} params
 * @return {{subject: string, text: string, html: string}}
 */
function buildTrialReminderEmail({displayName, endsAtMs, now = new Date()}) {
  const days = daysRemaining(endsAtMs, now);
  const name = (displayName || "").trim() || "there";
  const dayWord = days === 1 ? "tomorrow" : `in ${days} days`;
  const subject = days === 1
    ? "Your ZedExams trial ends tomorrow"
    : `Your ZedExams trial ends in ${days} days`;

  const text = [
    `Hi ${name},`,
    "",
    `Your free trial of ZedExams Pro ends ${dayWord}. `
      + "After that your account moves to the Free plan, and the tools you've "
      + "been using (AI lesson plans, schemes of work, assessments, downloads) "
      + "go back to the Free allowance.",
    "",
    "Keep everything you've had this week — upgrade any time from My Subscription:",
    "https://zedexams.com/teacher/subscription",
    "",
    "— The ZedExams team",
  ].join("\n");

  const html = `
    <p>Hi ${escapeHtml(name)},</p>
    <p>Your free trial of ZedExams Pro ends ${escapeHtml(dayWord)}.
    After that your account moves to the Free plan, and the tools you've been using
    (AI lesson plans, schemes of work, assessments, downloads) go back to the Free allowance.</p>
    <p><a href="https://zedexams.com/teacher/subscription">Keep everything you've had this week — upgrade any time</a>.</p>
    <p>— The ZedExams team</p>
  `.trim();

  return {subject, text, html};
}

// ── The day-before ("last day") email ──────────────────────────────────
// A SECOND email (operator decision, 2026-12-14), on top of the "ends soon"
// one above. The 08:00 UTC daily cron passes through the last 24 hours of
// every trial exactly once, so the band (0, LAST_DAY_WINDOW_HOURS] catches
// each trial in one run. It goes only to a trial that already had the first
// email at least MIN_GAP_HOURS earlier, so nobody gets both in one morning
// (a trial whose first email was itself sent inside the last day gets one).
const LAST_DAY_WINDOW_HOURS = 24;
const LAST_DAY_MIN_GAP_HOURS = 12;

/**
 * @param {object} user  teacherPlan, teacherTrialEndsAtMs,
 *   teacherTrialReminderSentAtMs, teacherTrialLastDayReminderSentAtMs
 *   (plain millis, unwrapped by the caller).
 * @param {Date} [now]
 * @return {boolean}
 */
function isTrialLastDayReminderDue(user, now = new Date()) {
  if (!user || typeof user !== "object") return false;
  if (user.teacherPlan !== "trial") return false;
  if (user.teacherTrialLastDayReminderSentAtMs) return false;
  const firstSentMs = Number(user.teacherTrialReminderSentAtMs);
  if (!Number.isFinite(firstSentMs) || firstSentMs <= 0) return false;
  const endsAtMs = Number(user.teacherTrialEndsAtMs);
  if (!Number.isFinite(endsAtMs)) return false;
  const nowMs = now.getTime();
  if (nowMs - firstSentMs < LAST_DAY_MIN_GAP_HOURS * 60 * 60 * 1000) return false;
  return endsAtMs > nowMs && endsAtMs - nowMs <= LAST_DAY_WINDOW_HOURS * 60 * 60 * 1000;
}

// "11:05 on Wednesday 16 December", Zambia time.
function formatZambiaTime(ms) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lusaka"});
  const day = d.toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lusaka"});
  return `${time} on ${day}`;
}

// What Pro gives a month and its price, from the plan catalogue. Only tools a
// teacher can open are named.
function proOffer() {
  const pro = PLAN_LIMITS.pro;
  return {
    price: PLANS.pro_monthly.priceZMW,
    gives: `${pro.lesson_plan} lesson plans, ${pro.scheme_of_work} schemes of work ` +
      `and ${pro.assessment} full test papers a month`,
  };
}

/**
 * The Free starter's two emails, as plain data. `lastDay` false: every paper is
 * made, sent the morning after. true: the downloads close today or tomorrow.
 *
 * @param {{displayName?: string, endsAtMs: number, lastDay?: boolean}} params
 * @return {{subject: string, text: string, html: string}}
 */
function buildStarterEmail({displayName, endsAtMs, lastDay = false}) {
  const name = (displayName || "").trim() || "there";
  const when = formatZambiaTime(endsAtMs);
  const {gives, price} = proOffer();
  const subject = lastDay ?
    "Last day to download your free ZedExams papers" :
    "You've made all your free ZedExams papers";
  const opening = lastDay ?
    `Today is the last day to download and print the papers from your ${STARTER_NAME}. Downloads close at ${when} (Zambia time).` :
    `You've made the ${starterPapersText()} in your ${STARTER_NAME}. You can download and print them until ${when} (Zambia time).`;
  const after = "Your papers stay in My Library after that. To make and download more, choose a plan.";
  const text = [
    `Hi ${name},`,
    "",
    opening,
    "",
    after,
    "",
    `Pro gives you ${gives}, for K${price} a month.`,
    "Upgrade any time from My Subscription:",
    "https://zedexams.com/teacher/subscription",
    "",
    "— The ZedExams team",
  ].join("\n");
  const html = `
    <p>Hi ${escapeHtml(name)},</p>
    <p>${escapeHtml(opening)}</p>
    <p>${escapeHtml(after)}</p>
    <p>Pro gives you ${escapeHtml(gives)}, for K${escapeHtml(String(price))} a month.</p>
    <p><a href="https://zedexams.com/teacher/subscription">Upgrade from My Subscription</a></p>
    <p>— The ZedExams team</p>
  `.trim();
  return {subject, text, html};
}

/**
 * The last-day email, as plain data. Names what Pro gives each month and its
 * price, read from the plan catalogue rather than typed in, so a price or
 * limit change can't leave the email saying something else.
 *
 * @param {{displayName?: string, endsAtMs: number}} params
 * @return {{subject: string, text: string, html: string}}
 */
function buildTrialLastDayEmail({displayName, endsAtMs}) {
  const name = (displayName || "").trim() || "there";
  const when = formatZambiaTime(endsAtMs);
  const {gives, price} = proOffer();
  const subject = "Last day of your ZedExams trial";
  const text = [
    `Hi ${name},`,
    "",
    `Your free ZedExams trial ends at ${when} (Zambia time). After that your account moves to the Free plan.`,
    "",
    `Pro gives you ${gives}, for K${price} a month.`,
    "Upgrade any time from My Subscription:",
    "https://zedexams.com/teacher/subscription",
    "",
    "— The ZedExams team",
  ].join("\n");
  const html = `
    <p>Hi ${escapeHtml(name)},</p>
    <p>Your free ZedExams trial ends at ${escapeHtml(when)} (Zambia time). After that your account moves to the Free plan.</p>
    <p>Pro gives you ${escapeHtml(gives)}, for K${escapeHtml(String(price))} a month.</p>
    <p><a href="https://zedexams.com/teacher/subscription">Upgrade from My Subscription</a></p>
    <p>— The ZedExams team</p>
  `.trim();
  return {subject, text, html};
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * ── The existing-teacher trial offer ────────────────────────────────────
 *
 * A SECOND way onto the exact same trial `resolveTeacherTrialGrant` above
 * grants automatically on signup — for teacher accounts that predate that
 * grant (or otherwise never received one), offered as something the teacher
 * opts into rather than something that happens to their account. It reuses
 * every field the signup trial already writes (teacherPlan,
 * teacherTrialEndsAt, teacherTrialStartedAt) — an account that has ever had
 * EITHER kind of trial, or ever paid, is excluded regardless of which
 * mechanism wrote those fields, because both write into the same canonical
 * schema. Nothing here creates a parallel entitlement system.
 *
 * The only NEW field is `users/{uid}.teacherTrialOffer` — an audit/display
 * object, never the source of truth for access. Whether a teacher currently
 * HAS trial access is decided the exact same way it always has been:
 * teacherPlan === 'trial' && teacherTrialEndsAt in the future (see
 * resolveTeacherPlan in src/engines/payment-engine/teacherPlans.js and
 * getUserPlanContext in functions/teacherTools/usageMeter.js). Deliberately
 * named *Offer* rather than reusing `teacherTrial*` as a prefix so it reads
 * as clearly distinct from the pre-existing flat teacherTrialEndsAt /
 * teacherTrialStartedAt / teacherTrialReminderSentAt fields it sits beside.
 */

const EXISTING_TEACHER_OFFER_SOURCE = "existing_teacher_offer";

// 'expired' and 'redeemed' are deliberately never WRITTEN by anything below
// — see resolveExistingTeacherTrialActivation's doc comment. They exist here
// so callers have one place to spell the whole vocabulary a stored or
// derived status can take.
const TEACHER_TRIAL_OFFER_STATUS = {
  INELIGIBLE: "ineligible",
  AVAILABLE: "available",
  ACTIVE: "active",
  EXPIRED: "expired",
  REDEEMED: "redeemed",
};

/** Is an old 3-day trial (no teacherTrialKind) still inside its dates? */
function isDatedTrialRunning(user, now = new Date()) {
  if (user.teacherPlan !== "trial" || user.teacherTrialKind === STARTER_KIND) return false;
  const endsAtMs = toMillis(user.teacherTrialEndsAt);
  return endsAtMs !== null && endsAtMs > now.getTime();
}

/** Is this teacher's Free starter open: papers left, or downloads not closed? */
function isStarterRunning(user, now = new Date()) {
  if (user.teacherPlan !== "trial" || user.teacherTrialKind !== STARTER_KIND) return false;
  const endsAtMs = toMillis(user.teacherTrialEndsAt);
  return endsAtMs === null || endsAtMs > now.getTime();
}

/**
 * Is this teacher eligible for the existing-teacher trial offer, right now?
 *
 * Called from two places that must never disagree: the backfill script (to
 * decide who gets `teacherTrialOffer.status = 'available'`) and the
 * activation callable (to RE-CHECK live at the moment of the click, since a
 * stored 'available' flag can go stale between the offer and the tap — a
 * teacher could subscribe, or an admin could grant a plan, in between).
 *
 * @param {object} user   users/{uid} as read from Firestore.
 * @param {Date} [now]
 * @return {{eligible: true}|{eligible: false, reason: string}}
 */
function resolveExistingTeacherTrialEligibility(user, now = new Date()) {
  if (!user || typeof user !== "object") return {eligible: false, reason: "no-profile"};
  if (user.role !== "teacher") return {eligible: false, reason: "not-a-teacher"};

  // One Free starter per account, ever. Its activation stamps teacherTrialKind
  // and nothing clears it.
  if (user.teacherTrialKind === STARTER_KIND) return {eligible: false, reason: "trial-already-used"};

  // An old 3-day trial (no kind). While it runs, it is left to run. Once over,
  // its teacher may take the starter once, because the monthly Free allowance
  // they were left with has closed (STARTER_FOR_PAST_TRIALS).
  const hadDatedTrial = Boolean(user.teacherTrialStartedAt) ||
    normalizeTeacherPlan(user.teacherPlan) === "trial";
  if (hadDatedTrial) {
    if (isDatedTrialRunning(user, now)) return {eligible: false, reason: "trial-running"};
    if (!STARTER_FOR_PAST_TRIALS) return {eligible: false, reason: "trial-already-used"};
  }

  // Never paid — spec: "unless existing business rules explicitly allow
  // them to receive a trial". No such rule exists anywhere in this codebase
  // today (teacherPlanActivatedAt has exactly one writer,
  // functions/subscriptionActivation.js, and nothing re-offers a trial once
  // it's set), so the safe default is to require the teacher has NEVER paid.
  if (user.teacherPlanActivatedAt) return {eligible: false, reason: "previously-paid"};

  const plan = normalizeTeacherPlan(user.teacherPlan);
  if (plan === "pro" || plan === "max") {
    // Reachable only for a record with a paid tier but no activation stamp
    // (defence in depth — every real writer of pro/max also stamps
    // teacherPlanActivatedAt, which is already refused above).
    const exp = toMillis(user.teacherPlanExpiresAt);
    if (!exp || exp > now.getTime()) return {eligible: false, reason: "active-paid-plan"};
  }
  return {eligible: true};
}

/**
 * The activation DECISION for the existing-teacher trial offer, given the
 * user doc as read INSIDE a Firestore transaction and the function's own
 * clock. Pure — the transaction handler (functions/teacherTrial/
 * existingTeacherOffer.js) does no deciding of its own, only applies
 * whatever this returns; that split is what makes the decision unit-
 * testable without a Firestore transaction in play.
 *
 * Idempotent by construction: the FIRST check is "is a starter (or an old
 * 3-day trial) already running", ahead of eligibility — a retried transaction
 * (Firestore's own optimistic-concurrency retry on a conflicting write), a
 * second tap before the button disabled, or a second device hitting the
 * callable a moment later all read the post-grant document and take this
 * branch, returning the SAME grant rather than re-deciding eligibility
 * (which would now reject them, since the grant itself set
 * teacherTrialKind). Multiple concurrent callers therefore converge on
 * exactly one grant, never zero and never two.
 *
 * `status` is written as 'active' and NEVER updated to 'expired' by
 * anything in this codebase — the same design `resolveTeacherPlan` already
 * uses for `teacherPlan` itself ("teacherPlan stays the literal string
 * 'trial' after it ends — nothing ever clears it"). Whether the grant is
 * still LIVE is always read off `teacherTrialEndsAt` compared to now, never
 * off a stored status a cron might have failed to update; callers that want
 * a display-ready status (offer / active / expired) derive it themselves
 * from teacherPlan + teacherTrialEndsAt, exactly like every other trial/plan
 * surface in this codebase already does.
 *
 * @param {object} user
 * @param {Date} [now]
 * @return {{outcome: 'granted', teacherTrialKind: 'papers', teacherTrialEndsAtMs: null,
 *            preserveOfferedAt: (import('firebase-admin').firestore.Timestamp|null)}
 *          |{outcome: 'already-active', teacherTrialEndsAtMs: number|null}
 *          |{outcome: 'ineligible', reason: string}}
 */
function resolveExistingTeacherTrialActivation(user, now = new Date()) {
  if (!user || typeof user !== "object") {
    return {outcome: "ineligible", reason: "no-profile"};
  }

  const offer = user.teacherTrialOffer;
  if (isStarterRunning(user, now) || isDatedTrialRunning(user, now)) {
    return {
      outcome: "already-active",
      teacherTrialKind: user.teacherTrialKind || null,
      teacherTrialEndsAtMs: toMillis(user.teacherTrialEndsAt),
    };
  }

  const eligibility = resolveExistingTeacherTrialEligibility(user, now);
  if (!eligibility.eligible) {
    return {outcome: "ineligible", reason: eligibility.reason};
  }

  return {
    outcome: "granted",
    teacherTrialKind: STARTER_KIND,
    teacherTrialEndsAtMs: null,
    // A prior 'available' offer records WHEN the teacher became eligible
    // (offeredAt) — that moment predates activation and must not be
    // overwritten by it. Absent (no prior offer doc — e.g. an admin-driven
    // one-off grant with no backfill pass behind it), the handler stamps a
    // fresh server timestamp instead.
    preserveOfferedAt: (offer && offer.offeredAt) || null,
  };
}

/**
 * What the backfill script should stamp onto `users/{uid}.teacherTrialOffer`
 * for one teacher — or that nothing should be written at all.
 *
 * Idempotent by construction: a document that ALREADY carries a
 * teacherTrialOffer object is always 'skip' — re-running the backfill must
 * never clobber 'active' history a real activation wrote, and must not
 * silently flip someone the backfill already ruled ineligible.
 *
 * Ambiguous data reports 'ambiguous' rather than guessing — a teacher role
 * with a teacherPlan value that is neither empty/'free' nor something
 * normalizeTeacherPlan recognises is unreadable, and an unreadable record
 * must never resolve to "eligible" by default.
 *
 * @param {object} user
 * @param {Date} [now]
 * @return {{decision: 'skip'|'ambiguous'|'eligible'|'ineligible', reason?: string}}
 */
function resolveTeacherTrialOfferBackfillDecision(user, now = new Date()) {
  if (!user || typeof user !== "object") return {decision: "skip", reason: "no-profile"};
  if (user.teacherTrialOffer) return {decision: "skip", reason: "already-marked"};
  if (user.role !== "teacher") return {decision: "skip", reason: "not-a-teacher"};

  const rawPlan = user.teacherPlan;
  const hasRawPlan = rawPlan !== undefined && rawPlan !== null;
  if (hasRawPlan && rawPlan !== "free" && normalizeTeacherPlan(rawPlan) === null) {
    return {decision: "ambiguous", reason: `unrecognised teacherPlan value: ${JSON.stringify(rawPlan)}`};
  }

  const eligibility = resolveExistingTeacherTrialEligibility(user, now);
  if (eligibility.eligible) return {decision: "eligible"};
  return {decision: "ineligible", reason: eligibility.reason};
}

module.exports = {
  LAST_DAY_WINDOW_HOURS,
  LAST_DAY_MIN_GAP_HOURS,
  isTrialLastDayReminderDue,
  buildTrialLastDayEmail,
  buildStarterEmail,
  isDatedTrialRunning,
  isStarterRunning,
  schoolTrialKey,
  REMINDER_WINDOW_HOURS,
  resolveTeacherTrialGrant,
  isTrialReminderDue,
  trialReminderQueryWindow,
  daysRemaining,
  buildTrialReminderEmail,
  EXISTING_TEACHER_OFFER_SOURCE,
  TEACHER_TRIAL_OFFER_STATUS,
  resolveExistingTeacherTrialEligibility,
  resolveExistingTeacherTrialActivation,
  resolveTeacherTrialOfferBackfillDecision,
};
