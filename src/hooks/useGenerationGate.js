// useGenerationGate — the client-side pre-flight that stops a teacher from
// even entering the "Generating…" state once they've hit a cap.
//
// Why this exists: the server has always gated quotas, but the studios used
// to flip into "Generating…", round-trip the backend, and only THEN surface
// the limit error — so a capped teacher watched the first step start and
// finish before being told to pay. This hook lets each studio ask
// `ensureCanGenerate(tool)` BEFORE it does anything: if the teacher is out of
// quota (and has no purchased top-up credit), it opens the right paywall
// immediately and the studio returns without starting.
//
// A purchased top-up credit (K25, one extra generation, any tool — see
// functions/teacherTools/usageMeter.js) bypasses the block here exactly as it
// does on the server, so the gate stays in lock-step with what the backend
// will actually allow.

import { useAuth } from '../contexts/AuthContext'
import { useTeacherUsage, TOOL_TO_FEATURE, FEATURE_LABELS } from './useTeacherUsage'
import { paywall } from '../engines/payment-engine/paywall'
import {
  MAX_ONLY_TOOLS,
  PLAN_LIMITS,
  PLAN_LABELS,
  DAILY_LIMITS,
  isStarterOffered,
  upgradeTargetFor,
} from '../engines/payment-engine/teacherPlans'
import { isSuperAdmin } from '../utils/permissions'
import { nextDailyResetMs } from '../utils/usageReset'

const MAX_ONLY_FEATURES = new Set(
  MAX_ONLY_TOOLS.map((tool) => TOOL_TO_FEATURE[tool]).filter(Boolean)
)

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

/**
 * @param {string} uid  current teacher's uid
 * @returns {{ ensureCanGenerate: (toolKey: string) => boolean, usage: object|null }}
 *   ensureCanGenerate returns true when the studio may proceed; when it
 *   returns false it has already shown the appropriate paywall.
 */
export function useGenerationGate(uid) {
  const { userProfile } = useAuth()
  const { data } = useTeacherUsage(uid)
  const admin = isSuperAdmin(userProfile)

  function ensureCanGenerate(toolKey) {
    // Admins are never metered; if the meter hasn't loaded yet, fall through
    // to the server gate rather than blocking a legitimate generation.
    if (admin || !data) return true

    const feature = TOOL_TO_FEATURE[toolKey] || toolKey
    const cap = Number(data.caps?.[feature] ?? 0)
    const used = Number(data.used?.[feature] ?? 0)
    const monthlyBlocked = used >= cap // cap 0 (not on plan) counts as blocked
    // daily null: no daily cap (the Free starter).
    const dailyBlocked = data.daily != null && Number(data.today || 0) >= Number(data.daily)

    if (!monthlyBlocked && !dailyBlocked) return true

    // A purchased top-up credit covers either cap, on any tool — let it
    // through; the server consumes one credit atomically.
    if (Number(data.credits || 0) > 0) return true
    // So does a gifted paper of this kind.
    if (Number(data.gifts?.[feature] || 0) > 0) return true

    // Out of quota and no credit → open the matching paywall and stop.
    // The context carries the limit, the use and the reset, plus the plan to
    // suggest — `upgradeTo` is null when no higher plan raises this limit, so
    // the pop-up never tells a teacher to buy something that changes nothing.
    const label = FEATURE_LABELS[feature] || feature
    const limitCtx = (kind) => {
      const upgradeTo = upgradeTargetFor(data.plan, toolKey, kind)
      return {
        tool: toolKey,
        plan: data.plan,
        planLabel: data.planLabel,
        kind,
        used: kind === 'daily' ? Number(data.today || 0) : used,
        limit: kind === 'daily' ? Number(data.daily || 0) : cap,
        upgradeTo,
        upgradeLimit: upgradeTo
          ? Number(kind === 'daily' ? DAILY_LIMITS[upgradeTo] : PLAN_LIMITS[upgradeTo]?.[toolKey]) || null
          : null,
        // Counted once (the Free starter), so the pop-up promises no new month.
        total: Boolean(data.total),
        // Not started their Free starter yet: the pop-up offers it, not a plan.
        starterOffered: isStarterOffered(userProfile),
        resetDays: data.resetDays,
        resetsAt: kind === 'daily' ? nextDailyResetMs() : null,
      }
    }
    if (monthlyBlocked && MAX_ONLY_FEATURES.has(feature) && data.plan !== 'max') {
      paywall.show('max-feature', { ...limitCtx('monthly'), feature: capitalize(label) })
    } else if (monthlyBlocked && cap === 0) {
      // Feature not included on the current plan at all (e.g. notes on Free).
      paywall.show('feature-locked', { ...limitCtx('monthly'), feature: capitalize(label) })
    } else if (monthlyBlocked) {
      paywall.show('monthly-limit', { ...limitCtx('monthly'), feature: label })
    } else {
      paywall.show('daily-cap', { ...limitCtx('daily'), feature: label })
    }
    return false
  }

  return { ensureCanGenerate, usage: data }
}

/**
 * Turns the server's quota refusal (functions/teacherTools/usageMeter.js —
 * HttpsError details `{reason, tool, plan, used, limit, upgradeTo, resetsAt}`)
 * into the paywall context the pre-flight above builds, so a refusal the
 * server catches (stale client meter) reads exactly like one the client
 * catches: the limit, the use, the reset, and an upgrade only when it helps.
 *
 * @param {object} details  error.details from the callable
 * @param {string} feature  human label ("lesson plans")
 * @returns {{reason: string, ctx: object} | null}  null when not a quota refusal
 */
export function quotaPaywallFromDetails(details, feature) {
  const reason = details && typeof details.reason === 'string' ? details.reason : ''
  if (!['monthly-limit', 'daily-cap', 'max-only'].includes(reason)) return null
  const tool = details.tool || null
  const plan = typeof details.plan === 'string' ? details.plan : null
  const kind = reason === 'daily-cap' ? 'daily' : 'monthly'
  const upgradeTo = plan
    ? (details.upgradeTo !== undefined ? details.upgradeTo : upgradeTargetFor(plan, tool, kind))
    : undefined
  const ctx = { feature, tool }
  if (plan) {
    Object.assign(ctx, {
      plan,
      planLabel: plan === 'trial' && details.total !== true ? 'Trial' : PLAN_LABELS[plan] || plan,
      kind,
      used: Number(details.used || 0),
      limit: Number(details.limit || 0),
      total: details.total === true,
      upgradeTo: upgradeTo || null,
      upgradeLimit: upgradeTo
        ? Number(kind === 'daily' ? DAILY_LIMITS[upgradeTo] : PLAN_LIMITS[upgradeTo]?.[tool]) || null
        : null,
      resetsAt: details.resetsAt ? Date.parse(details.resetsAt) || null : null,
    })
  }
  if (reason === 'max-only') return { reason: 'max-feature', ctx: { ...ctx, feature: capitalize(feature) } }
  // Nothing of this on the plan at all: the words of a locked feature, not of a
  // limit that was used up ("You've used 0 of your 0").
  if (reason === 'monthly-limit' && plan && ctx.limit <= 0) {
    return { reason: 'feature-locked', ctx: { ...ctx, feature: capitalize(feature) } }
  }
  return { reason, ctx }
}
