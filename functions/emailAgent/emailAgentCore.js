"use strict";

/**
 * emailAgentCore — Posta, the email agent's pure decisions.
 *
 * Posta drafts these kinds of email for learners and teachers:
 *   • welcome  — once per account, in the first week after sign-up;
 *   • reminder — learners: once per lapse, when an engaged learner went
 *                quiet 14–45 days ago (Anchor's cohort);
 *                teachers: once, 14–45 days after sign-up, a short "what
 *                you can do this week" note;
 *   • feedback — TEACHERS ONLY: once, 7–13 days after sign-up, "how is it
 *                going?", asking them to reply;
 *   • missyou  — TEACHERS ONLY: "we miss you", when a teacher's account has
 *                not been used for MISSYOU_MIN_IDLE_DAYS (judged by Firebase
 *                Auth's last token refresh, which happens while the app is
 *                open). At most once every MISSYOU_REPEAT_DAYS.
 *   • holiday  — a greeting a few days before each Zambian public holiday:
 *                one GROUP draft for all teachers and one for all learners
 *                (./holidays.js has the days and the words). Never sent by
 *                Auto, and not sendable once the holiday is over.
 * The two teacher-only kinds are never drafted for, or sent to, a learner
 * or a parent: checkRecipient refuses them for any role but teacher.
 *
 * When the person has done something useful on ZedExams (see ./activityCore.js:
 * an unfinished note, a weak topic, a streak; for teachers what they made
 * with the AI tools), the welcome/reminder names it and offers ONE next step.
 * With nothing to say it falls back to the general email, word for word.
 *
 * Nothing is sent from here. Every draft lands in `emailDrafts` with status
 * `pending` and waits for an admin to approve it in /admin/email-drafts —
 * unless an admin has switched the agent to Auto
 * (agentControl/emailAgent.autoSend === true), which is OFF by default and
 * only an admin can turn on.
 *
 * Who may be emailed is decided here, once, and re-checked at send time
 * against the fresh user document (someone may unsubscribe between the draft
 * and the approval):
 *   • role learner or teacher, a usable address, not suspended/deleted;
 *   • the user's own notification preferences allow email for the category
 *     (`emailEnabled` — the same switch the unsubscribe link turns off);
 *   • a learner who is a minor (anything but an explicit `isMinor: false`)
 *     is NEVER emailed. Their welcome and reminder go to their PARENT
 *     instead, worded for a parent: the address the child gave for the
 *     parent-consent request (`guardian.contact` when its channel is email),
 *     or else a linked parent account's email (`parentLinks`). No parent
 *     email, a parent who declined the account, or a parent who pressed
 *     "Stop these emails" (`guardian.emailOptOut`) means no email.
 *
 * No firebase-admin, no clock of its own: `now` is always passed in, so the
 * boundaries test under plain `node` (emailAgentCore.test.js).
 */

const {emailEnabled} = require("../notifications/notificationPrefsCore");

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const SITE = "https://zedexams.com";
const UNSUBSCRIBE_PATH = "/api/email/unsubscribe";

// "custom" is an email an admin wrote themselves in /admin/email-drafts
// ("Write email"). It is never drafted by the schedule and never sent by
// Auto: it waits in the same queue for the same Approve.
// "incident" is the "sorry, it is fixed now" email to someone a problem on
// our side hit (functions/incidents/). It is drafted only when an admin marks
// the problem fixed, and it is never sent by Auto (NEVER_AUTO_KINDS).
// "newsletterwelcome" is the first email to someone who typed their address
// into the newsletter box on the landing page (newsletterSubscribers, see
// functions/newsletter.js). Anyone can type any address into a public form,
// so it is never sent by Auto: an admin approves each one.
const KINDS = ["welcome", "reminder", "custom", "feedback", "missyou", "paymentfixed", "incident",
  "newsletterwelcome", "holiday"];
// Kinds that only ever go to a teacher's own address.
const TEACHER_ONLY_KINDS = ["feedback", "missyou"];
// Kinds Auto never sends, whatever agentControl/emailAgent.autoSend says:
// each one waits for an admin's Approve.
const NEVER_AUTO_KINDS = ["custom", "paymentfixed", "incident", "newsletterwelcome", "holiday"];
const ROLES = ["learner", "teacher"];

// An email an admin writes to a group is sent in batches: one press of
// "Approve & send" sends at most GROUP_BATCH, so one call stays well inside
// the callable's timeout and the mailbox's sending limits. A group larger
// than GROUP_MAX is refused when it is written.
const GROUP_BATCH = 100;
const GROUP_MAX = 5000;

// The groups an admin can write to. A learner group may be narrowed to one
// grade (users.grade is stored as a number or a string, so it is compared as
// a string). "newsletter" is everyone on the landing page's newsletter list
// who has not unsubscribed (newsletterSubscribers, not users).
const GROUP_ROLES = {teachers: "teacher", learners: "learner", newsletter: "subscriber"};
const SUBSCRIBER_ROLE = "subscriber";

// Welcome only accounts created in the last WELCOME_WINDOW_DAYS: an account
// that has been using the product for months is not "new", and a sudden
// "Welcome to ZedExams!" would read as a mistake.
const WELCOME_WINDOW_DAYS = 7;
// Teachers' one reminder: between these many days after sign-up.
const TEACHER_REMINDER_MIN_DAYS = 14;
const TEACHER_REMINDER_MAX_DAYS = 45;

// Teachers' feedback email: once, between these many days after sign-up
// (after the welcome week, before the 14-day reminder).
const FEEDBACK_MIN_DAYS = 7;
const FEEDBACK_MAX_DAYS = 13;

// Teachers' "we miss you" email.
//   • the account is at least MISSYOU_MIN_ACCOUNT_DAYS old, so a new
//     teacher's first weeks are left to welcome / feedback / reminder;
//   • the app has not been used for MISSYOU_MIN_IDLE_DAYS, but for no more
//     than MISSYOU_MAX_IDLE_DAYS (past that the account is long gone, and a
//     sudden email would read as spam);
//   • never twice within MISSYOU_REPEAT_DAYS, and never within
//     MISSYOU_QUIET_DAYS of any other Posta email to the same teacher;
//   • at most MISSYOU_MAX_PER_RUN in one run, so the first run after this
//     ships cannot turn into a flood.
const MISSYOU_MIN_ACCOUNT_DAYS = 30;
const MISSYOU_MIN_IDLE_DAYS = 14;
const MISSYOU_MAX_IDLE_DAYS = 180;
const MISSYOU_REPEAT_DAYS = 60;
const MISSYOU_QUIET_DAYS = 14;
const MISSYOU_MAX_PER_RUN = 25;
// The feedback email waits until no other Posta email went out in the last
// FEEDBACK_QUIET_DAYS (it is tried again next day, inside its window).
const FEEDBACK_QUIET_DAYS = 5;

