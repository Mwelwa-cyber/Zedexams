// Client mirror of functions/teacherTools/teacherPlans.js + the plan
// resolution in functions/teacherTools/usageMeter.js (getUserPlanContext).
//
// The server is the authoritative gate for teacher-studio quotas: it reads
// users/{uid}.teacherPlan (normalising the pre-2026-06 legacy ids) and writes
// the resolved plan + per-tool limits into usageMeters/{uid}/periods/{period}
// when a generation happens. That meter doc is therefore only a SNAPSHOT from
// the last generation — a teacher who upgrades mid-month sees a stale "Free"
// plan in the dashboard until they next generate.
//
// To keep the dashboard honest, the client resolves the LIVE teacher plan
// straight from userProfile here (same logic the server uses), so the "Current
// plan" stat and the UsageMeter widget reflect what the teacher actually pays
// for — not the frozen snapshot. Keep PLAN_LIMITS / DAILY_LIMITS / the legacy
// aliases in sync with the server catalogue.
//
// Dependency-free on purpose (the super-admin role check is inlined rather
// than imported from ./permissions) so the repo-root node test suite can
// import it without Vite's extensionless resolution — same pattern the server
// uses in functions/teacherTools/usageMeter.js.

import { giftOpensStudio } from './teacherGifts.js'

// Per-tool monthly limits. Mirror of functions/teacherTools/teacherPlans.js
// PLAN_LIMITS. A 0 means the tool is not available on that plan (the widget
// renders it as a locked "Not on <plan> · unlock" row).
export const PLAN_LIMITS = {
  // Free makes nothing with AI since 2026-12-27 (operator decision). What it
  // gave every month until then is OLD_FREE_LIMITS below. Everything that uses
  // no AI, and everything already made, stays open.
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
    lesson_activities: 30,
    // Test Papers are an allowance-based entitlement, not a Max-only lock:
    // Pro gets 3 COMPLETE papers/month (Free gets none,
    // Max the heavy allowance). exam_paper stays the Max-anchor with a
    // single Pro taster.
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
}

// ── The Free starter ─────────────────────────────────────────────────────
// What a new teacher tries before paying: a set number of papers, counted in
// total, never by day or month. It replaced the 3-day trial on 2026-12-27.
// Mirror of the server (functions/teacherTools/teacherPlans.js), where each
// value's reason is written; scripts/test-teacher-plan-resolution.mjs fails
// when the two disagree.

/** The name teachers read. Every screen takes it from here. */
export const STARTER_NAME = 'Free starter'
export const STARTER_KIND = 'papers'
export const STARTER_PAPERS = Object.freeze({
  lesson_plan: 2,
  scheme_of_work: 1,
  assessment: 1,
})
/** usageMeters/{uid}/periods/{STARTER_PERIOD}: its own counter, never reset. */
export const STARTER_PERIOD = 'starter'
/** Days its downloads stay open after the last paper is made. */
export const STARTER_DOWNLOAD_DAYS = 7
export const STARTER_ONE_PER_SCHOOL = false
export const STARTER_FOR_PAST_TRIALS = true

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
}

// An old 3-day trial that was running when the starter replaced it keeps this
// until its date.
export const DATED_TRIAL_LIMITS = {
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
}

// Who the monthly Free allowance is closed for: 'everyone', or 'new-teachers'
// (accounts made on or after the date; older ones keep OLD_FREE_LIMITS).
export const FREE_MONTH_CLOSED_FOR = 'everyone'
export const FREE_MONTH_CLOSED_FROM_MS = Date.UTC(2026, 11, 27)

export const OLD_FREE_LIMITS = {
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
}
export const OLD_FREE_DAILY_LIMIT = 2

