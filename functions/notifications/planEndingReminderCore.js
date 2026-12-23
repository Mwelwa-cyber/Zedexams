"use strict";

/**
 * planEndingReminderCore — pure decisions for the "your plan is ending"
 * reminder EMAILS (3 days before, 1 day before, and on the day a paid plan
 * ends).
 *
 * The owner asked (2026-12-14) for learners AND teachers to be reminded by
 * email and by an in-app pop-up before their plan ends. The pop-up lives in
 * src/features/subscription/lib/planEndingReminder.js and decides the same
 * three steps on the device's own calendar; this module decides them for the
 * daily cron on Zambia's calendar (Africa/Lusaka is UTC+2 all year, no DST).
 *
 * ── The three steps ─────────────────────────────────────────────────────
 *
 * A step is chosen from the number of CALENDAR days between today and the
 * day the plan ends:
 *   3 or 2 days → "d3"  (a missed run on day 3 is caught on day 2, once)
 *   1 day       → "d1"
 *   0 days      → "d0"  (the day it ends — before or after the hour)
 * Anything else sends nothing. Each step is sent at most once per plan end
 * date: the cron records `planEndingRemindersSent.<key>` on the expiring
 * account only after a successful send, and skips any key already there. A
 * renewal moves the end date, which makes new keys, so the next period is
 * reminded afresh.
 *
 * ── Who is NOT reminded ─────────────────────────────────────────────────
 *
 *  • A plan set to stop (`cancelAtPeriodEnd`) — the person asked not to be
 *    pressed to renew (see subscriptionLifecycle.js).
 *  • A Google Play subscription that renews by itself
 *    (`googlePlayAutoRenewing === true`) — "renew before it ends" would be
 *    wrong; Play charges them.
 *  • A learner Day pass — a one-day plan would get its "ends today" email
 *    the morning after it was bought.
 *  • Free trials — a teacher trial has its own email
 *    (teacherTrial/expiryReminder.js).
 *
 * A guardian-funded learner plan is reminded to the GUARDIAN, never the
 * child, through the same `guardianUidFor` primitive the in-app cron uses.
 *
 * No Firestore, no clock of its own — `nowMs` is always passed in.
 */

const {guardianUidFor, renewalReminderUnwanted} = require("./subscriptionExpiryReminderCore");
const {normalizeTeacherPlan} = require("../teacherTools/teacherPlans");

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000; // Africa/Lusaka = UTC+2, no DST
const SITE = "https://zedexams.com";

const STEP = Object.freeze({D3: "d3", D1: "d1", D0: "d0"});

/** Whole days since the epoch on Zambia's calendar. */
function lusakaDayNumber(ms) {
  return Math.floor((ms + LUSAKA_OFFSET_MS) / MS_PER_DAY);
}

/** YYYYMMDD on Zambia's calendar — used inside a Firestore field path. */
function lusakaDayKey(ms) {
  return new Date(lusakaDayNumber(ms) * MS_PER_DAY).toISOString().slice(0, 10).replace(/-/g, "");
}

/**
 * The window of plan end times today's run must read: from the start of
 * today to the end of the day three days ahead, both on Zambia's calendar.
 */
function reminderQueryWindow(nowMs) {
  const today = lusakaDayNumber(nowMs);
  return {
    fromMs: today * MS_PER_DAY - LUSAKA_OFFSET_MS,
    toMs: (today + 4) * MS_PER_DAY - LUSAKA_OFFSET_MS,
  };
}

/**
 * @param {number} expiryMs
 * @param {number} nowMs
 * @return {{step: string, daysLeft: number}|null}
 */
function planEndingStep(expiryMs, nowMs) {
  if (!Number.isFinite(expiryMs) || !Number.isFinite(nowMs)) return null;
  const daysLeft = lusakaDayNumber(expiryMs) - lusakaDayNumber(nowMs);
  if (daysLeft === 3 || daysLeft === 2) return {step: STEP.D3, daysLeft};
  if (daysLeft === 1) return {step: STEP.D1, daysLeft};
  if (daysLeft === 0) return {step: STEP.D0, daysLeft};
  return null;
}

function toMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function hasActiveLearnerFlag(data) {
  return data.premium === true || data.isPremium === true ||
    data.subscriptionStatus === "active" || data.paymentStatus === "active";
}

/**
 * Every reminder this account is due today — at most one learner reminder
 * and one teacher reminder.
 *
 * @param {{uid: string, data: object, nowMs: number}} args
 * @return {Array<{kind: 'learner'|'teacher', step: string, daysLeft: number,
 *   expiryMs: number, key: string, recipientUid: string, guardianRouted: boolean}>}
 */
function resolvePlanEndingReminders({uid, data, nowMs} = {}) {
  if (!uid || !data || typeof data !== "object") return [];
  if (data.role === "admin" || data.role === "superAdmin") return [];
  if (renewalReminderUnwanted(data)) return [];

  const sent = data.planEndingRemindersSent && typeof data.planEndingRemindersSent === "object" ?
    data.planEndingRemindersSent : {};
  const out = [];

  const teacherPlan = normalizeTeacherPlan(data.teacherPlan);
  const teacherExpiry = toMillis(data.teacherPlanExpiresAt);
  const paidTeacherPlan = Boolean(teacherExpiry) && (teacherPlan === "pro" || teacherPlan === "max");

  // Learner plan — subscriptionExpiry. Buying a teacher plan (pro_*/max_*)
  // writes the premium flags and subscriptionExpiry as well as the teacher
  // fields, so that one plan is the teacher reminder's below, never also a
  // learner reminder.
  const soldAsTeacherPlan = paidTeacherPlan && /^(pro|max)_/.test(String(data.subscriptionPlan || ""));
  const learnerExpiry = toMillis(data.subscriptionExpiry);
  if (learnerExpiry && !soldAsTeacherPlan && hasActiveLearnerFlag(data) &&
      data.subscriptionPlan !== "day_pass") {
    const hit = planEndingStep(learnerExpiry, nowMs);
    if (hit) {
      const key = `learner_${lusakaDayKey(learnerExpiry)}_${hit.step}`;
      if (!sent[key]) {
        const guardianUid = guardianUidFor(data, uid);
        out.push({
          kind: "learner", step: hit.step, daysLeft: hit.daysLeft, expiryMs: learnerExpiry, key,
          recipientUid: guardianUid || uid, guardianRouted: Boolean(guardianUid),
        });
      }
    }
  }

  // Teacher plan — teacherPlanExpiresAt on a paid Pro/Max plan.
  if (paidTeacherPlan) {
    const hit = planEndingStep(teacherExpiry, nowMs);
    if (hit) {
      const key = `teacher_${lusakaDayKey(teacherExpiry)}_${hit.step}`;
      if (!sent[key]) {
        out.push({
          kind: "teacher", step: hit.step, daysLeft: hit.daysLeft, expiryMs: teacherExpiry, key,
          recipientUid: uid, guardianRouted: false,
        });
      }
    }
  }

  return out;
}

// "Wednesday 17 December" and "10:00", both in Zambia's time.
function formatLusakaDate(ms) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Lusaka",
  }).format(new Date(ms));
}
function formatLusakaTime(ms) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Lusaka",
  }).format(new Date(ms));
}

function escapeHtml(s) {
  return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
}

function firstName(value) {
  const s = typeof value === "string" ? value.trim() : "";
  return s ? s.split(/\s+/)[0].slice(0, 40) : "";
}

/**
 * The email for one reminder.
 *
 * @param {object} args
 * @param {'learner'|'teacher'} args.kind
 * @param {boolean} args.guardianRouted  true → written to the guardian about
 *   their child's plan
 * @param {string} args.step
 * @param {number} args.daysLeft
 * @param {number} args.expiryMs
 * @param {number} args.nowMs
 * @param {string} [args.recipientName]
 * @param {string} [args.childName]
 * @param {'pro'|'max'} [args.teacherTier]
 * @return {{subject: string, text: string, html: string}}
 */
