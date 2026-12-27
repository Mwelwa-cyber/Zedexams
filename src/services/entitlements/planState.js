/**
 * planState — the pure half of the entitlements service.
 *
 * Takes a user profile and a usage reading, returns the one object every gate
 * in the app reasons about. No React, no Firebase, no clock of its own — the
 * `now` is injected, which is what lets the grace window, the quota reset and
 * the expiry fade all be tested as arithmetic rather than as timing.
 *
 * ── Grace is derived, never stored ─────────────────────────────────────
 *
 * `status: 'grace'` is `expired && now < expiresAt + 3 days`. Nothing writes a
 * grace flag, and nothing may: a stored flag needs a cron to clear it, and a
 * cron that misses a night leaves a lapsed account unlocked indefinitely.
 * Derived from the expiry, the window closes itself.
 *
 * During grace EVERYTHING stays unlocked. That is the point of the fade — the
 * user is still inside the value while being asked to renew, which converts
 * better than a wall and, more importantly, does not punish somebody whose
 * mobile money failed on a Tuesday.
 *
 * ── ageBand fails closed ───────────────────────────────────────────────
 *
 * A learner is `under18` unless the profile says otherwise. `isMinor === false`
 * is the only thing that makes a learner an adult, because that field is set
 * once at signup from a declared date of birth (see guardianConsentCore) and
 * its absence means we do not know. Not knowing resolves to under-18.
 *
 * What under-18 MEANS differs by platform, and `mayShowPrice` is where. On the
 * web a learner sees the price and a PARENT pays: the learner enters the
 * parent's mobile-money number and the parent approves the prompt on their own
 * phone. In the Android build a learner is shown no price and is routed to the
 * guardian ask, because Play's Families policy governs that listing.
 *
 * Teachers, parents and admins are `adult` — they are the account holder by
 * definition, and there is no guardian to route to.
 */

import { FREE_PAPERS_PER_WEEK } from './gates.js'

export const PLAN_STATUS = Object.freeze({
  ACTIVE: 'active',
  GRACE: 'grace',
  EXPIRED: 'expired',
})

export const AGE_BAND = Object.freeze({
  UNDER_18: 'under18',
  ADULT: 'adult',
})

/**
 * Days of full access after a subscription expires: none (2026-12).
 *
 * It was 3, and the app said so ("3 days of access left — everything still
 * works") while the quizzes, exams, notes and Listen all lock the moment the
 * plan ends (hasPremiumAccess, and the same strict expiry in firestore.rules
 * and storage.rules). A learner whose plan had just ended saw "Expired
 * Subscription" and "3 days of access left" at the top of the same screen,
 * over a locked note. The plan ends when it ends, so the reminders now say
 * that. Kept as a constant so the window can come back in ONE place — and if
 * it does, the access checks above have to grant it too, or the words lie.
 */
export const GRACE_DAYS = 0

/**
 * Is this a teacher inside the free teacher trial (functions/teacherTrial/)?
 *
 * Stamped as `teacherPlan: 'trial'` + `teacherTrialEndsAt`. `teacherPlan` stays
 * the literal string 'trial' after it ends — nothing resets it — so the date is
 * the whole test. The Free starter below has no date while papers are left. This is the trial half of `resolveTeacherPlan`
 * (src/engines/payment-engine/teacherPlans.js), restated because services/ sits
 * below engines/ in the layering and may not import it; test:entitlements fails
 * if the two ever disagree.
 *
 * It matters here because without it a teacher mid-trial resolved to the FREE
 * plan, and the header chip told them "Free · 188 of 200 left" while they had
 * Pro limits and a trial ending in days that nothing on screen mentioned.
 */
export function activeTeacherTrialEndsAt(profile, now = new Date()) {
  if (profile?.role !== 'teacher' || profile?.teacherPlan !== 'trial') return null
  const ends = toDate(profile?.teacherTrialEndsAt)
  return ends && ends > now ? ends : null
}

/** The Free starter's name and kind, restated for the same layering reason. */
export const STARTER_NAME = 'Free starter'
const STARTER_KIND = 'papers'

/**
 * Is this teacher on the Free starter (counted papers, not days)? True while
 * papers are left, and for the days its downloads stay open after the last.
 */
export function onTeacherStarter(profile, now = new Date()) {
  if (profile?.role !== 'teacher' || profile?.teacherPlan !== 'trial') return false
  if (profile?.teacherTrialKind !== STARTER_KIND) return false
  return !toDate(profile?.teacherTrialEndsAt) || Boolean(activeTeacherTrialEndsAt(profile, now))
}

