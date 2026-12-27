// upgradeScenarios — the copy map behind the compact contextual upgrade
// pop-up (ContextualUpgradeModal, hosted by PaywallHost).
//
// One resolver turns a paywall bus event — `paywall.show(reason, ctx)` — into
// everything the pop-up renders: heading, description, plan summary, at most
// three benefits, the primary CTA and the secondary action. Copy is
// contextual: it names the exact studio/feature that was blocked (from
// ctx.tool / ctx.feature) instead of one generic "you hit a limit" message.
//
// Pure module on purpose: prices come from the canonical client catalogue
// (subscriptionConfig PLANS — server-authoritative amounts are always
// recomputed in functions/plans.js at charge time), and there are no Firebase
// or React imports, so the whole map is unit-testable under Vitest with no
// mocks.
//
// Native (Capacitor Android) rule, per Google Play policy: every purchase
// runs through Play Billing, so ZMW price literals and the K25 Lenco one-off
// never render — pass { native: true } and the resolver strips them.

import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import {
  DAILY_LIMITS,
  PLAN_LIMITS,
  STARTER_DOWNLOAD_DAYS,
  STARTER_NAME,
  STARTER_PAPERS,
  paperCountText,
  starterPaperList,
} from '../../../engines/payment-engine/teacherPlans'
import { FREE_TEACHER_SENTENCE, capitalizeFirst, lowerFirst } from '../../../engines/payment-engine/featureWords'

export const UPGRADE_REASONS = ['feature-locked', 'monthly-limit', 'daily-cap', 'max-feature', 'download-locked', 'ai-locked']

// K25 top-up — existing offer string, kept verbatim from the previous paywall
// (the amount itself is charged server-side from functions/plans.js
// topup_generation; this label is display copy only).
const TOPUP_SECONDARY = { action: 'topup', label: 'Pay K25 — one extra now' }

// Papers a Free teacher could always buy one of from this pop-up.
const FREE_TOPUP_TOOLS = ['lesson_plan', 'scheme_of_work', 'worksheet', 'homework']

const PRO_BENEFITS = [
  `Up to ${DAILY_LIMITS.pro} made with AI a day`,
  'Unbranded Word & PDF downloads',
  'More schemes of work and tests, plus SBA tasks',
]

const MAX_BENEFITS = [
  `Up to ${PLAN_LIMITS.max.assessment} assessment papers a month, with marking keys`,
  `Up to ${DAILY_LIMITS.max} made with AI a day`,
  'Everything in Pro included',
]

// "K59/mo" — derived from the canonical catalogue, never hard-coded here.
function shortPrice(planId) {
  const plan = PLANS[planId]
  if (!plan || !Number(plan.priceZMW)) return ''
  return `K${plan.priceZMW}/${plan.billing === 'yearly' ? 'yr' : 'mo'}`
}

// "K59/month" — the plan-summary chip ("Teacher Pro — K59/month").
function longPrice(planId) {
  const plan = PLANS[planId]
  if (!plan || !Number(plan.priceZMW)) return ''
  return `K${plan.priceZMW}/${plan.billing === 'yearly' ? 'year' : 'month'}`
}

const PLAN_TARGETS = {
  pro: {
    planTarget: 'pro',
    planIds: ['pro_monthly', 'pro_yearly'],
    defaultPlanId: 'pro_monthly',
    planName: 'Teacher Pro',
  },
  max: {
    planTarget: 'max',
    planIds: ['max_monthly', 'max_yearly'],
    defaultPlanId: 'max_monthly',
    planName: 'Teacher Max',
  },
}

// A teacher who has not started the Free starter yet meets it here first, on
// one of the papers it includes, not a price. The button opens My
// Subscription, whose card says what it gives and starts it on a tap.
function starterScenario() {
  return {
    icon: '🎁',
    tag: `✦ ${STARTER_NAME}`,
    heading: 'Try it free first',
    description: 'Make these with AI before you pay. No card, and nothing is charged.',
    note: null,
    benefits: starterPaperList(),
    primaryAction: 'starter',
    primaryLabel: 'Start free',
    planTarget: 'starter',
    planIds: null,
    defaultPlanId: null,
    secondary: null,
    planSummary: null,
    dismissLabel: 'Not now',
    footerNote: null,
  }
}

