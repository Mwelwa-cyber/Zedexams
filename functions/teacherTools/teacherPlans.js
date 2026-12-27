/**
 * functions/teacherTools/teacherPlans.js
 *
 * Canonical teacher-plan catalogue: plan ids, per-tool monthly limits and
 * legacy-id normalisation. Dependency-free (no firebase-admin /
 * firebase-functions imports) so the repo-root `npm run test:all` can unit
 * test it without installing functions/ deps — same pattern as
 * functions/cors.js and functions/aiPromptPolicy.js.
 *
 * Plan ids match the marketing tiers (src/engines/payment-engine/subscriptionConfig.js,
 * src/components/marketing/Plans.jsx):
 *   free → Free
 *   pro  → Pro  (K59/mo, "for the everyday teacher")    — stored as "individual" before 2026-06
 *   max  → Max  (K149/mo, "unlimited" with fair-use cap) — stored as "school" before 2026-06
 *
 * users/{uid}.teacherPlan values written before the rename may still carry
 * the legacy ids; normalizeTeacherPlan() maps those forever — do not remove
 * the aliases without migrating every users doc. The client widget
 * (src/hooks/useTeacherUsage.js PLAN_VIEW) accepts both legacy and canonical
 * ids in usageMeters docs, so the server can write canonical ids without a
 * meter-doc data migration.
 *
 * Keep limits in sync with TEACHER_TOOLS_ARCHITECTURE.md §10 and the
 * marketing copy in src/components/marketing/Plans.jsx.
 */

const PLAN_LIMITS = {
  // Free makes nothing with AI (operator decision, 2026-12-27: "we need to
  // close that one"). Until then it gave a small monthly allowance, kept below
  // as OLD_FREE_LIMITS. A new teacher tries ZedExams with the Free starter
  // (PLAN_LIMITS.trial below) and then pays. Everything that uses no AI stays
  // open on Free, and so does everything the teacher already made. A K25
  // top-up credit still pays for one generation on any tool.
  free: {
    lesson_plan: 0,
    worksheet: 0,
    flashcards: 0,
    quiz: 0,
    rubric: 0,
    scheme_of_work: 0,
    notes: 0,
    homework: 0,
    lesson_activities: 0,
    assessment: 0,
    sba_task: 0,
    exam_paper: 0,
    diagram: 0,
    slide_notes: 0,
    slide_notes_images: 0,
    suggest_answer: 0,
    revise_question: 0,
    revise_lesson_section: 0,
  },
  pro: {
    lesson_plan: 40,
    worksheet: 25,
    flashcards: 200,
    quiz: 8,
    rubric: 8,
    scheme_of_work: 6,
    notes: 25,
    homework: 30,
    // Exercise + homework generated together from the Lesson Plan Studio.
    lesson_activities: 30,
    // Test Papers are an allowance-based entitlement, not a Max-only lock:
    // Free gets none (a top-up credit buys one short test), Pro gets 3
    // COMPLETE papers/month, Max keeps the heavy allowance below. exam_paper
    // stays the classic Max-anchor (single Pro taster → Max paywall).
    assessment: 3,
    sba_task: 15,
    exam_paper: 1,
    diagram: 30,
    slide_notes: 5,
    slide_notes_images: 60,
    suggest_answer: 500,
    revise_question: 300,
    revise_lesson_section: 400,
  },
  max: {
    lesson_plan: 200,
    worksheet: 200,
    flashcards: 200,
    quiz: 200,
    rubric: 200,
    scheme_of_work: 200,
    notes: 200,
    homework: 200,
    lesson_activities: 200,
    assessment: 200,
    sba_task: 200,
    exam_paper: 200,
    diagram: 200,
    slide_notes: 100,
    slide_notes_images: 1200,
    suggest_answer: 2000,
    revise_question: 1500,
    revise_lesson_section: 2000,
  },
};

// ── The Free starter ────────────────────────────────────────────────────
// What a new teacher tries before paying: a set number of papers, counted IN
// TOTAL and never by day or month (operator decision, 2026-12-27). It replaced
// the 3-day trial. It is stored as teacherPlan "trial" plus
// teacherTrialKind "papers" (functions/teacherTrial/), so every reader of
// "trial" keeps working.