// Per-run caps, so one run can never turn into a flood of drafts (or, in
// Auto, of emails).
const MAX_DRAFTS_PER_RUN = 100;

const SUBJECT_MAX = 150;
const BODY_MAX = 5000;

const STATUSES = ["pending", "sending", "sent", "rejected", "failed", "skipped"];

// The categories the user's own switches are checked against.
const CATEGORY = {
  welcome: "announcements",
  reminder_learner: "learning",
  reminder_teacher: "announcements",
  incident: "payments",
};

function categoryFor(kind, role) {
  if (kind === "incident") return CATEGORY.incident;
  if (kind === "welcome" || kind === "custom" || kind === "paymentfixed") return CATEGORY.welcome;
  if (TEACHER_ONLY_KINDS.includes(kind)) return CATEGORY.reminder_teacher;
  return role === "learner" ? CATEGORY.reminder_learner : CATEGORY.reminder_teacher;
}

function toMillis(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : null;
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

function cleanEmail(value) {
  const e = typeof value === "string" ? value.trim() : "";
  if (!e || e.length > 254 || !EMAIL_RE.test(e)) return "";
  return e;
}

// Many teachers sign up as "Mrs Banda" or "Mr. Phiri". "Hi Mrs," reads as a
// mistake, so a title keeps the word after it: "Hi Mrs Banda,".
const TITLE_RE = /^(mr|mrs|ms|miss|madam|madame|dr|sir|teacher|tr|prof|rev|pastor)\.?$/i;

function firstName(displayName) {
  const n = typeof displayName === "string" ? displayName.trim() : "";
  if (!n) return "";
  const words = n.split(/\s+/);
  if (words.length > 1 && TITLE_RE.test(words[0])) return `${words[0]} ${words[1]}`.slice(0, 40);
  return words[0].slice(0, 40);
}

/** Who an email about this account is written to. "subscriber": a newsletter
 * subscriber, who may have no ZedExams account at all. */
const SEND_TO = ["self", "parent", "subscriber"];

/** Does this learner's email go to a parent? Anyone not explicitly 18+. */
function isParentAudience(user) {
  return !!user && user.role === "learner" && user.isMinor !== false;
}

/**
 * The parent's address for a learner, or "" when there is none.
 *
 * First choice is the contact the child named for the consent request, but
 * only when it was an email (a WhatsApp number is not an address). Second is
 * the email of a parent account linked to the child. Never the child's own
 * address: the consent flow refuses that pairing, and so does this.
 *
 * @param {object} user users/{uid}
 * @param {string[]} [linkedParentEmails] parentLinks emails, active links only
 * @return {string}
 */
function parentEmailFor(user, linkedParentEmails = []) {
  if (!user || typeof user !== "object") return "";
  const own = cleanEmail(user.email).toLowerCase();
  const g = user.guardian && typeof user.guardian === "object" ? user.guardian : null;
  const channel = g ? String(g.channel || g.method || "").trim().toLowerCase() : "";
  const candidates = [];
  if (g && channel === "email") candidates.push(g.contact);
  for (const e of Array.isArray(linkedParentEmails) ? linkedParentEmails : []) candidates.push(e);
  for (const c of candidates) {
    const e = cleanEmail(c).toLowerCase();
    if (e && e !== own) return e;
  }
  return "";
}

/**
 * May an email about this account be sent, and to whom?
 *
 * @param {object|null} user users/{uid} document
 * @param {{kind: string, parentEmails?: string[]}} opts parentEmails: emails
 *   of ACTIVE parentLinks for this learner (only consulted for a minor)
 * @return {{ok: boolean, reason: string, email?: string, role?: string, sendTo?: string}}
 */
function checkRecipient(user, {kind, parentEmails = []} = {}) {
  if (!user || typeof user !== "object") return {ok: false, reason: "no-profile"};
  const role = typeof user.role === "string" ? user.role.trim() : "";
  if (!ROLES.includes(role)) return {ok: false, reason: "not-learner-or-teacher"};
  if (!KINDS.includes(kind)) return {ok: false, reason: "unknown-kind"};
  // Feedback and "we miss you" are written to a teacher about their own
  // work. They never go to a learner, and never to a learner's parent.
  if (TEACHER_ONLY_KINDS.includes(kind) && role !== "teacher") return {ok: false, reason: "teachers-only"};

  if (user.suspended === true) return {ok: false, reason: "suspended"};
  const status = typeof user.status === "string" ? user.status.trim() : "";
  if (status === "suspended" || status === "deleted") return {ok: false, reason: `status-${status}`};

  if (isParentAudience(user) && kind !== "custom") {
    // A child under 18 is never sent a welcome or reminder directly: the
    // email goes to the parent. The child's own notification switches are about the child's
    // inbox, so they do not decide this; the parent's "Stop these emails"
    // does, stored where the child cannot undo it (`guardian` is
    // server-written only in firestore.rules).
    const g = user.guardian && typeof user.guardian === "object" ? user.guardian : null;
    const consent = g && typeof g.consentStatus === "string" ? g.consentStatus.trim() : "";
    if (consent === "denied") return {ok: false, reason: "parent-declined-account"};
    if (g && g.emailOptOut === true) return {ok: false, reason: "parent-opted-out"};
    const parent = parentEmailFor(user, parentEmails);
    if (!parent) return {ok: false, reason: "no-parent-email"};
    return {ok: true, reason: "ok", email: parent, role, sendTo: "parent"};
  }

  // An email an admin writes themselves ("custom") is written to the person
  // it is addressed to, so it is never redirected to a parent. To a child it
  // goes only once a parent has said yes to the account.
  if (isParentAudience(user)) {
    const consent = user.guardian && typeof user.guardian === "object" ? user.guardian.consentStatus : "";
    if (consent !== "granted") return {ok: false, reason: "minor-without-guardian-consent"};
  }

  const email = cleanEmail(user.email);
  if (!email) return {ok: false, reason: "no-email"};

  if (!emailEnabled(user.notificationPrefs, categoryFor(kind, role))) {
    return {ok: false, reason: "opted-out"};
  }

  return {ok: true, reason: "ok", email, role, sendTo: "self"};
}

/** Is this account new enough for a welcome? */
function isWelcomeDue(user, now = new Date()) {
  const created = toMillis(user && user.createdAt);
  if (created === null) return false;
  const age = now.getTime() - created;
  return age >= 0 && age <= WELCOME_WINDOW_DAYS * MS_PER_DAY;
}

/** Is this teacher inside the one-reminder window? */
function isTeacherReminderDue(user, now = new Date()) {
  if (!user || user.role !== "teacher") return false;
  const created = toMillis(user.createdAt);
  if (created === null) return false;
  const days = (now.getTime() - created) / MS_PER_DAY;
  return days >= TEACHER_REMINDER_MIN_DAYS && days <= TEACHER_REMINDER_MAX_DAYS;
}

function daysSince(value, now) {
  const t = toMillis(value);
  if (t === null) return null;
  return (now.getTime() - t) / MS_PER_DAY;
}

/** Is this teacher inside the feedback window? */
function isFeedbackDue(user, now = new Date()) {
  if (!user || user.role !== "teacher") return false;
  const days = daysSince(user.createdAt, now);
  return days !== null && days >= FEEDBACK_MIN_DAYS && days <= FEEDBACK_MAX_DAYS;
}

/**
 * Has Posta drafted this person an email recently? Drafts an admin rejected,
 * or that were skipped or failed, did not reach them and do not count.
 *
 * @param {object[]} drafts emailDrafts documents for this uid
 * @param {Date} now
 * @param {number} withinDays
 * @param {string} [kind] only drafts of this kind
 */
function hasRecentDraft(drafts, now, withinDays, kind) {
  for (const d of Array.isArray(drafts) ? drafts : []) {
    if (!d || typeof d !== "object") continue;
    if (["rejected", "skipped", "failed"].includes(d.status)) continue;
    if (kind && d.kind !== kind) continue;
    const days = daysSince(d.sentAt || d.createdAt, now);
    if (days !== null && days < withinDays) return true;
  }
  return false;
}

/**
 * May this teacher be drafted a "we miss you" email today?
 *
 * @param {object} user users/{uid}
 * @param {object} args
 * @param {number|null} args.lastActiveMs last use of the app (Auth
 *   lastRefreshTime, else lastSignInTime); null when unknown
 * @param {object[]} [args.drafts] this teacher's emailDrafts
 * @param {Date} [args.now]
 * @return {{ok: boolean, reason: string, idleDays?: number}}
 */
function checkMissYou(user, {lastActiveMs, drafts = [], now = new Date()} = {}) {
  if (!user || user.role !== "teacher") return {ok: false, reason: "teachers-only"};
  const age = daysSince(user.createdAt, now);
  if (age === null || age < MISSYOU_MIN_ACCOUNT_DAYS) return {ok: false, reason: "account-too-new"};
  if (typeof lastActiveMs !== "number" || !Number.isFinite(lastActiveMs)) return {ok: false, reason: "no-activity-record"};
  const idle = (now.getTime() - lastActiveMs) / MS_PER_DAY;
  if (idle < MISSYOU_MIN_IDLE_DAYS) return {ok: false, reason: "still-active"};
  if (idle > MISSYOU_MAX_IDLE_DAYS) return {ok: false, reason: "inactive-too-long"};
  if (hasRecentDraft(drafts, now, MISSYOU_REPEAT_DAYS, "missyou")) return {ok: false, reason: "missyou-sent-recently"};
  if (hasRecentDraft(drafts, now, MISSYOU_QUIET_DAYS)) return {ok: false, reason: "emailed-recently"};
  return {ok: true, reason: "ok", idleDays: Math.floor(idle)};
}

/** The day (YYYY-MM-DD, UTC) of a time in ms, for draft ids. */
function ymd(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : "unknown";
}

/**
 * The draft's document id. Deterministic, so drafting is idempotent: a
 * second run (or a retried one) finds the id taken and drafts nothing.
 *   welcome_{uid}                       — one welcome, ever
 *   reminder_teacher_{uid}              — one teacher reminder, ever
 *   reminder_learner_{uid}_{lastActive} — one per lapse; a learner who came
 *                                         back and lapsed again is a new one
 *   feedback_teacher_{uid}              — one feedback email, ever
 *   missyou_teacher_{uid}_{lastActive}  — one per lapse (and checkMissYou
 *                                         keeps them 60 days apart)
 */
function draftIdFor({kind, role, uid, lastActivityDate}) {
  const safeUid = String(uid || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeUid) throw new TypeError("uid is required");
  if (kind === "welcome") return `welcome_${safeUid}`;
  if (kind === "paymentfixed") return `paymentfixed_${safeUid}`;
  if (kind === "feedback") return `feedback_teacher_${safeUid}`;
  if (kind === "missyou") {
    const day = String(lastActivityDate || "").replace(/[^0-9-]/g, "").slice(0, 10) || "unknown";
    return `missyou_teacher_${safeUid}_${day}`;
  }
  if (role === "teacher") return `reminder_teacher_${safeUid}`;
  const day = String(lastActivityDate || "").replace(/[^0-9-]/g, "").slice(0, 10) || "unknown";
  return `reminder_learner_${safeUid}_${day}`;
}

// ── What they did (activity hooks from ./activityCore.js) ──────────────────
//
// A hook is the ONE thing about a person's own activity an email talks about,
// with one next step and its link. Its text fields were cleaned in
// activityCore (one short line, no links, no addresses); the links here are
// always to our own pages.

function article(word) {
  return /^(?:[aeiou]|SBA\b)/i.test(String(word || "")) ? "an" : "a";
}

function quote(title) {
  return `"${title}"`;
}

/**
 * Learner hook → {subject, lines, link}. `who` is null for the learner
 * themselves, or {name} when the email goes to a parent.
 */
function learnerHookText(hook, kind, who) {
  if (!hook || typeof hook !== "object") return null;
  const parent = !!who;
  const name = parent ? who.name : "";
  const Child = name || "Your child";
  const subj = hook.subject ? `${hook.subject} ` : "";
  const inSubj = hook.subject ? ` in ${hook.subject}` : "";

  if (hook.type === "note" && hook.noteId && hook.title) {
    const where = Number(hook.percent) >= 10 ?
      `${Number(hook.percent)}% of the way through the ${subj}note ${quote(hook.title)}` :
      null;
    const line = parent ?
      (where ? `${Child} is ${where} on ZedExams.` : `${Child} started the ${subj}note ${quote(hook.title)} on ZedExams.`) +
        " They can carry on from where they stopped, and it only takes a few minutes:" :
      (where ? `You are ${where}.` : `You started the ${subj}note ${quote(hook.title)}.`) +
        " You can carry on from where you stopped, and it only takes a few minutes:";
    return {
      subject: parent ? `${name || "Your child"} is part way through a note on ZedExams` : `Finish your note: ${hook.title}`,
      lines: [line],
      link: `${SITE}/notes/${hook.noteId}`,
    };
  }

  if (hook.type === "topic" && hook.topic) {
    const next = kind === "welcome" ? "a good next step" : "a good place to start again";
    const line = parent ?
      `${name ? `${name}'s` : "Your child's"} past paper quizzes show that ${hook.topic}${inSubj} is the topic ` +
        `where they can gain the most marks. A short topic quiz on it is ${next}:` :
      `Your past paper quizzes show that ${hook.topic}${inSubj} is the topic where you can gain the most marks. ` +
        `A short topic quiz on it is ${next}:`;
    return {
      subject: parent ? `${name ? `${name}'s` : "Your child's"} next topic to practise: ${hook.topic}` :
        `A quick practice on ${hook.topic}`,
      lines: [line],
      link: `${SITE}/topics`,
    };
  }

  if (hook.type === "streak" && Number(hook.days) > 0) {
    const days = Math.trunc(Number(hook.days));
    const line = parent ?
      `${Child}'s best run on ZedExams was ${days} days of practice in a row. Today's quiz is a good way to ` +
        "start a new one, and it takes a few minutes:" :
      `Your best run on ZedExams was ${days} days of practice in a row. Today's quiz is a good way to start a new one:`;
    return {
      subject: parent ? `Help ${name || "your child"} start a new practice streak` : "Start a new practice streak",
      lines: [line],
      link: `${SITE}/dashboard`,
    };
  }
  return null;
}

/** Teacher hook → {subject, lines, link}. */
function teacherHookText(hook) {
  if (!hook || typeof hook !== "object" || !hook.label) return null;
  const forWork = hook.work ? ` for ${hook.work}` : "";
  const made = (count) => (count ? `${count} ${count === 1 ? "document" : "documents"}` : "several documents");

  if (hook.type === "plan-to-test") {
    return {
      subject: "A test to go with your lesson plan",
      lines: [`You made a lesson plan${forWork} on ZedExams. The Assessment Paper studio can now make a short ` +
        "test on the same topic, ready to print for your class:"],
      link: `${SITE}/teacher/assessment-papers/new`,
    };
  }
  if (hook.type === "test-to-plan") {
    return {
      subject: `Plan the lessons for your ${hook.label}`,
      lines: [`You made ${article(hook.label)} ${hook.label}${forWork} on ZedExams. The Lesson Plan studio can ` +
        "plan the lessons that lead up to it in a few minutes:"],
      link: `${SITE}/teacher/lesson-plans/new`,
    };
  }
  if (hook.type === "register") {
    return {
      subject: "Keep your class register on ZedExams",
      lines: [`You have made ${made(hook.count)} on ZedExams so far, most recently ${article(hook.label)} ` +
        `${hook.label}${forWork}. You can also keep your class list, attendance and marks in the class ` +
        "register, and print term reports from it:"],
      link: `${SITE}/teacher/register`,
    };
  }
  if (hook.type === "library") {
    return {
      subject: "Your ZedExams library",
      lines: [`Thank you for using ZedExams. You have made ${made(hook.count)} so far, most recently ` +
        `${article(hook.label)} ${hook.label}${forWork}. They are all saved in your library, ready to edit or print:`],
      link: `${SITE}/teacher/library`,
    };
  }
  return null;
}

/**
 * Write the email. Plain text only: this is what the admin reads and edits,
 * and the HTML is derived from it at send time (renderHtml), so what was
 * approved is exactly what goes out.
 *
 * @param {object} args
 * @param {'welcome'|'reminder'|'feedback'|'missyou'} args.kind
 * @param {'learner'|'teacher'} args.role
 * @param {string} [args.displayName]
 * @param {object} [args.details] learner reminder: {daysInactive, examsCompleted, bestPercentage}
 * @param {'self'|'parent'} [args.sendTo]
 * @param {object|null} [args.activity] the hook from activityCore (pickLearnerHook /
 *   pickTeacherHook); null or unusable → the general email
 * @return {{subject: string, text: string}}
 */
function buildDraft({kind, role, displayName, details = {}, sendTo = "self", activity = null}) {
  const name = firstName(displayName);
  const hi = name ? `Hi ${name},` : "Hi there,";
  const sign = "The ZedExams team";

  if (TEACHER_ONLY_KINDS.includes(kind) && role !== "teacher") {
    throw new TypeError(`${kind} emails are for teachers only`);
  }

  if (kind === "paymentfixed") return paymentFixedDraft({name, hi, sign, sendTo, role});
  // The sorry-it-is-fixed email after a payment problem has its own builder.
  if (kind === "incident") return buildIncidentDraft({role, displayName, sendTo, details});

  if (sendTo === "parent" && role === "learner") return buildParentDraft({kind, name, details, sign, activity});

  const hook = role === "learner" ? learnerHookText(activity, kind, null) :
    role === "teacher" ? teacherHookText(activity) : null;

  if (hook && kind === "welcome" && role === "learner") {
    return {
      subject: "Welcome to ZedExams",
      text: [hi, "", "Welcome to ZedExams! We are glad you joined, and you have already made a start.", "",
        ...hook.lines, hook.link, "", "A little practice every day adds up. Good luck!", "", sign].join("\n"),
    };
  }
  if (hook && kind === "welcome" && role === "teacher") {
    return {
      subject: "Welcome to ZedExams for teachers",
      text: [hi, "", "Welcome to ZedExams! Thank you for joining.", "", ...hook.lines, hook.link, "",
        "If you need help, reply to this email and we will get back to you.", "", sign].join("\n"),
    };
  }
  if (hook && kind === "reminder" && role === "learner") {
    return {
      subject: hook.subject.slice(0, SUBJECT_MAX),
      text: [hi, "", ...hook.lines, hook.link, "", learnerProgressLine(details, null),
        "Keep going. Every quiz brings you closer to your exams.", "", sign].filter((l) => l !== null).join("\n"),
    };
  }
  if (hook && kind === "reminder" && role === "teacher") {
    return {
      subject: hook.subject.slice(0, SUBJECT_MAX),
      text: [hi, "", ...hook.lines, hook.link, "",
        "If you need help, reply to this email and we will get back to you.", "", sign].join("\n"),
    };
  }

  if (kind === "feedback") {
    return {
      subject: "How is ZedExams going for you?",
      text: [
        hi,
        "",
        "You joined ZedExams about a week ago, and we would love to hear how it is going.",
        "",
        "Could you reply to this email with a line or two?",
        "- What has been most useful so far?",
        "- What was hard to find, or did not work?",
        "- What would you like us to add for your class?",
        "",
        "Our team reads every reply, and teachers' ideas shape what we build next.",
        "",
        `Open your workspace: ${SITE}/teacher`,
        "",
        "Thank you for teaching with us.",
        "",
        sign,
      ].join("\n"),
    };
  }

  if (kind === "missyou") {
    return {
      subject: "We miss you on ZedExams",
      text: [
        hi,
        "",
        "We have not seen you on ZedExams for a while, and we miss you.",
        "",
        "Your workspace is still there whenever you need it. If you have a few minutes, here are some quick things to try:",
        "- Plan next week's lessons with the lesson plan studio.",
        "- Make a short topic test and print it for your class.",
        "- Catch up on the class register and marks.",
        "",
        `Open your workspace: ${SITE}/teacher`,
        "",
        "If something stopped you from using ZedExams, reply and tell us. We read every reply.",
        "",
        sign,
      ].join("\n"),
    };
  }

  if (kind === "welcome" && role === "learner") {
    return {
      subject: "Welcome to ZedExams",
      text: [
        hi,
        "",
        "Welcome to ZedExams! We are glad you joined.",
        "",
        "Here are three good ways to start:",
        "- Take today's quiz for your grade. It only takes a few minutes.",
        "- Read the notes for a topic you are learning in class.",
        "- Try a past paper to see how the real exam feels.",
        "",
        `Start here: ${SITE}/dashboard`,
        "",
        "A little practice every day adds up. Good luck!",
        "",
        sign,
      ].join("\n"),
    };
  }

  if (kind === "welcome" && role === "teacher") {
    return {
      subject: "Welcome to ZedExams for teachers",
      text: [
        hi,
        "",
        "Welcome to ZedExams! Thank you for joining.",
        "",
        "Here is what you can do straight away:",
        "- Make a CBC lesson plan in a few minutes.",
        "- Build a test or an SBA task for your class, ready to print.",
        "- Keep your class register and marks in one place.",
        "",
        `Open your workspace: ${SITE}/teacher`,
        "",
        "If you need help, reply to this email and we will get back to you.",
        "",
        sign,
      ].join("\n"),
    };
  }

  if (kind === "reminder" && role === "learner") {
    const exams = Number.isFinite(Number(details.examsCompleted)) ? Math.trunc(Number(details.examsCompleted)) : 0;
    const best = Number.isFinite(Number(details.bestPercentage)) ? Math.trunc(Number(details.bestPercentage)) : 0;
    const progress = exams > 0
      ? `You have already finished ${exams} quizzes and exams${best > 0 ? `, with a best score of ${best}%` : ""}.`
      : "You made a great start on ZedExams.";
    return {
      subject: "We miss you on ZedExams",
      text: [
        hi,
        "",
        `${progress} We would love to see you back.`,
        "",
        "Today's quiz is ready for you, and it only takes a few minutes:",
        `${SITE}/dashboard`,
        "",
        "Keep going. Every quiz brings you closer to your exams.",
        "",
        sign,
      ].join("\n"),
    };
  }

  if (kind === "reminder" && role === "teacher") {
    return {
      subject: "Three things to try on ZedExams this week",
      text: [
        hi,
        "",
        "Here are three things teachers find most useful on ZedExams:",
        "- Plan next week's lessons with the lesson plan studio.",
        "- Make a topic test or SBA task and print it for your class.",
        "- Record marks in the class register and print reports.",
        "",
        `Open your workspace: ${SITE}/teacher`,
        "",
        sign,
      ].join("\n"),
    };
  }

  throw new TypeError(`no template for ${kind}/${role}`);
}

/**
 * "You have already finished 9 quizzes and exams, with a best score of 74%."
 * plus an empty line, or null when there is nothing to say.
 */
function learnerProgressLine(details, childName) {
  const exams = Number.isFinite(Number(details && details.examsCompleted)) ? Math.trunc(Number(details.examsCompleted)) : 0;
  const best = Number.isFinite(Number(details && details.bestPercentage)) ? Math.trunc(Number(details.bestPercentage)) : 0;
  if (exams <= 0) return null;
  const who = childName === null ? "You have" : `${childName} has`;
  return `${who} already finished ${exams} quizzes and exams${best > 0 ? `, with a best score of ${best}%` : ""}.\n`;
}

/** Learner emails written to a parent: about the child, never to the child. */
function buildParentDraft({kind, name, details, sign, activity = null}) {
  const child = name || "Your child";
  const childLower = name || "your child";
  const hook = learnerHookText(activity, kind, {name});
  if (hook && kind === "welcome") {
    return {
      subject: name ? `${name} has joined ZedExams` : "Your child has joined ZedExams",
      text: [
        "Hello,",
        "",
        `${child} has joined ZedExams, a place to practise for school exams in Zambia. We are writing to you as ${childLower}'s parent or guardian.`,
        "",
        ...hook.lines,
        hook.link,
        "",
        "If you have a question, reply to this email and we will get back to you.",
        "",
        sign,
      ].join("\n"),
    };
  }
  if (hook && kind === "reminder") {
    return {
      subject: hook.subject.slice(0, SUBJECT_MAX),
      text: [
        "Hello,",
        "",
        `We are writing to you as ${childLower}'s parent or guardian. ${child} has not practised on ZedExams for a while.`,
        "",
        ...hook.lines,
        hook.link,
        "",
        learnerProgressLine(details, child),
        "Thank you for supporting their learning.",
        "",
        sign,
      ].filter((l) => l !== null).join("\n"),
    };
  }
  if (kind === "welcome") {
    return {
      subject: name ? `${name} has joined ZedExams` : "Your child has joined ZedExams",
      text: [
        "Hello,",
        "",
        `${child} has joined ZedExams, a place to practise for school exams in Zambia. We are writing to you as ${childLower}'s parent or guardian.`,
        "",
        `Here is how you can help ${childLower} get started:`,
        "- Ask them to take today's quiz for their grade. It takes a few minutes.",
        "- Encourage them to read the notes for a topic they are learning in class.",
        "- Past papers show them how the real exam feels.",
        "",
        `${child} can start here: ${SITE}/dashboard`,
        "",
        "If you have a question, reply to this email and we will get back to you.",
        "",
        sign,
      ].join("\n"),
    };
  }
  if (kind === "reminder") {
    const exams = Number.isFinite(Number(details.examsCompleted)) ? Math.trunc(Number(details.examsCompleted)) : 0;
    const best = Number.isFinite(Number(details.bestPercentage)) ? Math.trunc(Number(details.bestPercentage)) : 0;
    const progress = exams > 0
      ? `${child} has already finished ${exams} quizzes and exams on ZedExams${best > 0 ? `, with a best score of ${best}%` : ""}.`
      : `${child} made a good start on ZedExams.`;
    return {
      subject: name ? `${name} has not practised on ZedExams for a while` : "Your child has not practised on ZedExams for a while",
      text: [
        "Hello,",
        "",
        `${progress} They have not practised for a while, and a little practice each day helps before exams.`,
        "",
        `Today's quiz is ready and takes a few minutes. ${child} can open it here:`,
        `${SITE}/dashboard`,
        "",
        "Thank you for supporting their learning.",
        "",
        sign,
      ].join("\n"),
    };
  }
  throw new TypeError(`no parent template for ${kind}`);
}

// ── One-off: payments that failed while Lenco blocked us (Dec 2026) ───────
//
// After emergency maintenance Lenco made every API caller whitelist a fixed
// IP. Our Cloud Functions have none, so from 11 December 2026 every mobile
// money payment was refused, until Lenco lifted the rule for us on
// 14 December at about 15:54 Lusaka. These emails tell the people whose
// payment failed in those days that it works again. They are drafted only
// until the end of December, and always wait for an admin's Approve (never
// sent by Auto).

const PAYMENT_OUTAGE = Object.freeze({
  startMs: Date.parse("2026-12-10T22:00:00Z"), // 11 Dec 00:00 Lusaka
  endMs: Date.parse("2026-12-14T14:00:00Z"), // 14 Dec 16:00 Lusaka
  draftUntilMs: Date.parse("2027-01-01T00:00:00Z"),
});

/** Is the one-off "payments work again" drafting still open? */
function isPaymentFixedOpen(now = new Date()) {
  return now.getTime() < PAYMENT_OUTAGE.draftUntilMs;
}

/** The account a payment was for: the child on a parent's payment, else the payer. */
function paymentAccountUid(pay) {
  const beneficiary = pay && typeof pay.beneficiaryUid === "string" ? pay.beneficiaryUid.trim() : "";
  const payer = pay && typeof pay.userId === "string" ? pay.userId.trim() : "";
  return beneficiary || payer || null;
}

/**
 * Who had a payment fail during the outage and has not paid since?
 *
 * @param {object[]} payments payments documents created since the outage began
 * @param {Date} now
 * @return {{uid: string, failedOn: string, planName: string|null}[]}
 */
function paymentFixedPeople(payments, now = new Date()) {
  if (!isPaymentFixedOpen(now)) return [];
  const failed = new Map();
  const paid = new Set();
  for (const pay of Array.isArray(payments) ? payments : []) {
    const uid = paymentAccountUid(pay);
    const at = toMillis(pay && pay.createdAt);
    if (!uid || at === null || at < PAYMENT_OUTAGE.startMs) continue;
    const status = typeof pay.status === "string" ? pay.status : "";
    if (status === "successful") {
      paid.add(uid);
      continue;
    }
    if (status !== "failed" || at > PAYMENT_OUTAGE.endMs) continue;
    if (pay.provider && pay.provider !== "lenco") continue;
    const prev = failed.get(uid);
    if (!prev || at < prev.at) {
      failed.set(uid, {at, planName: typeof pay.planName === "string" ? pay.planName.slice(0, 60) : null});
    }
  }
  return [...failed.entries()]
      .filter(([uid]) => !paid.has(uid))
      .map(([uid, f]) => ({uid, failedOn: ymd(f.at), planName: f.planName}));
}

/** Does this account have a plan running now (paid another way, or granted)? */
function hasActivePlan(user, now = new Date()) {
  const expiry = toMillis(user && user.subscriptionExpiry);
  return expiry !== null && expiry > now.getTime();
}

function paymentFixedDraft({name, hi, sign, sendTo, role}) {
  const sorry = "Our payment partner made a change that stopped mobile money payments for a few days, and it's fixed now.";
  const money = "If money left your mobile money account for the failed try, reply to this email and we'll sort it out.";
  if (sendTo === "parent" && role === "learner") {
    const child = name || "Your child";
    const childLower = name || "your child";
    return {
      subject: "ZedExams payments are working again",
      text: [
        "Hello,",
        "",
        `We are writing to you as ${childLower}'s parent or guardian. ${child} tried to pay for ZedExams between 11 and 14 December, and the payment didn't go through. We're sorry about that. ${sorry}`,
        "",
        `You can try again on ${childLower}'s account here, with mobile money as before:`,
        `${SITE}/pricing`,
        "",
        money,
        "",
        sign,
      ].join("\n"),
    };
  }
  return {
    subject: "Your ZedExams payment works now",
    text: [
      hi,
      "",
      `We're sorry your ZedExams payment didn't go through between 11 and 14 December. ${sorry}`,
      "",
      "You can try again here. Pick your plan and pay with mobile money as before:",
      `${SITE}/pricing`,
      "",
      money,
      "",
      sign,
    ].join("\n"),
  };
}

// ── "Sorry, it is fixed now" (incident) ───────────────────────────────────

/** One draft per person per problem: a second "fixed" press drafts nothing new. */
function incidentDraftId({incidentId, uid}) {
  const safeIncident = String(incidentId || "").replace(/[^A-Za-z0-9_-]/g, "");
  const safeUid = String(uid || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeIncident || !safeUid) throw new TypeError("incidentId and uid are required");
  return `incident_${safeIncident}_${safeUid}`;
}

/** One line of plain text, or "" — no links, no line breaks. */
function oneLine(value, max) {
  const s = String(value || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s || /https?:|www\.|@/i.test(s)) return "";
  return s.slice(0, max);
}

/**
 * The email to someone whose payment failed because of a problem on our
 * side, written once an admin has marked the problem fixed.
 *
 * @param {object} args
 * @param {'learner'|'teacher'} args.role
 * @param {string} [args.displayName]
 * @param {'self'|'parent'} [args.sendTo]
 * @param {{failedOn?: string, planName?: string}} [args.details] failedOn is
 *   a day already written for people ("14 December 2026")
 * @return {{subject: string, text: string}}
 */
function buildIncidentDraft({role, displayName, sendTo = "self", details = {}}) {
  if (!ROLES.includes(role)) throw new TypeError(`no incident template for ${role}`);
  const name = firstName(displayName);
  const sign = "The ZedExams team";
  const day = oneLine(details.failedOn, 40);
  const plan = oneLine(details.planName, 60);
  const when = day ? `On ${day}` : "Recently";
  const planPart = plan ? ` for the ${plan} plan` : "";

  if (sendTo === "parent" && role === "learner") {
    const child = name || "your child";
    return {
      subject: "Payments on ZedExams are working again",
      text: [
        "Hello,",
        "",
        `${when}, a payment${planPart} on ${child}'s ZedExams account did not go through. ` +
          "This was caused by a problem on our side, not by anything you did. We are sorry.",
        "",
        "We have fixed it, and payments are working again. If you still want the plan, you can try again here:",
        `${SITE}/pricing`,
        "",
        "If money left your mobile money account but the plan did not start, reply to this email and we will sort it out.",
        "",
        sign,
      ].join("\n"),
    };
  }

  return {
    subject: "Payments on ZedExams are working again",
    text: [
      name ? `Hi ${name},` : "Hi there,",
      "",
      `${when}, you tried to pay${planPart} on ZedExams, and the payment did not go through. ` +
        "This was caused by a problem on our side, not by anything you did. We are sorry.",
      "",
      "We have fixed it, and payments are working again. If you still want the plan, you can try again here:",
      `${SITE}/pricing`,
      "",
      "If money left your mobile money account but your plan did not start, reply to this email and we will sort it out.",
      "",
      sign,
    ].join("\n"),
  };
}

/** May Auto send a draft of this kind? Never for NEVER_AUTO_KINDS. */
function autoSendAllowed(kind) {
  return KINDS.includes(kind) && !NEVER_AUTO_KINDS.includes(kind);
}

function unsubscribeUrl(token) {
  return `${SITE}${UNSUBSCRIBE_PATH}?t=${encodeURIComponent(String(token || ""))}`;
}

function escapeHtml(s) {
  return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
}

// Only links to our own site become clickable; anything else an editor types
// stays plain text, so an approved email can never carry a hidden link.
const OWN_LINK_RE = /https:\/\/zedexams\.com(?:\/[A-Za-z0-9/_\-.?=&%#]*)?/g;

/**
 * One line of plain text as HTML: escaped, with our own links clickable.
 * Takes the RAW line. Links are found before escaping, because an escaped
 * "&" or quotation mark ("&amp;", "&quot;") would be cut in half by the link.
 */
function lineToHtml(line) {
  let html = "";
  let at = 0;
  for (const match of line.matchAll(OWN_LINK_RE)) {
    const url = match[0].replace(/[.,]+$/, "");
    const link = escapeHtml(url);
    html += `${escapeHtml(line.slice(at, match.index))}<a href="${link}">${link}</a>`;
    at = match.index + url.length;
  }
  return html + escapeHtml(line.slice(at));
}

function whyLine(sendTo) {
  if (sendTo === "subscriber") {
    return "You are getting this email because this address was signed up for ZedExams news on zedexams.com.";
  }
  return sendTo === "parent"
    ? "You are getting this email because your child has a ZedExams account and gave us your address."
    : "You are getting this email because you have a ZedExams account.";
}

/** The footer every email carries. Added at send time; not editable. */
function footerText(token, sendTo = "self") {
  return [
    "",
    "--",
    whyLine(sendTo),
    `To stop these emails, open: ${unsubscribeUrl(token)}`,
  ].join("\n");
}

/** Plain-text body as sent: the approved text plus the footer. */
function renderText(text, token, sendTo = "self") {
  return `${String(text || "").trim()}\n${footerText(token, sendTo)}`;
}

/** HTML body as sent, derived from the approved text. */
function renderHtml(text, token, sendTo = "self") {
  const paragraphs = String(text || "").trim().split(/\n{2,}/).map((block) => {
    const lines = block.split("\n").map(lineToHtml);
    return `<p>${lines.join("<br>")}</p>`;
  });
  const unsub = escapeHtml(unsubscribeUrl(token));
  return [
    "<div style=\"font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937\">",
    ...paragraphs,
    "<hr style=\"border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px\">",
    `<p style="font-size:12px;color:#6b7280">${escapeHtml(whyLine(sendTo))} ` +
      `<a href="${unsub}" style="color:#6b7280">Stop these emails</a>.</p>`,
    "</div>",
  ].join("\n");
}

/** Mail headers that let mail apps show their own Unsubscribe button. */
function unsubscribeHeaders(token) {
  return {
    "List-Unsubscribe": `<${unsubscribeUrl(token)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

/**
 * The rules every subject and text must meet before anything is sent.
 * @return {{ok: true, subject: string, text: string}|{ok: false, reason: string}}
 */
function checkSubjectText(subjectIn, textIn) {
  const subject = String(subjectIn || "").trim();
  const text = String(textIn || "").replace(/\r\n/g, "\n").trim();
  if (!subject) return {ok: false, reason: "empty-subject"};
  if (!text) return {ok: false, reason: "empty-text"};
  if (subject.length > SUBJECT_MAX) return {ok: false, reason: "subject-too-long"};
  if (text.length > BODY_MAX) return {ok: false, reason: "text-too-long"};
  if (/[\r\n]/.test(subject)) return {ok: false, reason: "subject-has-newline"};
  return {ok: true, subject, text};
}

function cleanGrade(value) {
  if (value === null || value === undefined || value === "") return null;
  const g = String(value).trim();
  return /^[0-9]{1,2}$/.test(g) ? String(Number(g)) : undefined;
}

/**
 * Who an admin-written email is for, from the page's input.
 *   {type: "user", uid}
 *   {type: "group", group: "teachers"|"learners", grade?: "7"}
 * @return {{ok: true, audience: object}|{ok: false, reason: string}}
 */
function normalizeAudience(input) {
  const a = input && typeof input === "object" ? input : {};
  if (a.type === "user") {
    const uid = typeof a.uid === "string" ? a.uid.trim() : "";
    if (!uid || uid.length > 128 || !/^[A-Za-z0-9_-]+$/.test(uid)) return {ok: false, reason: "bad-audience"};
    return {ok: true, audience: {type: "user", uid}};
  }
  if (a.type === "group") {
    const role = GROUP_ROLES[a.group];
    if (!role) return {ok: false, reason: "bad-audience"};
    const grade = role === "learner" ? cleanGrade(a.grade) : null;
    if (grade === undefined) return {ok: false, reason: "bad-audience"};
    return {ok: true, audience: {type: "group", group: a.group, role, grade}};
  }
  return {ok: false, reason: "bad-audience"};
}

/** "All teachers", "All learners", "All Grade 7 learners". */
function audienceLabel(audience) {
  if (!audience || audience.type !== "group") return "";
  if (audience.role === SUBSCRIBER_ROLE) return "Newsletter subscribers";
  if (audience.role === "teacher") return "All teachers";
  return audience.grade ? `All Grade ${audience.grade} learners` : "All learners";
}

/** Is this account in the group? (The role is already checked by the query.) */
function inGroup(user, audience) {
  if (!user || !audience || audience.type !== "group") return false;
  if (user.role !== audience.role) return false;
  if (audience.grade) return String(user.grade ?? "").trim() === audience.grade;
  return true;
}

// A "sending" claim older than this is a send that crashed, not one in
// progress: longer than manageEmailDrafts may run (300s, functions/index.js).
// Mirrored by EmailDraftsPage.jsx, which offers the retry.
const STALE_SENDING_MS = 10 * 60 * 1000;

/** Was this draft claimed for sending and then abandoned? */
function isStuckSending(draft, nowMs = Date.now()) {
  if (!draft || draft.status !== "sending") return false;
  const claimedAt = toMillis(draft.approvedAt);
  return claimedAt !== null && nowMs - claimedAt > STALE_SENDING_MS;
}

/**
 * Validate an admin's decision on a draft.
 *
 * @param {object} draft current draft document
 * @param {{action: string, subject?: string, text?: string}} input
 * @param {number} [nowMs]
 * @return {{ok: true, action: string, subject: string, text: string}|{ok: false, reason: string}}
 */
function validateDecision(draft, input = {}, nowMs = Date.now()) {
  if (!draft || typeof draft !== "object") return {ok: false, reason: "not-found"};
  const action = input.action;
  if (action !== "approve" && action !== "reject") return {ok: false, reason: "bad-action"};
  // A group email part-way through its batches ("partial") can be approved
  // again to send to the rest, but not rejected and not edited: some people
  // already have it, and the rest must get the same email. The same goes for
  // a send that crashed part-way ("sending" for longer than a send can take).
  const partial = draft.status === "partial" || isStuckSending(draft, nowMs);
  if (draft.status !== "pending" &&
      !(action === "approve" && (draft.status === "failed" || partial))) {
    return {ok: false, reason: `already-${draft.status || "decided"}`};
  }
  const subject = !partial && typeof input.subject === "string" ? input.subject.trim() : String(draft.subject || "").trim();
  const text = !partial && typeof input.text === "string" ?
    input.text.replace(/\r\n/g, "\n").trim() : String(draft.text || "").trim();
  if (action === "approve") {
    const c = checkSubjectText(subject, text);
    if (!c.ok) return c;
  }
  return {ok: true, action, subject, text};
}

// ── Newsletter subscribers (newsletterSubscribers/{lowercase email}) ─────────

/** Short, stable key for a subscriber's address (used in draft and delivery ids). */
function subscriberKey(email) {
  const crypto = require("crypto");
  return crypto.createHash("sha256").update(String(email || "").trim().toLowerCase()).digest("hex").slice(0, 32);
}

/** The id of a subscriber's welcome draft: one per address, ever. */
function newsletterWelcomeDraftId(email) {
  return `newsletterwelcome_${subscriberKey(email)}`;
}

/**
 * May a newsletter email go to this subscriber now?
 *
 * @param {object|null} sub newsletterSubscribers/{email} document
 * @return {{ok: boolean, reason: string, email?: string, role?: string, sendTo?: string}}
 */
function checkSubscriber(sub) {
  if (!sub || typeof sub !== "object") return {ok: false, reason: "not-subscribed"};
  if (sub.unsubscribedAt) return {ok: false, reason: "unsubscribed"};
  const email = cleanEmail(sub.email).toLowerCase();
  if (!email) return {ok: false, reason: "no-email"};
  return {ok: true, reason: "ok", email, role: SUBSCRIBER_ROLE, sendTo: "subscriber"};
}

/** Is this subscriber new enough for the welcome? (Older ones get the next newsletter.) */
function isNewsletterWelcomeDue(sub, now = new Date()) {
  if (!checkSubscriber(sub).ok) return false;
  const created = toMillis(sub.createdAt);
  if (created === null) return false;
  return now.getTime() - created <= WELCOME_WINDOW_DAYS * MS_PER_DAY;
}

/** The welcome to a new newsletter subscriber. They may have no account. */
function buildNewsletterWelcome() {
  return {
    subject: "Thanks for signing up for ZedExams news",
    text: [
      "Hi there,",
      "",
      "Thank you for signing up for news from ZedExams.",
      "",
      "Now and then we will email you about new past papers, new features for the new curriculum (CBC), " +
        "and education news from Zambia. We will not email you often.",
      "",
      "You can see what is on ZedExams now at https://zedexams.com",
      "",
      "If you did not sign up, you can ignore this email, or use the link at the bottom to stop these emails.",
      "",
      "The ZedExams team",
    ].join("\n"),
  };
}

/** Auto mode is on only when an admin set it to exactly true. */
function isAutoSendOn(control) {
  return !!(control && typeof control === "object" && control.autoSend === true && control.paused !== true);
}

module.exports = {
  KINDS,
  SUBSCRIBER_ROLE,
  subscriberKey,
  newsletterWelcomeDraftId,
  checkSubscriber,
  isNewsletterWelcomeDue,
  buildNewsletterWelcome,
  PAYMENT_OUTAGE,
  isPaymentFixedOpen,
  paymentFixedPeople,
  hasActivePlan,
  ROLES,
  STATUSES,
  SITE,
  UNSUBSCRIBE_PATH,
  WELCOME_WINDOW_DAYS,
  TEACHER_REMINDER_MIN_DAYS,
  TEACHER_REMINDER_MAX_DAYS,
  TEACHER_ONLY_KINDS,
  NEVER_AUTO_KINDS,
  incidentDraftId,
  buildIncidentDraft,
  autoSendAllowed,
  FEEDBACK_MIN_DAYS,
  FEEDBACK_MAX_DAYS,
  FEEDBACK_QUIET_DAYS,
  MISSYOU_MIN_ACCOUNT_DAYS,
  MISSYOU_MIN_IDLE_DAYS,
  MISSYOU_MAX_IDLE_DAYS,
  MISSYOU_REPEAT_DAYS,
  MISSYOU_QUIET_DAYS,
  MISSYOU_MAX_PER_RUN,
  MAX_DRAFTS_PER_RUN,
  GROUP_BATCH,
  GROUP_MAX,
  GROUP_ROLES,
  SUBJECT_MAX,
  BODY_MAX,
  categoryFor,
  toMillis,
  cleanEmail,
  firstName,
  SEND_TO,
  isParentAudience,
  parentEmailFor,
  checkRecipient,
  isWelcomeDue,
  isTeacherReminderDue,
  isFeedbackDue,
  hasRecentDraft,
  checkMissYou,
  ymd,
  draftIdFor,
  buildDraft,
  learnerHookText,
  teacherHookText,
  unsubscribeUrl,
  escapeHtml,
  footerText,
  renderText,
  renderHtml,
  unsubscribeHeaders,
  validateDecision,
  isStuckSending,
  STALE_SENDING_MS,
  isAutoSendOn,
  checkSubjectText,
  normalizeAudience,
  audienceLabel,
  inGroup,
};
