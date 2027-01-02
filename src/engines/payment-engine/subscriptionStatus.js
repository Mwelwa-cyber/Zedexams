// Subscription-status resolver for the reminder system.
//
// Normalises a user profile into ONE of four plain-language states —
// Free · Trial · Pro · Expired — for BOTH audiences (learner / teacher),
// whose Pro benefits differ. Every reminder surface (dashboard card, top
// banner, once-a-day popup, locked-feature modal, My Subscription page)
// reads its truth from here so the wording and the gating never drift.
//
// Dependency-light on purpose (inlines the super-admin role check, imports
// only dependency-free siblings) so the repo-root node test
// suite can `import` it directly — same pattern as src/engines/payment-engine/teacherPlans.js.

import { LEARNER_BENEFITS } from './learnerBenefits.js'
import {
  STARTER_NAME,
  isOnStarter,
  normalizeTeacherPlan,
  PLAN_LABELS,
  resolveTeacherPlan,
  starterPaperList,
} from './teacherPlans.js'

export const SUB_STATUS = {
  FREE:    'free',
  TRIAL:   'trial',
  PRO:     'pro',
  EXPIRED: 'expired',
}

export const AUDIENCE = {
  LEARNER: 'learner',
  TEACHER: 'teacher',
}

// What each audience unlocks on Pro. Phrased as benefits, never as "you must
// pay". Surfaces read these so learner vs teacher copy stays distinct.
export const PRO_BENEFITS = {
  learner: LEARNER_BENEFITS,
  teacher: [
    'More lesson plans and schemes of work',
    'Assessment and exam paper creation',
    'Word and PDF downloads',
    'Premium library content',
    'Every teacher studio tool',
  ],
}

// One-line summary of what's locked, used in compact banners / modals.
export const LOCKED_TAGLINE = {
  learner: 'Whole notes, every past paper question, exam mode and all the games',
  teacher: 'AI lesson plans, schemes, assessments, downloads and more',
}

function isSuperAdmin(profile) {
  const role = profile?.role
  return role === 'admin' || role === 'superAdmin'
}