function offersStarter(ctx) {
  return ctx.starterOffered === true && Object.prototype.hasOwnProperty.call(STARTER_PAPERS, String(ctx.tool))
}

// Studio-specific phrasings, keyed by the tool id the gate passes in ctx.tool
// (the same ids the usage meter counts). Anything not listed falls back to a
// template built from ctx.feature — new studios degrade gracefully.
const TOOL_DESCRIPTIONS = {
  lesson_plan:
    'Your saved work is safe. Upgrade to continue creating lesson plans, tests and other teaching materials.',
  worksheet:
    'Your saved work is safe. Upgrade to continue creating worksheets, lesson plans and other teaching materials.',
  scheme_of_work:
    'Your saved work is safe. Upgrade to make schemes of work for the whole term.',
  homework:
    'Your saved work is safe. Upgrade to continue creating homework, lesson plans and other teaching materials.',
  notes:
    'Your saved work is safe. Upgrade to continue preparing teacher notes and other teaching materials.',
  zedphonics:
    'Show any sound to your class, keep each child’s sound and level in My class, and open the lessons, games and stories. The alphabet, the guide and the phonics notes stay free.',
}

function proScenario(overrides) {
  return {
    ...PLAN_TARGETS.pro,
    benefits: PRO_BENEFITS,
    ...overrides,
  }
}

// The gate (useGenerationGate) passes the facts of the limit that stopped
// the teacher: plan, used, limit and `upgradeTo` ('pro' | 'max' | null —
// null when no higher plan raises this limit). Older callers pass only a
// feature name and keep the earlier copy.
function hasLimitFacts(ctx) {
  return typeof ctx.plan === 'string' && Number.isFinite(Number(ctx.limit)) && 'upgradeTo' in ctx
}

// "02:00" — when the daily allowance starts again, in the device's own time.
function clockOf(ms) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
}

// "1 January" — the first day of next month (the meter's months are UTC).
function nextMonthStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