/**
 * Is this a learner inside the opt-in learner free trial
 * (functions/learnerTrial/)? Server-written learnerTrialEndsAt is the whole
 * test; the trial writes no paid flags, so it is never read as a lapse.
 */
export function activeLearnerTrialEndsAt(profile, now = new Date()) {
  if (profile?.role === 'teacher') return null
  const ends = toDate(profile?.learnerTrialEndsAt)
  return ends && ends > now ? ends : null
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * Checkout plan id → ladder rung id. The ladder is what a surface names when
 * it talks about "your plan"; the checkout ids are what the payment system
 * charged. Anything unmapped but paid resolves to `month`, the middle rung —
 * an unrecognised paid plan is still a paid plan, and reporting it as `free`
 * would lock a paying account.
 */
const CHECKOUT_TO_RUNG = Object.freeze({
  day_pass: 'day',
  weekly: 'week',
  monthly: 'month',
  term_pass: 'term',
  exam_pass: 'exam',
  grade7_monthly: 'month',
  grade7_termly: 'term',
  grade12_monthly: 'month',
  full_platform_termly: 'term',
  single_subject_monthly: 'month',
  pro_monthly: 'month',
  pro_yearly: 'term',
  max_monthly: 'month',
  max_yearly: 'term',
})

const NON_LEARNER_ROLES = Object.freeze(['teacher', 'parent', 'admin', 'superAdmin'])

export function toDate(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') {
    const d = value.toDate()
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * `under18` unless we positively know otherwise. See the docblock — the
 * asymmetry is deliberate.
 */
export function resolveAgeBand(profile) {
  const role = profile?.role
  if (NON_LEARNER_ROLES.includes(role)) return AGE_BAND.ADULT
  return profile?.isMinor === false ? AGE_BAND.ADULT : AGE_BAND.UNDER_18
}

/**
 * May this session be shown a price, or a route to a checkout?
 *
 * Always yes (2026-10). A learner under 18 used to be withheld the price in the
 * Android build and routed to a guardian ask that mailed a Lenco link out of
 * the app. That route is closed: on Android every learner, minor or not, reaches
 * Google Play's own purchase sheet, which owns the price (and any Family Link
 * purchase approval) — ZedExams prints no Kwacha figure there, see
 * `AdultUnlockSheet` and `PlayUpgradePanel`. On the web a minor sees the price
 * and a parent pays on the same device.
 *
 * The `{ native }` option is accepted and ignored so existing call sites keep
 * compiling; it no longer changes the answer.
 */
// eslint-disable-next-line no-unused-vars
export function mayShowPrice(profile, _options) {
  return true
}

/**
 * Is a PARENT the one who pays for this profile's purchases?
 *
 * Drives wording only — "your parent's number", "ask your parent for the code"
 * — never access. What a minor may actually buy is decided on the server by
 * the consent gate (`assertLearnerCapability`), which this does not touch.
 * Only the web Lenco checkout renders where this is asked, so it takes no
 * platform argument.
 */
export function isGuardianPayer(profile) {
  return Boolean(profile) && resolveAgeBand(profile) === AGE_BAND.UNDER_18
}

function hasPaidFlag(profile) {
  return (
    profile?.premium === true ||
    profile?.isPremium === true ||
    profile?.paymentStatus === 'active' ||
    profile?.subscriptionStatus === 'active' ||
    profile?.plan === 'premium' ||
    profile?.teacherPlan === 'pro' ||
    profile?.teacherPlan === 'max'
  )
}

function everSubscribed(profile) {
  return (
    !!profile?.subscriptionPaymentId ||
    !!toDate(profile?.subscriptionExpiry) ||
    !!toDate(profile?.teacherPlanExpiresAt) ||
    (!!profile?.subscriptionPlan && profile.subscriptionPlan !== 'free')
  )
}

/**
 * Monday 00:00 local, strictly after `now`. Local rather than UTC because the
 * learner reads "unlocks on Monday" and checks it against their own calendar;
 * a Zambian learner told "Monday" and given a UTC boundary would find the
 * papers still locked at 01:00 on Monday morning.
 */
export function nextWeeklyReset(now = new Date()) {
  const at = toDate(now) || new Date()
  const start = new Date(at.getFullYear(), at.getMonth(), at.getDate())
  const dow = start.getDay() // 0 Sun … 1 Mon
  const daysUntilMonday = ((1 - dow + 7) % 7) || 7
  return new Date(start.getTime() + daysUntilMonday * MS_PER_DAY)
}

/** First of next month, 00:00 local — when a monthly generation quota resets. */
export function nextMonthlyReset(now = new Date()) {
  const at = toDate(now) || new Date()
  return new Date(at.getFullYear(), at.getMonth() + 1, 1)
}

/**
 * Resolve the plan state.
 *
 * @param {object|null} profile           userProfile from AuthContext
 * @param {object} [opts]
 * @param {Date}   [opts.now]
 * @param {object} [opts.used]            observed usage, e.g. { papersThisWeek: 3 }
 * @param {object} [opts.quotas]          quota overrides (teacher caps are plan-derived)
 * @returns {object} plan state — see the module docblock and the spec's shape.
 */
export function resolvePlanState(profile, opts = {}) {
  const now = toDate(opts.now) || new Date()
  const role = profile?.role === 'teacher' ? 'teacher'
    : (profile?.role === 'admin' || profile?.role === 'superAdmin') ? 'admin'
    : 'learner'
  const isStaff = role === 'admin'

  const expiresAt = toDate(profile?.subscriptionExpiry) || toDate(profile?.teacherPlanExpiresAt)
  const paid = hasPaidFlag(profile)
  const lifetime = profile?.subscriptionLifetime === true
  // Paid beats trial: a learner who buys during the free trial keeps a future
  // learnerTrialEndsAt on the profile, and reading it first called a paying
  // account "Trial". A teacher's trial needs no such check, because paying
  // replaces teacherPlan 'trial' itself.
  const livePaid = paid && !!expiresAt && expiresAt > now
  const starter = onTeacherStarter(profile, now)
  const trialEndsAt = activeTeacherTrialEndsAt(profile, now) ||
    (livePaid ? null : activeLearnerTrialEndsAt(profile, now))

  // Staff and lifetime grants are permanently active with no expiry to fade
  // from. Everyone else: paid + unexpired is active; paid-but-lapsed enters
  // the derived grace window; a never-subscribed account is on the free plan
  // and its free plan is *active* — "expired" describes a lapse, and calling a
  // brand-new learner expired would put a grace ribbon on their first session.
  let status
  let plan
  if (isStaff || lifetime) {
    status = PLAN_STATUS.ACTIVE
    plan = 'term'
  } else if (trialEndsAt || starter) {
    // A live teacher trial or Free starter: active, no gate here (the server
    // counts its papers). It is
    // checked before the paid branch because a trial account carries no paid
    // flag, and before everSubscribed so a trial is never read as a lapse.
    status = PLAN_STATUS.ACTIVE
    plan = 'trial'
  } else if (paid && (!expiresAt || expiresAt > now)) {
    status = PLAN_STATUS.ACTIVE
    plan = CHECKOUT_TO_RUNG[profile?.subscriptionPlan] || 'month'
  } else if (everSubscribed(profile)) {
    const graceEnds = expiresAt ? new Date(expiresAt.getTime() + GRACE_DAYS * MS_PER_DAY) : null
    status = graceEnds && now < graceEnds ? PLAN_STATUS.GRACE : PLAN_STATUS.EXPIRED
    plan = status === PLAN_STATUS.GRACE
      ? (CHECKOUT_TO_RUNG[profile?.subscriptionPlan] || 'month')
      : 'free'
  } else {
    status = PLAN_STATUS.ACTIVE
    plan = 'free'
  }

  // Keyed on the STATUS, not on `!paid`. Nothing clears the paid flags when a
  // period ends (activation sets premium/subscriptionStatus/plan and no cron
  // resets them), so every real lapsed learner still reads as `paid` — and a
  // `!paid` guard here left graceEndsAt null for all of them, which is why the
  // chip said "Grace" with no countdown and the reminder card and ribbon lost
  // their day count.
  const graceEndsAt = status === PLAN_STATUS.GRACE && expiresAt
    ? new Date(expiresAt.getTime() + GRACE_DAYS * MS_PER_DAY)
    : null

  // Unlocked === "no gate applies". Grace is unlocked by design; so is any
  // active paid plan and any staff account.
  const unlocked = isStaff || lifetime || status === PLAN_STATUS.GRACE ||
    (status === PLAN_STATUS.ACTIVE && plan !== 'free')

  const used = {
    papersThisWeek: Math.max(0, Number(opts.used?.papersThisWeek || 0)),
    aiGenerationsThisMonth: Math.max(0, Number(opts.used?.aiGenerationsThisMonth || 0)),
  }

  // Every quota states its reset date. A lock with no stated reset reads as
  // extortion; "unlocks Monday" reads as a rule — so `resetsAt` is not
  // optional and a surface that cannot find one is a bug, not a bare lock.
  const quotas = {
    papersThisWeek: Number.isFinite(opts.quotas?.papersThisWeek)
      ? opts.quotas.papersThisWeek
      : FREE_PAPERS_PER_WEEK,
    aiGenerationsThisMonth: Number.isFinite(opts.quotas?.aiGenerationsThisMonth)
      ? opts.quotas.aiGenerationsThisMonth
      : 0,
  }

  return {
    plan,
    status,
    expiresAt,
    graceEndsAt,
    trialEndsAt,
    starter,
    role,
    ageBand: resolveAgeBand(profile),
    unlocked,
    quotas,
    used,
    resetsAt: {
      papersThisWeek: nextWeeklyReset(now),
      aiGenerationsThisMonth: nextMonthlyReset(now),
    },
  }
}

/**
 * How many of a quota remain. `Infinity` for an unlocked account so callers
 * can compare without special-casing, and never negative — a learner who
 * somehow used four of three papers is at zero, not at minus one.
 */
export function quotaLeft(planState, quotaKey) {
  if (!planState || !quotaKey) return 0
  if (planState.unlocked) return Infinity
  const cap = Number(planState.quotas?.[quotaKey])
  if (!Number.isFinite(cap)) return Infinity
  const spent = Number(planState.used?.[quotaKey] || 0)
  return Math.max(0, cap - spent)
}

/**
 * Whether a gate is locked for this plan state.
 *
 * A quota gate is locked when the quota is spent. A plan-only gate is locked
 * whenever the account is not unlocked. Grace short-circuits both, which is
 * the single line that makes "everything stays unlocked during grace" true
 * everywhere rather than at each call site.
 */
export function isGateLocked(planState, gateId, gateRegistry) {
  if (!planState || !gateId) return false
  if (planState.unlocked) return false
  const gate = gateRegistry?.[gateId]
  if (!gate) return false
  if (gate.quota) return quotaLeft(planState, gate.quota) <= 0
  return true
}

/**
 * Whole days of grace remaining, rounded up so the last partial day still
 * reads "1 day left" rather than "0". Null when there is no end to count to.
 */
export function graceDaysLeft(planState, now = new Date()) {
  const ends = toDate(planState?.graceEndsAt)
  if (!ends) return null
  const from = toDate(now) || new Date()
  return Math.max(1, Math.ceil((ends.getTime() - from.getTime()) / MS_PER_DAY))
}

/** Whole hours of a trial remaining, rounded up; for the last day of a trial. */
export function trialHoursLeft(planState, now = new Date()) {
  const ends = toDate(planState?.trialEndsAt)
  if (!ends) return null
  const from = toDate(now) || new Date()
  return Math.max(1, Math.ceil((ends.getTime() - from.getTime()) / (60 * 60 * 1000)))
}

/** Whole days of the trial remaining, rounded up like graceDaysLeft. */
export function trialDaysLeft(planState, now = new Date()) {
  const ends = toDate(planState?.trialEndsAt)
  if (!ends) return null
  const from = toDate(now) || new Date()
  return Math.max(1, Math.ceil((ends.getTime() - from.getTime()) / MS_PER_DAY))
}

/** Papers of the Free starter: how many it has and how many are left. */
function starterPapers(planState) {
  const cap = Number(planState.quotas?.aiGenerationsThisMonth) || 0
  const used = Number(planState.used?.aiGenerationsThisMonth) || 0
  return { cap, left: Math.max(0, cap - used) }
}

/**
 * Chip text: `Free · 2 of 3 left` or `0 left` (teacher) / `Trial · 4 days left`
 * / `Free starter · 3 left` / `Grace · 2 days left` / `Premium`. `''` means "draw no chip".
 *
 * A teacher's chip counts documents made with AI and says "of N" so the cap is visible
 * without opening anything; "Grace" alone told nobody what it meant.
 *
 * A learner on the free plan has NO chip (2026-12, owner decision). It read
 * "Free · 3 left" from the weekly paper quota, but past papers are free and no
 * screen spends that quota, so the count never moved and read as days left.
 */
export function planChipLabel(planState, now = new Date()) {
  if (!planState) return ''
  if (planState.starter) {
    const { cap, left } = starterPapers(planState)
    if (!cap) return STARTER_NAME
    // Short: the chip shares a phone header with the bell and the menu.
    return `${STARTER_NAME} · ${left} left`
  }
  if (planState.plan === 'trial') {
    const hours = trialHoursLeft(planState, now)
    if (hours != null && hours < 24) return `Trial · ${hours} ${hours === 1 ? 'hour' : 'hours'} left`
    const days = trialDaysLeft(planState, now)
    return days == null ? 'Trial' : `Trial · ${days} ${days === 1 ? 'day' : 'days'} left`
  }
  if (planState.status === PLAN_STATUS.GRACE) {
    const days = graceDaysLeft(planState, now)
    if (days == null) return 'Grace'
    return `Grace · ${days} ${days === 1 ? 'day' : 'days'} left`
  }
  if (planState.unlocked) return 'Premium'
  if (planState.role !== 'teacher') return ''
  // The Free plan makes nothing with AI, so there is no count to show.
  if (!teacherCapLoaded(planState)) return 'Free'
  const left = quotaLeft(planState, 'aiGenerationsThisMonth')
  if (!Number.isFinite(left)) return 'Free'
  if (left <= 0) return '0 left'
  const cap = Number(planState.quotas?.aiGenerationsThisMonth)
  return Number.isFinite(cap) && cap > 0
    ? `Free · ${left} of ${cap} left`
    : `Free · ${left} left`
}

/**
 * Plain-English explanation for the chip's tooltip / screen-reader label.
 * Says what the state MEANS, and — during grace — what the free plan would
 * allow afterwards, since the quota is not binding while everything is open.
 */
export function planChipHint(planState, now = new Date()) {
  if (!planState) return ''
  const isTeacher = planState.role === 'teacher'
  const freeLine = () => {
    if (!isTeacher) return ''
    const cap = Number(planState.quotas?.aiGenerationsThisMonth)
    if (!Number.isFinite(cap) || cap <= 0) return ''
    const left = quotaLeft({ ...planState, unlocked: false }, 'aiGenerationsThisMonth')
    return ` On the free plan you can make ${left} of ${cap} documents with AI this month.`
  }
  if (planState.plan === 'trial' && planState.role !== 'teacher') {
    return 'Free trial: every past paper, note and result for your grade is open. After that you go back to the free plan unless you choose one.'
  }
  if (planState.starter) {
    const { cap, left } = starterPapers(planState)
    if (cap && left <= 0) return 'You have made all your free papers. Your work is saved. To make more, pick a plan.'
    return 'Papers you can still make with AI for free. They are counted once, and no days are counted.'
  }
  if (planState.plan === 'trial') {
    const days = trialDaysLeft(planState, now)
    const when = days == null ? 'for a few more days' : `for ${days} more ${days === 1 ? 'day' : 'days'}`
    return `Free Pro trial: every studio is open with Pro limits ${when}. After that you move to the Free plan unless you upgrade.`
  }
  if (planState.status === PLAN_STATUS.GRACE) {
    const days = graceDaysLeft(planState, now)
    const when = days == null ? 'for a few more days' : `for ${days} more ${days === 1 ? 'day' : 'days'}`
    return `Your subscription has ended, but everything still works ${when} while you renew.${freeLine()}`
  }
  if (planState.unlocked) return 'Premium: everything is unlocked.'
  if (!isTeacher) return ''
  return teacherCapLoaded(planState)
    ? 'Free plan: documents you can still make with AI this month.'
    : 'You are on the Free plan.'
}

/** 0 on the Free plan, which makes nothing with AI, and while counts load. */
function teacherCapLoaded(planState) {
  return Number(planState?.quotas?.aiGenerationsThisMonth) > 0
}

/** Chip tone, so the header does not re-derive "is this the amber one". */
export function planChipTone(planState) {
  if (!planState) return 'neutral'
  // Not 'premium': PlanChip hides a premium-toned chip, and a trial is the one
  // unlocked state with a count worth showing.
  if (planState.plan === 'trial') return 'free'
  if (planState.status === PLAN_STATUS.GRACE) return 'warn'
  if (planState.unlocked) return 'premium'
  if (planState.role === 'teacher' && !teacherCapLoaded(planState)) return 'free'
  const key = planState.role === 'teacher' ? 'aiGenerationsThisMonth' : 'papersThisWeek'
  return quotaLeft(planState, key) > 0 ? 'free' : 'warn'
}

/**
 * "Monday" / "1 September" — the reset date in the words a lock card uses.
 * Returns '' when there is no date, and every caller of this treats '' as a
 * failure to render the lock rather than as a lock without a reset.
 */
export function formatResetDate(date, now = new Date()) {
  const at = toDate(date)
  if (!at) return ''
  const from = toDate(now) || new Date()
  const days = Math.ceil((at.getTime() - from.getTime()) / MS_PER_DAY)
  if (days <= 7 && days > 0) {
    return at.toLocaleDateString(undefined, { weekday: 'long' })
  }
  return at.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
}