function toDateValue(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') return value.toDate()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

// Picks the audience a reminder should speak to. Teachers (and super-admins
// acting in the teacher portal) get teacher copy; everyone else gets learner
// copy. Callers on a known surface pass an explicit audience.
export function audienceForProfile(profile) {
  return profile?.role === AUDIENCE.TEACHER ? AUDIENCE.TEACHER : AUDIENCE.LEARNER
}

// ── Learner state ───────────────────────────────────────────────────────────
function resolveLearnerState(profile, now) {
  if (isSuperAdmin(profile)) {
    return { status: SUB_STATUS.PRO, planType: 'admin', expiry: null }
  }

  const expiry = toDateValue(profile?.subscriptionExpiry)
  const expired = !!expiry && expiry <= now

  const hasActiveFlag =
    profile?.premium === true ||
    profile?.isPremium === true ||
    profile?.paymentStatus === 'active' ||
    profile?.subscriptionStatus === 'active' ||
    profile?.plan === 'premium'

  const planType = profile?.subscriptionPlan && profile.subscriptionPlan !== 'free'
    ? profile.subscriptionPlan
    : 'free'

  // Trial: only fires if a trial mechanism actually stamped the profile.
  // learnerTrialEndsAt is the opt-in learner free trial (functions/learnerTrial/).
  const trialExpiry = toDateValue(profile?.learnerTrialEndsAt ?? profile?.trialEndsAt ?? profile?.trialExpiry)
  const statusIsTrial =
    profile?.subscriptionStatus === 'trial' ||
    profile?.subscriptionStatus === 'trialing' ||
    profile?.planType === 'trial'
  const onTrial = statusIsTrial || (!!trialExpiry && trialExpiry > now)

  // Paid beats trial. A learner who buys during the free trial keeps a future
  // trial date on the profile, and reading that first called them "Trial" (with
  // the trial's end date) for the rest of it. A profile whose status IS the
  // trial has no purchase behind its dates, so it stays a trial.
  if (hasActiveFlag && !statusIsTrial && !!expiry && expiry > now) {
    return { status: SUB_STATUS.PRO, planType, expiry }
  }
  if (onTrial && !expired) {
    return { status: SUB_STATUS.TRIAL, planType: 'trial', expiry: trialExpiry || expiry }
  }
  if (hasActiveFlag && !expired) {
    return { status: SUB_STATUS.PRO, planType, expiry }
  }
  // Lapsed: an expiry in the past, or a paid plan/payment on file with the
  // access flags now cleared.
  const everSubscribed =
    expired ||
    !!profile?.subscriptionPaymentId ||
    (planType !== 'free' && !hasActiveFlag)
  if (everSubscribed) {
    return { status: SUB_STATUS.EXPIRED, planType, expiry }
  }
  return { status: SUB_STATUS.FREE, planType: 'free', expiry: null }
}

// ── Teacher state ───────────────────────────────────────────────────────────
function resolveTeacherState(profile, now) {
  // resolveTeacherPlan already returns 'max' for super-admins, 'trial' for an
  // running Free starter (or an old 3-day trial whose date has not passed: the
  // starter has no expiry while papers are left), and falls back to
  // 'free' once either a trial or a paid teacherPlanExpiresAt has passed.
  const livePlan = resolveTeacherPlan(profile, now) // 'free' | 'trial' | 'pro' | 'max'
  const teacherExpiry = toDateValue(profile?.teacherPlanExpiresAt)
  const trialExpiry = toDateValue(profile?.teacherTrialEndsAt)

  if (livePlan === 'pro' || livePlan === 'max') {
    return { status: SUB_STATUS.PRO, planType: livePlan, expiry: teacherExpiry }
  }
  // Deriving "on trial" from livePlan (rather than the raw teacherPlan field,
  // as this used to) is what lets a LAPSED trial fall through to FREE below
  // instead of reporting TRIAL forever with an expiry stuck in the past —
  // teacherPlan stays the literal string 'trial' after it ends (nothing ever
  // clears it), only teacherTrialEndsAt says whether it is still live.
  if (livePlan === 'trial') {
    return { status: SUB_STATUS.TRIAL, planType: 'trial', expiry: trialExpiry }
  }
  // Free now — was it ever a paid teacher plan that lapsed? (normalizeTeacherPlan
  // returns 'trial' for a lapsed trial too, which deliberately does not match
  // either arm here — a trial ending is not a subscription lapsing, so it must
  // resolve to FREE's "Unlock the toolkit" copy, never EXPIRED's "Renew Pro".)
  const normalized = normalizeTeacherPlan(profile?.teacherPlan) // 'pro'|'max'|'trial'|null
  const lapsed = (normalized === 'pro' || normalized === 'max') &&
    !!teacherExpiry && teacherExpiry <= now
  if (lapsed) {
    return { status: SUB_STATUS.EXPIRED, planType: normalized, expiry: teacherExpiry }
  }
  return { status: SUB_STATUS.FREE, planType: 'free', expiry: null }
}

/** Google Play will charge this plan again on its own. */
export function renewsByItself(profile) {
  return profile?.googlePlayAutoRenewing === true && profile?.cancelAtPeriodEnd !== true &&
    (!profile?.subscriptionProvider || profile.subscriptionProvider === 'google_play')
}

/**
 * What the Android app says about a plan that is still running, in place of a
 * buy or upgrade button. Google Play here cannot swap one plan for another: a
 * second one would be charged on top of the first. `until` is a ready date.
 */
export function runningPlanNote(profile, until) {
  if (renewsByItself(profile)) {
    return `It renews by itself${until ? ` on ${until}` : ''}. To change your plan, cancel this one in Google Play first. When it ends, you can choose another one here.`
  }
  if (profile?.subscriptionProvider === 'google_play' && profile?.googlePlayAutoRenewing === false) {
    return `You cancelled this in Google Play, so it will not renew.${until ? ` It stays open until ${until}. You can get a new one here after that.` : ''}`
  }
  return until
    ? `Your plan runs until ${until}. You can get a new one here after that.`
    : 'Your plan is open now.'
}

function daysBetween(future, now) {
  if (!future) return null
  const diff = Math.ceil((future.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  return diff > 0 ? diff : 0
}

/**
 * Resolve the full subscription-reminder view for a user.
 *
 * @param {object|null} profile  userProfile from AuthContext
 * @param {object} [opts]
 * @param {'learner'|'teacher'} [opts.audience] force an audience (defaults to role)
 * @param {Date} [opts.now] injectable clock for tests
 * @returns full status descriptor consumed by every reminder surface.
 */
export function resolveSubscriptionStatus(profile, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date()
  const audience = opts.audience || audienceForProfile(profile)

  const base = audience === AUDIENCE.TEACHER
    ? resolveTeacherState(profile, now)
    : resolveLearnerState(profile, now)

  const { status, planType, expiry } = base
  const isPro = status === SUB_STATUS.PRO
  const isTrial = status === SUB_STATUS.TRIAL
  const isFree = status === SUB_STATUS.FREE
  const isExpired = status === SUB_STATUS.EXPIRED
  const onStarter = isTrial && audience === AUDIENCE.TEACHER && isOnStarter(profile, now)

  // Pro and Trial both have live access → no upgrade/renew nagging. Free and
  // Expired are the only states that get reminders (req: "Once the user pays
  // and becomes Pro, remove all reminders automatically").
  const shouldRemind = isFree || isExpired

  const planLabel = isPro
    ? (audience === AUDIENCE.TEACHER ? (PLAN_LABELS[planType] || 'Pro') : 'Premium')
    : onStarter ? STARTER_NAME
    : isTrial ? 'Trial'
    : isExpired ? 'Expired'
    : 'Free'

  return {
    audience,
    status,
    planType,
    planLabel,
    isPro,
    isTrial,
    isFree,
    isExpired,
    shouldRemind,
    expiry,
    daysLeft: daysBetween(expiry, now),
    // The starter opens a few papers, not the whole of Pro.
    benefits: onStarter
      ? [...starterPaperList(), 'Word, PDF and print for these']
      : PRO_BENEFITS[audience] || PRO_BENEFITS.learner,
    lockedTagline: LOCKED_TAGLINE[audience] || LOCKED_TAGLINE.learner,
  }
}

// Friendly copy for the Free vs Expired reminder surfaces. Never "you must
// pay" — always benefit-led ("Upgrade to continue").
export function reminderCopy(status, audience) {
  const isTeacher = audience === AUDIENCE.TEACHER
  if (status === SUB_STATUS.EXPIRED) {
    return {
      tone: 'expired',
      badge: 'Expired Subscription',
      emoji: '⏳',
      title: isTeacher ? 'Your ZedExams Pro has ended' : 'Your Premium has ended',
      body: isTeacher
        ? 'Renew to keep your AI lesson plans, schemes of work, assessments and downloads.'
        : 'Renew to open whole notes, every past paper question and exam mode again.',
      cta: isTeacher ? 'Renew Pro' : 'Renew Premium',
    }
  }
  return {
    tone: 'free',
    badge: 'Free Plan',
    emoji: isTeacher ? '🎓' : '✨',
    title: isTeacher ? 'Unlock the full teacher toolkit' : 'Open everything with Premium',
    body: isTeacher
      ? 'This is part of ZedExams Pro — AI lesson plans, schemes, assessments, downloads and premium library content.'
      : 'This is part of Premium: whole notes, every past paper question, exam mode and all the games.',
    cta: isTeacher ? 'Upgrade to Pro' : 'Upgrade to Premium',
  }
}

// Which UpgradeModal portal + plan list an audience should open.
export function upgradePortal(audience) {
  if (audience === AUDIENCE.TEACHER) {
    // Offer both tiers so a teacher can choose Pro or step straight up to Max.
    return {
      portal: 'teacher',
      planIds: ['pro_monthly', 'pro_yearly', 'max_monthly', 'max_yearly'],
      defaultPlanId: 'pro_monthly',
    }
  }
  // day_pass is web-only; the Android Play panel drops it (resolveNativePlanIds).
  return { portal: 'learner', planIds: ['day_pass', 'weekly', 'monthly'], defaultPlanId: 'monthly' }
}