// A limit pop-up that says what the limit is, how much was used and when it
// starts again — and offers an upgrade only when a higher plan actually raises
// THAT limit. A Pro teacher once read "Upgrade to Pro" on a cap Pro shared
// with Free and took it for a failed payment.
function limitScenario(kind, feature, ctx, { native = false } = {}) {
  const used = Number(ctx.used || 0)
  const limit = Number(ctx.limit || 0)
  const planLabel = ctx.planLabel || capitalizeFirst(ctx.plan)
  const target = ctx.upgradeTo === 'pro' || ctx.upgradeTo === 'max' ? ctx.upgradeTo : null
  const targetName = target === 'max' ? 'Max' : 'Pro'
  const upgradeLimit = Number(ctx.upgradeLimit) || 0
  const noun = lowerFirst(feature) || 'documents'

  let heading
  let description
  let note
  if (kind === 'daily') {
    heading = `You've made ${used} of ${limit} with AI today`
    description =
      `Your ${planLabel} plan lets you make ${limit} things with AI a day, across all studios. ` +
      'Your saved work is safe.'
    const at = Number(ctx.resetsAt) > 0 ? clockOf(Number(ctx.resetsAt)) : null
    note = at ? `The next day starts at ${at}.` : 'You can make more tomorrow.'
    if (target && upgradeLimit) description += ` The ${targetName} plan lets you make ${upgradeLimit} a day.`
  } else if (ctx.plan === 'trial') {
    // The Free starter (or an old 3-day trial still running) is a small taste,
    // not a month: say what it included and what Pro gives, with the price
    // (operator decision, 2026-12-14). Native leaves the ZMW price out (Play
    // shows its own), like every price here.
    const price = native ? '' : longPrice('pro_monthly').replace('/month', ' a month')
    if (ctx.total) {
      heading = `You've made the ${paperCountText(ctx.tool, limit) || `${limit} ${noun}`} in your ${STARTER_NAME}`
      description = 'Your saved work is safe.'
      note = `You can download what you made for ${STARTER_DOWNLOAD_DAYS} days after your last free paper.`
    } else {
      heading = `You've used your trial's ${limit} ${noun}`
      description = `Your free trial includes ${limit} ${noun}. Your saved work is safe.`
      note = null
    }
    if (target && upgradeLimit) {
      description += ` ${target === 'max' ? 'Teacher Max' : 'Teacher Pro'} gives you ${upgradeLimit} ${noun} a month` +
        (target === 'pro' && price ? `, for ${price}.` : '.')
    }
  } else {
    heading = `You've used ${used} of your ${limit} ${noun} this month`
    description =
      `Your ${planLabel} plan allows ${limit} ${noun} a month. Your saved work is safe.`
    note = `Your ${noun} allowance starts again on ${nextMonthStart()}.`
    if (target && upgradeLimit) description += ` The ${targetName} plan allows ${upgradeLimit} a month.`
  }

  const base = {
    icon: kind === 'daily' ? '⏳' : '📄',
    tag: kind === 'daily'
      ? '⏱ Daily limit reached'
      : ctx.total ? `✦ ${STARTER_NAME}` : '⏱ Monthly limit reached',
    heading,
    description,
    note,
    secondary: TOPUP_SECONDARY,
  }
  if (!target) {
    // Nothing to sell: say what happened and let them close it.
    return { ...base, planTarget: null, planIds: null, defaultPlanId: null, benefits: [], noUpgrade: true }
  }
  return target === 'max'
    ? { ...PLAN_TARGETS.max, benefits: MAX_BENEFITS, ...base }
    : proScenario(base)
}

/**
 * @param {string} reason  paywall bus reason
 * @param {object} ctx     bus context: { feature, tool, resetDays }
 * @param {object} opts    { native } — Capacitor Android build
 * @returns {object|null}  scenario for ContextualUpgradeModal, or null for
 *                         reasons this pop-up does not handle
 *                         (e.g. 'quiz-preview-limit' → QuizLimitPopup).
 */