// The name teachers read. Change it here and in the client mirror
// (src/engines/payment-engine/teacherPlans.js) and every screen follows.
const STARTER_NAME = "Free starter";
const STARTER_KIND = "papers";

// The papers themselves. Set by the operator.
const STARTER_PAPERS = Object.freeze({
  lesson_plan: 2,
  scheme_of_work: 1,
  assessment: 1,
});

// usageMeters/{uid}/periods/{STARTER_PERIOD}: the starter's own counter, which
// no month resets.
const STARTER_PERIOD = "starter";

// Once every starter paper is made, Word, PDF and print of them stay open this
// many days, so the last paper can still be printed. A suggestion awaiting the
// operator's approval.
const STARTER_DOWNLOAD_DAYS = 7;

// Every teacher gets one, whatever their school has used (operator decision,
// 2026-12-27; the old trial allowed one per school). true = one per school name.
const STARTER_ONE_PER_SCHOOL = false;

// Teachers whose old 3-day trial is over may take the Free starter once,
// because the monthly Free allowance they were left with has closed. A
// suggestion awaiting the operator's approval; false = they go straight to
// paying.
const STARTER_FOR_PAST_TRIALS = true;

// Every other studio is closed in the starter. The helpers below belong to the
// papers themselves (a drawing, a rewritten question, a rewritten section), so
// a starter paper can be finished; they too are counted in total.
PLAN_LIMITS.trial = {
  lesson_plan: STARTER_PAPERS.lesson_plan,
  worksheet: 0,
  flashcards: 0,
  quiz: 0,
  rubric: 0,
  scheme_of_work: STARTER_PAPERS.scheme_of_work,
  notes: 0,
  homework: 0,
  lesson_activities: 0,
  assessment: STARTER_PAPERS.assessment,
  sba_task: 0,
  exam_paper: 0,
  diagram: 5,
  slide_notes: 0,
  slide_notes_images: 0,
  suggest_answer: 30,
  revise_question: 30,
  revise_lesson_section: 40,
};

// The old 3-day trial's allowance, for a teacher who was inside one when the
// starter replaced it: they keep what they were promised until it ends. Safe
// to delete once no teacherTrialEndsAt without a teacherTrialKind is in the
// future.
const DATED_TRIAL_LIMITS = {
  lesson_plan: 2,
  worksheet: 4,
  flashcards: 5,
  quiz: 2,
  rubric: 2,
  scheme_of_work: 1,
  notes: 3,
  homework: 4,
  lesson_activities: 2,
  assessment: 2,
  sba_task: 2,
  exam_paper: 0,
  diagram: 5,
  slide_notes: 1,
  slide_notes_images: 12,
  suggest_answer: 30,
  revise_question: 30,
  revise_lesson_section: 40,
};

// ── Closing the monthly Free allowance ──────────────────────────────────
// THE ONE SETTING. "everyone": nobody on Free makes anything with AI.
// "new-teachers": only accounts made on or after FREE_MONTH_CLOSED_FROM_MS are
// closed, and older ones keep OLD_FREE_LIMITS every month. Change it here and
// in the client mirror.
const FREE_MONTH_CLOSED_FOR = "everyone";
const FREE_MONTH_CLOSED_FROM_MS = Date.UTC(2026, 11, 27);

// What Free gave every month until 2026-12-27.
const OLD_FREE_LIMITS = {
  lesson_plan: 2,
  worksheet: 4,
  flashcards: 0,
  quiz: 0,
  rubric: 0,
  scheme_of_work: 2,
  notes: 0,
  homework: 4,
  lesson_activities: 0,
  assessment: 0,
  sba_task: 0,
  exam_paper: 0,
  diagram: 3,
  slide_notes: 0,
  slide_notes_images: 0,
  suggest_answer: 30,
  revise_question: 30,
  revise_lesson_section: 40,
};
const OLD_FREE_DAILY_LIMIT = 2;

// Human labels for quota error messages ("…on the Pro plan this month").
const PLAN_LABELS = {
  free: "Free",
  trial: STARTER_NAME,
  pro: "Pro",
  max: "Max",
};

