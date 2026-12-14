/**
 * Pure helpers for the admin "Account record" card on a user's profile:
 * the payments made by or for this person, and a teacher's tool usage this
 * month. No Firebase here, so the rules are testable without a database.
 *
 * Nothing in this card is new data. Payments are the payments/{id} documents
 * every payment path already writes (Lenco, Google Play, admin grant); usage
 * is the same usageMeters/{uid}/periods/{yyyymm} counter the server gates
 * teacher tools on and the teacher's own dashboard reads.
 */
import { toMillis } from '../../../shared/utils/loginSessionCore'
import { PLAN_LABELS, normalizeTeacherPlan, resolveTeacherPlan } from '../../../engines/payment-engine/teacherPlans'

export const PROVIDER_LABELS = {
  lenco: 'Mobile money / card',
  google_play: 'Google Play',
  manual_grant: 'Granted by admin',
  manual_override: 'Confirmed by admin',
}

export const PAYMENT_STATUS_LABELS = {
  pending: 'Pending',
  confirmed: 'Paid',
  successful: 'Paid',
  failed: 'Failed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  expired: 'Expired',
  refunded: 'Refunded',
}

const PAID = new Set(['confirmed', 'successful'])

/**
 * One list from "paid by this account" and "paid for this account" (a parent
 * paying for a learner), newest first, each payment once.
 */
export function paymentRows(byUser = [], forUser = [], uid = '') {
  const seen = new Map()
  for (const p of [...byUser, ...forUser]) {
    if (p?.id && !seen.has(p.id)) seen.set(p.id, p)
  }
  return [...seen.values()]
    .map((p) => {
      const status = String(p.status || 'pending')
      const paidFor = p.beneficiaryUid && p.beneficiaryUid !== p.userId
      return {
        id: p.id,
        at: toMillis(p.confirmedAt) ?? toMillis(p.createdAt),
        plan: p.planName || p.planId || '—',
        amount: Number.isFinite(Number(p.amountZMW)) ? Number(p.amountZMW) : null,
        currency: p.currency || 'ZMW',
        provider: PROVIDER_LABELS[p.provider] || p.provider || '—',
        status,
        statusLabel: PAYMENT_STATUS_LABELS[status] || status,
        paid: PAID.has(status),
        reference: p.paymentReference || '',
        // Who paid, when it was not this account.
        note: paidFor
          ? (p.userId === uid
            ? `For ${p.beneficiaryName || 'another account'}`
            : `Paid by ${p.displayName || p.email || 'a parent or guardian'}`)
          : '',
      }
    })
    .sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity))
}

/** Sum of paid amounts in ZMW (other currencies are left out, not converted). */
export function totalPaidZMW(rows = []) {
  return rows.reduce((sum, r) => (r.paid && r.currency === 'ZMW' && r.amount != null ? sum + r.amount : sum), 0)
}

export function formatKwacha(n) {
  if (n == null) return '—'
  return `K${Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 })}`
}

/** usageMeters period id for a date: yyyymm in UTC, as the server writes it. */
export function usagePeriod(d = new Date()) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * A teacher's usage this month, one row per tool they used or are allowed,
 * from the meter's counters and the live plan's caps.
 *   toolToFeature / featureLabels — useTeacherUsage's maps (same source the
 *   teacher's own meter uses), planLimits — PLAN_LIMITS[plan].
 */
export function usageRows(meterData, planLimits = {}, toolToFeature = {}, featureLabels = {}) {
  const counters = meterData?.counters || {}
  return Object.entries(toolToFeature)
    .map(([tool, feature]) => ({
      tool,
      label: featureLabels[feature] || tool,
      used: Number(counters[tool] || 0),
      cap: Number(planLimits[tool] ?? 0),
    }))
    .filter((r) => r.used > 0 || r.cap > 0)
}

/**
 * The teacher plan for the profile's "Plan" box. That box used to show
 * subscriptionPlan, the learner/payment plan, which is 'free' for every
 * teacher on the free trial — so a trial teacher read "free" beside a usage
 * card headed "Trial plan". This reads the same live teacher plan the server
 * gates studio tools on (resolveTeacherPlan) and says when it ends or ended.
 *
 * @return {{ plan: string, label: string, endsAtMs: number|null, ended: boolean }}
 */
export function teacherPlanSummary(profile, now = new Date()) {
  const live = resolveTeacherPlan(profile, now)
  const stored = normalizeTeacherPlan(profile?.teacherPlan)
  const label = PLAN_LABELS[live] || 'Free'
  if (live === 'trial') {
    return { plan: live, label, endsAtMs: toMillis(profile?.teacherTrialEndsAt), ended: false }
  }
  if (live === 'free' && stored === 'trial') {
    return { plan: live, label: 'Free (trial ended)', endsAtMs: toMillis(profile?.teacherTrialEndsAt), ended: true }
  }
  if (live === 'free' && (stored === 'pro' || stored === 'max')) {
    return { plan: live, label: `Free (${PLAN_LABELS[stored]} ended)`, endsAtMs: toMillis(profile?.teacherPlanExpiresAt), ended: true }
  }
  if (live === 'pro' || live === 'max') {
    return { plan: live, label, endsAtMs: toMillis(profile?.teacherPlanExpiresAt), ended: false }
  }
  return { plan: live, label, endsAtMs: null, ended: false }
}
