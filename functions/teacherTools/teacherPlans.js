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
  // Free runs the weekly teaching loop in limited form (dashboard redesign
  // §12): lesson plans plus a small monthly allowance of worksheets and
  // homework, and a 2-week Scheme of Work preview — enough to
  // experience each studio's value before the paywall. The metering is
  // monthly (this catalogue) + the DAILY_LIMITS cap, so the spec's per-week
  // suggestions are expressed as ~4-weeks-worth per month. Preview shaping
  // (5-question tests, 2-week schemes) lives in FREE_PREVIEW_LIMITS below
  // and is enforced inside the generators. Studios not listed above stay
  // closed (0) and render as read-only samples (StudioGate); this catalogue
  // remains the authoritative server gate for direct calls.
  free: {
    lesson_plan: 2,
    worksheet: 4,
    flashcards: 0,
    quiz: 0,
    rubric: 0,
    scheme_of_work: 2,
    notes: 0,
    homework: 4,
    lesson_activities: 0,
    // The AI paper maker is for trial, Pro and Max (operator decision,
    // 2026-12-21). 0 means a Free teacher's paper is always paid for with a
    // top-up credit. The studio itself stays open for papers made by hand
    // (StudioGate OPEN_WITHOUT_AI).
    assessment: 0,
    sba_task: 0,
    exam_paper: 0,
    diagram: 3,
    slide_notes: 0,
    slide_notes_images: 0,
    suggest_answer: 30,
    revise_question: 30,
    revise_lesson_section: 40,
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

// The free teacher trial (functions/teacherTrial/) lasts TEACHER_TRIAL_DAYS
// and has its OWN small allowance — a taste of every Pro studio, not a full
// Pro month. It used to be a plain alias of PLAN_LIMITS.pro, which let a
// brand-new teacher make 6 full schemes of work in their first three days
// (2026-12-14). The operator set scheme_of_work 1 and lesson_plan 2; every
// other value below is a SUGGESTION awaiting the operator's approval, chosen
// so a trial is never smaller than Free for a tool Free already offers
// (except scheme_of_work, where the trial's 1 is a full-term scheme against
// Free's two 2-week previews). Counts share the teacher's normal monthly
// meter, so what is used in the trial also counts once they drop to Free.
// Keep in sync with the client mirror in src/engines/payment-engine/teacherPlans.js.
PLAN_LIMITS.trial = {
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

// Human labels for quota error messages ("…on the Pro plan this month").
const PLAN_LABELS = {
  free: "Free",
  trial: "Trial",
  pro: "Pro",
  max: "Max",
};

// Total generations allowed per UTC day, across the studio tools below.
// These are the numbers sold on /pricing ("Daily cap of 2/10/30
// generations" — src/components/marketing/Plans.jsx) and shown by the
// dashboard UsageMeter widget ("Today: N of M").
const DAILY_LIMITS = {
  free: 2,
  pro: 10,
  max: 30,
};
// Trial daily cap: between Free (2) and Pro (10). A suggestion awaiting the
// operator's approval, like the trial allowances above.
DAILY_LIMITS.trial = 6;

// Length of the free teacher trial granted on signup (functions/teacherTrial/).
// Canonical value — the client mirror (src/engines/payment-engine/teacherPlans.js)
// and the grant trigger both read this one number.
const TEACHER_TRIAL_DAYS = 3;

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
 * is still ACTIVE (teacherTrialEndsAt in the future) is the caller's job,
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
const PLAN_CATALOG_VERSION = "2026-12-free-no-ai-papers-1";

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
  TEACHER_TRIAL_DAYS,
  normalizeTeacherPlan,
  isDailyCountedTool,
  isMaxOnlyTool,
  upgradeTargetFor,
};