// Total generations allowed per UTC day, across the studio tools below.
// These are the numbers sold on /pricing ("Up to 10/30 made with AI a day",
// src/features/marketing/pages/Plans.jsx) and shown by the
// dashboard UsageMeter widget ("Today: N of M").
const DAILY_LIMITS = {
  free: 0,
  pro: 10,
  max: 30,
};
// The old 3-day trial's daily cap (DATED_TRIAL_LIMITS). The Free starter has no
// daily cap: a teacher may make all its papers in one sitting.
DAILY_LIMITS.trial = 6;

/**
 * What a teacher on `plan` may make, and how it is counted.
 *
 * @param {"free"|"trial"|"pro"|"max"} plan  the LIVE plan (expiry already read)
 * @param {{trialKind?: string|null, createdAtMs?: number|null}} [facts]
 * @return {{limits: object, daily: number|null, total: boolean}}
 *   daily null = no daily cap; total true = counted once, never reset.
 */
function teacherAllowance(plan, {trialKind = null, createdAtMs = null} = {}) {
  if (plan === "trial") {
    return trialKind === STARTER_KIND ?
      {limits: PLAN_LIMITS.trial, daily: null, total: true} :
      {limits: DATED_TRIAL_LIMITS, daily: DAILY_LIMITS.trial, total: false};
  }
  if (plan === "pro" || plan === "max") {
    return {limits: PLAN_LIMITS[plan], daily: DAILY_LIMITS[plan], total: false};
  }
  if (keepsOldFreeMonth(createdAtMs)) {
    return {limits: OLD_FREE_LIMITS, daily: OLD_FREE_DAILY_LIMIT, total: false};
  }
  return {limits: PLAN_LIMITS.free, daily: DAILY_LIMITS.free, total: false};
}

// An account with no readable date is an old one (createdAt has been stamped
// on every signup for a long time), so it keeps what it had.
function keepsOldFreeMonth(createdAtMs, closedFor = FREE_MONTH_CLOSED_FOR) {
  if (closedFor !== "new-teachers") return false;
  const ms = Number(createdAtMs);
  return !(Number.isFinite(ms) && ms >= FREE_MONTH_CLOSED_FROM_MS);
}