// Free-preview shaping enforced server-side inside the generators — mirror
// of functions/teacherTools/teacherPlans.js FREE_PREVIEW_LIMITS (guarded by
// scripts/test-teacher-plan-resolution.mjs). The studios read this to
// explain the preview before the teacher generates.
// Bumped whenever plan allowances change — mirror of the server constant so
// client analytics can stamp which catalogue revision a teacher saw.
export const PLAN_CATALOG_VERSION = '2026-12-free-starter-1'

export const FREE_PREVIEW_LIMITS = {
  schemePreviewWeeks: 2,
  maxShortTestQuestions: 5,
  shortTestMarksCap: 10,
};

// Human labels shown on the dashboard chip / "Current plan" stat.
export const PLAN_LABELS = {
  free: 'Free',
  trial: STARTER_NAME,
  pro: 'Pro',
  max: 'Max',
}

// Total generations allowed per UTC day, across the studio tools.
export const DAILY_LIMITS = {
  free: 0,
  pro: 10,
  max: 30,
}
// The old 3-day trial's daily cap. The Free starter has none.
DAILY_LIMITS.trial = 6

// Studios that stay Max-anchored: locked below Max to a single Pro taster,
// so the next attempt routes to the "Upgrade to Max" paywall. Only Exam
// Paper remains — Test Papers (assessment) became an allowance-based
// entitlement (Free none / Pro 3 complete / Max heavy). Mirror of
// functions/teacherTools/teacherPlans.js MAX_ONLY_TOOLS — keep in sync.
export const MAX_ONLY_TOOLS = ['exam_paper']

export function isMaxOnlyTool(tool) {
  return MAX_ONLY_TOOLS.includes(tool)
}

// Which plan to suggest when a teacher reaches a limit — and whether to
// suggest one at all: only when the next plan up actually raises THAT limit.
// `kind` is 'monthly' (the tool's own allowance) or 'daily' (the shared
// generations-per-day cap). Returns 'pro' | 'max' | null; a trial is
// compared on its own limits and can upgrade to Pro or Max. Mirror of
// functions/teacherTools/teacherPlans.js upgradeTargetFor
// (guarded by scripts/test-teacher-plan-resolution.mjs).
const UPGRADE_LADDER = ['free', 'pro', 'max']

export function upgradeTargetFor(plan, tool, kind = 'monthly') {
  // A trial has its own (small) limits but sits on the Free rung of the
  // ladder: paying for Pro or Max is the next step up from it.
  const rung = plan === 'trial' ? 'free' : plan
  const start = UPGRADE_LADDER.indexOf(rung)
  if (start < 0) return null
  const limitOf = (p) => kind === 'daily'
    ? Number(DAILY_LIMITS[p] || 0)
    : Number((PLAN_LIMITS[p] || {})[tool] || 0)
  const now = limitOf(plan)
  for (const next of UPGRADE_LADDER.slice(start + 1)) {
    if (limitOf(next) > now) return next
  }
  return null
}

// users.teacherPlan values written before the 2026-06 pro/max rename.
const LEGACY_PLAN_ALIASES = {
  individual: 'pro',
  school: 'max',
}

/**
 * Maps a raw users.teacherPlan value to a canonical plan id ('free' | 'trial'
 * | 'pro' | 'max'), or null when the value is unknown/absent. Callers treat
 * null as 'free'. Mirror of functions/teacherTools/teacherPlans.js
 * normalizeTeacherPlan. 'trial' is returned as-is — resolveTeacherPlan below
 * is where its own expiry (teacherTrialEndsAt) is checked, exactly like
 * 'pro'/'max' check teacherPlanExpiresAt separately.
 */
export function normalizeTeacherPlan(raw) {
  if (typeof raw !== 'string') return null
  if (Object.prototype.hasOwnProperty.call(PLAN_LIMITS, raw)) return raw
  if (Object.prototype.hasOwnProperty.call(LEGACY_PLAN_ALIASES, raw)) {
    return LEGACY_PLAN_ALIASES[raw]
  }
  return null
}