function buildPlanEndingEmail({
  kind, guardianRouted = false, step, daysLeft, expiryMs, nowMs,
  recipientName, childName, teacherTier,
} = {}) {
  const ended = step === STEP.D0 && expiryMs <= nowMs;
  const when = step === STEP.D0 ?
    (ended ? "ended today" : "ends today") :
    step === STEP.D1 ? "ends tomorrow" : `ends in ${daysLeft} days`;
  const planWord = kind === "teacher" ? (teacherTier === "max" ? "Max" : "Pro") : "Premium";

  const child = firstName(childName);
  const subject = guardianRouted ?
    `${child ? `${child}'s` : "Your child's"} ZedExams plan ${when}` :
    `Your ZedExams ${planWord} plan ${when}`;

  const date = formatLusakaDate(expiryMs);
  const time = formatLusakaTime(expiryMs);
  const endLine = ended ?
    `It ended today, ${date}, at ${time}.` :
    `It ends on ${date} at ${time}.`;

  const keepLine = guardianRouted ?
    "Renew to keep their full quizzes, past papers, notes and results." :
    kind === "teacher" ?
      "Renew to keep making schemes of work, lesson plans and tests." :
      "Renew to keep your full quizzes, past papers, notes and results.";

  const link = guardianRouted ? `${SITE}/` :
    kind === "teacher" ? `${SITE}/teacher/subscription` : `${SITE}/my-subscription`;
  const linkLabel = guardianRouted ? "Open ZedExams" : "Renew now";

  const name = firstName(recipientName) || "there";
  const opening = guardianRouted ?
    `${child ? `${child}'s` : "Your child's"} ZedExams plan ${when}.` :
    `Your ZedExams ${planWord} plan ${when}.`;

  const text = [
    `Hi ${name},`,
    "",
    `${opening} ${endLine}`,
    keepLine,
    "",
    `${linkLabel}: ${link}`,
    "",
    "You only pay for the time you choose. Nothing is charged unless you renew.",
    "",
    "— The ZedExams team",
    "",
    "You get this email because you have a ZedExams plan. You can turn off emails in your notification settings.",
  ].join("\n");

  const html = `
    <p>Hi ${escapeHtml(name)},</p>
    <p><strong>${escapeHtml(opening)}</strong> ${escapeHtml(endLine)}<br>${escapeHtml(keepLine)}</p>
    <p><a href="${link}" style="display:inline-block;background:#0f766e;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${escapeHtml(linkLabel)}</a></p>
    <p>You only pay for the time you choose. Nothing is charged unless you renew.</p>
    <p>— The ZedExams team</p>
    <p style="color:#6b7280;font-size:12px">You get this email because you have a ZedExams plan. You can turn off emails in your notification settings.</p>
  `.trim();

  return {subject, text, html};
}

// ── Admin log entry ─────────────────────────────────────────────────────────
// What the runner records on the expiring account for each reminder it acts
// on, so the admin "Plan reminders" page can show what happened. It holds the
// outcome only: no address, no email text, no error message (an SMTP message
// can quote the address). `code` is a short SMTP/transport code at most.
const SKIP_REASON = Object.freeze({NO_EMAIL: "no_email", EMAILS_OFF: "emails_off"});

function planEndingLogEntry({status, guardianRouted, reason, err} = {}) {
  const entry = {status, to: guardianRouted ? "parent" : "self"};
  if (status === "skipped" && reason) entry.reason = reason;
  if (status === "failed") {
    const raw = err && (err.responseCode || err.code);
    const code = raw == null ? "" : String(raw).slice(0, 20);
    entry.code = /^[A-Za-z0-9_]+$/.test(code) ? code : "error";
  }
  return entry;
}

module.exports = {
  STEP,
  SKIP_REASON,
  planEndingLogEntry,
  lusakaDayNumber,
  lusakaDayKey,
  reminderQueryWindow,
  planEndingStep,
  resolvePlanEndingReminders,
  buildPlanEndingEmail,
};