/** "2 lesson plans, 1 scheme of work and 1 test paper", for every sentence. */
function starterPapersText() {
  const words = {
    lesson_plan: ["lesson plan", "lesson plans"],
    scheme_of_work: ["scheme of work", "schemes of work"],
    assessment: ["test paper", "test papers"],
  };
  const parts = Object.entries(STARTER_PAPERS)
      .map(([tool, n]) => `${n} ${words[tool][n === 1 ? 0 : 1]}`);
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** Has every starter paper been made? `counters` is the starter meter's. */
function starterAllUsed(counters) {
  return Object.entries(STARTER_PAPERS)
      .every(([tool, count]) => Number((counters || {})[tool] || 0) >= count);
}

// Tools that count as a "generation" for the daily cap. Micro actions
// (per-question answer suggestions / revisions) and sub-counters
// (slide_notes_images increments once per generated image) are excluded —
// their monthly allowances (e.g. pro suggest_answer: 500/month ≈ 16/day)
// could not coexist with a 10/day total cap.
const DAILY_COUNTED_TOOLS = [
  "lesson_plan",
  "worksheet",
  "flashcards",
  "quiz",
  "rubric",
  "scheme_of_work",
  "notes",
  "homework",
  "lesson_activities",
  "assessment",
  "sba_task",
  "exam_paper",
  "diagram",
  "slide_notes",
];

function isDailyCountedTool(tool) {
  return DAILY_COUNTED_TOOLS.includes(tool);
}

// Studios that stay Max-anchored: locked below Max to a single Pro taster,
// so the next attempt routes to the Max paywall rather than the generic
// monthly-limit copy. Only Exam Paper remains here — Test Papers
// (assessment) became an allowance-based entitlement (Free none /
// Pro 3 complete papers / Max heavy) once Pro started getting full papers,
// so it is deliberately NOT max-only. Keep this list in sync with the
// client mirror in src/engines/payment-engine/teacherPlans.js.
const MAX_ONLY_TOOLS = ["exam_paper"];

function isMaxOnlyTool(tool) {
  return MAX_ONLY_TOOLS.includes(tool);
}

// Which plan to suggest when a teacher reaches a limit — and whether to
// suggest one at all. A teacher may only be told to upgrade when the next
// plan up actually raises THAT limit: a Pro teacher blocked on schemes of
// work was once told "Upgrade to continue" while Pro and Free had the same
// scheme cap, so paying changed nothing and it read as a payment failure.
// `kind` is "monthly" (the tool's own allowance) or "daily" (the shared
// generations-per-day cap). Returns "pro" | "max" | null. A trial is
// compared on its own limits and can upgrade to Pro or Max. Mirrored in
// src/engines/payment-engine/teacherPlans.js (guarded by
// scripts/test-teacher-plan-resolution.mjs).
const UPGRADE_LADDER = ["free", "pro", "max"];

function upgradeTargetFor(plan, tool, kind = "monthly") {
  // A trial has its own (small) limits but sits on the Free rung of the
  // ladder: paying for Pro or Max is the next step up from it.
  const rung = plan === "trial" ? "free" : plan;
  const start = UPGRADE_LADDER.indexOf(rung);
  if (start < 0) return null;
  const limitOf = (p) => kind === "daily" ?
    Number(DAILY_LIMITS[p] || 0) :
    Number((PLAN_LIMITS[p] || {})[tool] || 0);
  const now = limitOf(plan);
  for (const next of UPGRADE_LADDER.slice(start + 1)) {
    if (limitOf(next) > now) return next;
  }
  return null;
}

// users.teacherPlan values written before the 2026-06 pro/max rename.
const LEGACY_PLAN_ALIASES = {
  individual: "pro",
  school: "max",
};

/**
 * Maps a raw users.teacherPlan value to a canonical plan id ("free" | "trial"
 * | "pro" | "max"), or null when the value is unknown/absent. Callers treat
 * null as "free". "trial" is returned as-is here — resolving whether a trial
 * is still ACTIVE (its papers, or teacherTrialEndsAt) is the caller's job,
 * exactly like "pro"/"max" callers separately check teacherPlanExpiresAt.
 * See resolveTeacherPlan() (client) / getUserPlanContext() (server).
 */
function normalizeTeacherPlan(raw) {
  if (typeof raw !== "string") return null;
  if (Object.prototype.hasOwnProperty.call(PLAN_LIMITS, raw)) return raw;
  if (Object.prototype.hasOwnProperty.call(LEGACY_PLAN_ALIASES, raw)) {
    return LEGACY_PLAN_ALIASES[raw];
  }
  return null;
}

// Free-preview shaping enforced inside the generators (not the meter): a
// free short test is truncated to maxShortTestQuestions with its marks
// budget clamped, and a free Scheme of Work covers only the first
// schemePreviewWeeks weeks of the term. Mirrored in src/engines/payment-engine/teacherPlans.js
// (guarded by scripts/test-teacher-plan-resolution.mjs) so the studios can
// explain the preview before the teacher generates.
// Bumped whenever plan allowances change, so a rollout can be traced from
// analytics/support reports back to the exact catalogue revision.
const PLAN_CATALOG_VERSION = "2026-12-free-starter-1";

const FREE_PREVIEW_LIMITS = {
  schemePreviewWeeks: 2,
  maxShortTestQuestions: 5,
  shortTestMarksCap: 10,
};

module.exports = {
  PLAN_LIMITS,
  FREE_PREVIEW_LIMITS,
  PLAN_CATALOG_VERSION,
  PLAN_LABELS,
  DAILY_LIMITS,
  DAILY_COUNTED_TOOLS,
  MAX_ONLY_TOOLS,
  LEGACY_PLAN_ALIASES,
  STARTER_NAME,
  STARTER_KIND,
  STARTER_PAPERS,
  STARTER_PERIOD,
  STARTER_DOWNLOAD_DAYS,
  STARTER_ONE_PER_SCHOOL,
  STARTER_FOR_PAST_TRIALS,
  DATED_TRIAL_LIMITS,
  OLD_FREE_LIMITS,
  OLD_FREE_DAILY_LIMIT,
  FREE_MONTH_CLOSED_FOR,
  FREE_MONTH_CLOSED_FROM_MS,
  teacherAllowance,
  keepsOldFreeMonth,
  starterAllUsed,
  starterPapersText,
  normalizeTeacherPlan,
  isDailyCountedTool,
  isMaxOnlyTool,
  upgradeTargetFor,
};