// Mirrors src/utils/permissions.js isSuperAdmin() — inlined to keep this
// module dependency-free (see header). Both the legacy 'admin' role and the
// newer 'superAdmin' role get the top tier.
function isSuperAdmin(userProfile) {
  const role = userProfile?.role
  return role === 'admin' || role === 'superAdmin'
}

function toDateValue(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') return value.toDate()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Resolves the teacher's LIVE studio plan id ('free' | 'trial' | 'pro' |
 * 'max') from their profile — the same entitlement the server's
 * usageMeter.getUserPlanContext gates on. Super admins always resolve to the
 * top tier; an expired teacherPlanExpiresAt (pro/max) or teacherTrialEndsAt
 * (trial) falls back to free.
 *
 * A trial is its OWN branch rather than being folded into the pro/max one:
 * it has its own expiry field (teacherTrialEndsAt, stamped once by the grant
 * trigger — see functions/teacherTrial/) so it can never be confused with a
 * teacherPlanExpiresAt a real payment set, which is what lets the
 * subscription-status resolver tell "trial ended" apart from "Pro lapsed".
 *
 * A Free starter (teacherTrialKind 'papers') has no end while papers are left,
 * so no date reads as running; the server writes the end with the last paper.
 * An old 3-day trial with no date is still Free.
 *
 * `now` is injectable so callers with their own clock (e.g. the
 * subscription-status resolver's test harness) get deterministic results
 * instead of racing the real calendar — without it, a fixture expiry that the
 * test treats as "in the future" silently becomes past once the wall clock
 * crosses it (the 2026-07-01 time-bomb that reddened every PR). Defaults to the
 * real clock, so existing single-arg callers are unaffected.
 */
export function resolveTeacherPlan(userProfile, now = new Date()) {
  if (isSuperAdmin(userProfile)) return 'max'
  const plan = normalizeTeacherPlan(userProfile?.teacherPlan)
  if (plan === 'trial') {
    const trialExpiry = toDateValue(userProfile?.teacherTrialEndsAt)
    if (!trialExpiry && userProfile?.teacherTrialKind === STARTER_KIND) return 'trial'
    if (trialExpiry && trialExpiry > now) return 'trial'
    return 'free'
  }
  if (plan === 'pro' || plan === 'max') {
    const exp = toDateValue(userProfile?.teacherPlanExpiresAt)
    if (exp && exp < now) return 'free'
    return plan
  }
  return 'free'
}

/** Is this teacher on the Free starter (counted papers), not an old 3-day trial? */
export function isOnStarter(userProfile, now = new Date()) {
  return userProfile?.teacherTrialKind === STARTER_KIND && resolveTeacherPlan(userProfile, now) === 'trial'
}

/** The live plan's name for a screen: an old 3-day trial still reads "Trial". */
export function livePlanLabel(userProfile, now = new Date()) {
  const plan = resolveTeacherPlan(userProfile, now)
  if (plan === 'trial' && !isOnStarter(userProfile, now)) return 'Trial'
  return PLAN_LABELS[plan] || PLAN_LABELS.free
}

/** Has every starter paper been made? `counters` is the starter meter's. */
export function starterAllUsed(counters) {
  return Object.entries(STARTER_PAPERS)
    .every(([tool, count]) => Number(counters?.[tool] || 0) >= count)
}

const PAPER_WORDS = {
  lesson_plan: ['lesson plan', 'lesson plans'],
  scheme_of_work: ['scheme of work', 'schemes of work'],
  assessment: ['test paper', 'test papers'],
}

/** "2 lesson plans", "1 test paper"; '' for a tool the starter doesn't have. */
export function paperCountText(tool, n) {
  const words = PAPER_WORDS[tool]
  return words ? `${n} ${words[Number(n) === 1 ? 0 : 1]}` : ''
}

/** ['2 lesson plans', '1 scheme of work', '1 test paper'] */
export function starterPaperList() {
  return Object.entries(STARTER_PAPERS).map(([tool, n]) => paperCountText(tool, n))
}

/** "2 lesson plans, 1 scheme of work and 1 test paper", for every sentence. */
export function starterPapersText() {
  const parts = starterPaperList()
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** Does the monthly Free allowance still run for an account of this age? */
export function keepsOldFreeMonth(createdAtMs, closedFor = FREE_MONTH_CLOSED_FOR) {
  if (closedFor !== 'new-teachers') return false
  return !(createdAtMs != null && Number(createdAtMs) >= FREE_MONTH_CLOSED_FROM_MS)
}

/**
 * What a teacher may make with AI and how it is counted. Mirror of the
 * server's teacherAllowance, read from the profile.
 *
 * @returns {{ plan: string, starter: boolean, limits: object,
 *   daily: number|null, total: boolean }}
 *   daily null = no daily cap; total true = counted once, never reset.
 */
export function allowanceFor(userProfile, now = new Date()) {
  const plan = resolveTeacherPlan(userProfile, now)
  if (plan === 'trial') {
    return userProfile?.teacherTrialKind === STARTER_KIND
      ? { plan, starter: true, limits: PLAN_LIMITS.trial, daily: null, total: true }
      : { plan, starter: false, limits: DATED_TRIAL_LIMITS, daily: DAILY_LIMITS.trial, total: false }
  }
  if (plan === 'free' && keepsOldFreeMonth(toDateValue(userProfile?.createdAt)?.getTime() ?? null)) {
    return { plan, starter: false, limits: OLD_FREE_LIMITS, daily: OLD_FREE_DAILY_LIMIT, total: false }
  }
  return { plan, starter: false, limits: PLAN_LIMITS[plan], daily: DAILY_LIMITS[plan], total: false }
}

/**
 * May this teacher be offered the Free starter now? The server decides again on
 * the tap (resolveExistingTeacherTrialEligibility in functions/teacherTrial/).
 * Every teacher on Free gets it once, unless they have paid before. An offer
 * stamped at signup is not needed: teachers a colleague's trial once shut out
 * (the one-per-school rule, until 2026-12-27) never got the stamp.
 */
export function isStarterOffered(userProfile, now = new Date()) {
  if (userProfile?.role !== 'teacher') return false
  if (resolveTeacherPlan(userProfile, now) !== 'free') return false
  if (userProfile.teacherTrialKind === STARTER_KIND) return false
  if (userProfile.teacherPlanActivatedAt) return false
  if (userProfile.teacherTrialOffer?.status === 'available') return true
  if (userProfile.teacherTrialStartedAt) return STARTER_FOR_PAST_TRIALS
  if (STARTER_ONE_PER_SCHOOL || userProfile.teacherTrialOffer?.status === 'ineligible') return false
  // A lapsed Pro or Max with no payment stamp was given by hand: not a new teacher.
  return !['pro', 'max'].includes(normalizeTeacherPlan(userProfile.teacherPlan))
}

/**
 * Studios that open on every plan, though making something new with AI may need
 * one: papers can be written by hand in the Assessment Paper Studio, and the
 * others hold work a teacher already made, which stays theirs to open and edit.
 * The Generate button carries its own lock.
 */
export const ALWAYS_OPEN_STUDIOS = Object.freeze([
  'assessment', 'lesson_plan', 'scheme_of_work', 'worksheet', 'homework',
])

/**
 * Does this studio open, or show its locked sample? Pro, Max and an old 3-day
 * trial open every studio, and a gifted paper opens its own. `tool` may be a route slug ('exam-paper').
 */
export function opensStudio(tool, userProfile, now = new Date()) {
  const { plan, starter, limits } = allowanceFor(userProfile, now)
  if (plan !== 'free' && !starter) return true
  const key = String(tool || '').replace(/-/g, '_')
  return ALWAYS_OPEN_STUDIOS.includes(key) || Number(limits[key] ?? 0) > 0 || giftOpensStudio(userProfile, key, now)
}