export function resolveUpgradeScenario(reason, ctx = {}, { native = false } = {}) {
  const feature = ctx.feature || ''
  let scenario = null

  // A locked unit of a book (features/teacherBooks BookLock). The lock card there
  // has already said what Pro opens, so its button goes to the checkout.
  if (reason === 'book-locked') return { reason, ...PLAN_TARGETS.pro, straightToCheckout: true }

  if (offersStarter(ctx)) return { reason, ...starterScenario() }

  if (reason === 'feature-locked') {
    scenario = proScenario({
      icon: '🔒',
      tag: '✦ Pro and Max',
      heading: `Unlock ${lowerFirst(feature) || 'this studio'}`,
      description:
        TOOL_DESCRIPTIONS[ctx.tool] ||
        `This studio is part of the Pro and Max plans.${ctx.plan === 'trial' ? '' : ` ${FREE_TEACHER_SENTENCE}`}`,
      secondary: ctx.plan === 'free' && FREE_TOPUP_TOOLS.includes(ctx.tool) ? TOPUP_SECONDARY : null,
    })
  } else if (reason === 'monthly-limit') {
    scenario = hasLimitFacts(ctx)
      ? limitScenario('monthly', feature, ctx, { native })
      : proScenario({
        icon: '📄',
        tag: '⏱ Monthly limit reached',
        heading: feature
          ? `You've reached this month's ${lowerFirst(feature)} limit`
          : "You've reached this month's limit",
        description:
          TOOL_DESCRIPTIONS[ctx.tool] ||
          'Your saved work is safe. Upgrade to continue preparing teaching materials without interruption.',
        note: Number(ctx.resetDays) > 0
          ? `Your allowance resets in ${ctx.resetDays} day${Number(ctx.resetDays) === 1 ? '' : 's'}.`
          : null,
        secondary: TOPUP_SECONDARY,
      })
  } else if (reason === 'daily-cap') {
    scenario = hasLimitFacts(ctx)
      ? limitScenario('daily', feature, ctx, { native })
      : proScenario({
        icon: '⏳',
        tag: '⏱ Daily limit reached',
        heading: "You've reached today's limit for making work with AI",
        description:
          'Your work is saved. Upgrade to make more each day, or come back tomorrow.',
        secondary: TOPUP_SECONDARY,
      })
  } else if (reason === 'download-locked') {
    // Word, PDF, Excel and print downloads are for Free starter, Pro and Max teachers
    // (engines/payment-engine/teacherDownloads.js). The work itself stays
    // on screen and saved; only the file is held back.
    scenario = proScenario({
      icon: '📥',
      tag: '✦ Pro download',
      heading: ctx.starter ? 'This download comes with Pro' : 'Downloads come with Pro',
      description: ctx.starter
        ? `Your ${STARTER_NAME} opens downloads of lesson plans, schemes of work and test papers. Upgrade to Pro to download or print this too. Your work is saved.`
        : 'Your work is saved and you can keep using it here. Upgrade to Pro to download it as a Word, Excel or PDF file, or to print it.',
      secondary: null,
    })
  } else if (reason === 'ai-locked') {
    // Zed AI questions in the Assessment Studio are for Pro and Max teachers
    // (teacherDownloads.js requirePaidTeacherAi).
    scenario = ctx.tool === 'class_list'
      ? proScenario({
        icon: '📷',
        tag: '✦ Pro feature',
        heading: 'Capture class list comes with Pro',
        description:
          'You can still type learners in, paste names or import an Excel or CSV file. Upgrade to Pro to have Zed read a photo of your register.',
        secondary: null,
      })
      : proScenario({
        icon: '✨',
        tag: '✦ Pro feature',
        heading: 'Zed AI questions come with Pro',
        description:
          'You can still type your own questions and preview the paper. Upgrade to Pro to have Zed write questions for you.',
        secondary: null,
      })
  } else if (reason === 'max-feature') {
    scenario = {
      ...PLAN_TARGETS.max,
      icon: '🦅',
      tag: '🦅 Max plan',
      heading: `Unlock more ${lowerFirst(feature) || 'full papers'}`,
      description: `You've used this month's ${lowerFirst(feature) || 'papers'}. Your saved work is safe. The Max plan lets you make up to ${PLAN_LIMITS.max.assessment} a month.`,
      benefits: MAX_BENEFITS,
      secondary: TOPUP_SECONDARY,
    }
  }

  if (!scenario) return null

  if (scenario.noUpgrade) {
    return {
      reason,
      ...scenario,
      primaryLabel: null,
      secondary: native ? null : scenario.secondary || null,
      planSummary: null,
      dismissLabel: 'OK',
      footerNote: null,
    }
  }

  const price = shortPrice(scenario.defaultPlanId)
  const planLabel = scenario.planTarget === 'max' ? 'Upgrade to Max' : 'Upgrade to Pro'

  return {
    reason,
    note: null,
    ...scenario,
    // Native strips ZMW literals (Play shows its own localized price) and the
    // Lenco K25 one-off (no Play product for it).
    primaryLabel: native || !price ? planLabel : `${planLabel} · ${price}`,
    secondary: native ? null : scenario.secondary || null,
    planSummary: {
      name: scenario.planName,
      priceLabel: native ? null : longPrice(scenario.defaultPlanId) || null,
    },
    dismissLabel: 'Not now',
    footerNote: native
      ? 'Cancel anytime in the Play Store'
      : 'One payment. It does not renew by itself.',
  }
}
