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
import { arrivedZMW, keptZMW, refundLabel } from '../../../shared/utils/paymentMoney.js'
import {
  PLAN_LABELS,
  STARTER_KIND,
  STARTER_NAME,
  STARTER_PERIOD,
  isOnStarter,
  livePlanLabel,
  normalizeTeacherPlan,
  resolveTeacherPlan,
} from '../../../engines/payment-engine/teacherPlans'
import { PLANS, hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { resolveSubscriptionStatus } from '../../../engines/payment-engine/subscriptionStatus'
import { isOpenTeacherTool } from '../../../services/entitlements/openTeacherTools'

export const PROVIDER_LABELS = {
  lenco: 'Mobile money / card',
  google_play: 'Google Play',
  manual_grant: 'Granted by admin',
  manual_override: 'Confirmed by admin',
}

/** What an admin gave or recorded by hand. Older records have no `source`. */
const GRANT_LABELS = { admin_grant: 'Free access', paid_outside: 'Paid outside the site' }

function providerLabel(p) {
  return (p.provider === 'manual_grant' && GRANT_LABELS[p.source]) || PROVIDER_LABELS[p.provider] || p.provider || '—'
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
      const amount = p.amountReceivedZMW ?? p.amountZMW
      const paidFor = p.beneficiaryUid && p.beneficiaryUid !== p.userId
      return {
        id: p.id,
        at: toMillis(p.confirmedAt) ?? toMillis(p.createdAt),
        plan: p.planName || p.planId || '—',
        // What really arrived, and what was kept after any refund.
        amount: amount !== null && Number.isFinite(Number(amount)) ? arrivedZMW(p) : null,
        kept: keptZMW(p),
        currency: p.currency || 'ZMW',
        provider: providerLabel(p),
        status,
        statusLabel: refundLabel(p) || PAYMENT_STATUS_LABELS[status] || status,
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

/** Sum of what was paid and kept, in ZMW (other currencies are left out, not converted). */
export function totalPaidZMW(rows = []) {
  return rows.reduce((sum, r) => (r.paid && r.currency === 'ZMW' && r.amount != null ? sum + r.kept : sum), 0)
}

export function formatKwacha(n) {
  if (n == null) return '—'
  return `K${Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 })}`
}

/**
 * usageMeters period id for a date: yyyymm in UTC, as the server writes it. A
 * teacher on the Free starter has one meter of their own that never resets.
 */
export function usagePeriod(d = new Date(), profile = null) {
  if (isOnStarter(profile, d)) return STARTER_PERIOD
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * A teacher's usage this month, one row per tool they used or are allowed,
 * from the meter's counters and the live plan's caps. A studio teachers can no
 * longer open has no allowance to show, so it has a row only where it was used.
 *   toolToFeature / featureLabels — useTeacherUsage's maps (same source the
 *   teacher's own meter uses), planLimits — allowanceFor(profile).limits.
 */
export function usageRows(meterData, planLimits = {}, toolToFeature = {}, featureLabels = {}) {
  const counters = meterData?.counters || {}
  return Object.entries(toolToFeature)
    .map(([tool, feature]) => ({
      tool,
      label: featureLabels[feature] || tool,
      used: Number(counters[tool] || 0),
      cap: isOpenTeacherTool(tool) ? Number(planLimits[tool] ?? 0) : 0,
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
  const label = livePlanLabel(profile, now)
  const starter = profile?.teacherTrialKind === STARTER_KIND
  if (live === 'trial') {
    return { plan: live, label, endsAtMs: toMillis(profile?.teacherTrialEndsAt), ended: false }
  }
  if (live === 'free' && stored === 'trial') {
    return { plan: live, label: starter ? `Free (${STARTER_NAME} ended)` : 'Free (trial ended)', endsAtMs: toMillis(profile?.teacherTrialEndsAt), ended: true }
  }
  if (live === 'free' && (stored === 'pro' || stored === 'max')) {
    return { plan: live, label: `Free (${PLAN_LABELS[stored]} ended)`, endsAtMs: toMillis(profile?.teacherPlanExpiresAt), ended: true }
  }
  if (live === 'pro' || live === 'max') {
    return { plan: live, label, endsAtMs: toMillis(profile?.teacherPlanExpiresAt), ended: false }
  }
  return { plan: live, label, endsAtMs: null, ended: false }
}

/** "26 Jan 2027"; '' when there is no date. */
export function formatDay(value) {
  const ms = toMillis(value)
  return ms == null ? '' : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

const withEnd = (name, end, ended = false) => {
  const day = formatDay(end)
  return day ? `${name}, ${ended ? 'ended' : 'ends'} ${day}` : name
}

/**
 * The plan a person is really on, as one line: "Monthly, ends 26 Jan 2027",
 * "Free (Monthly ended 17 Dec 2026)", "Free trial, ends 26 Dec 2026", "Free".
 * Access is `hasPremiumAccess`, the rule every lock reads; the stored
 * `isPremium` flag stays true after a plan runs out.
 *
 * @return {{ text: string, paid: boolean }} paid = a paid plan is running now
 */
export function planLine(profile) {
  const role = profile?.role
  if (role === 'admin' || role === 'superAdmin') return { text: 'Everything is open for admins', paid: false }
  if (role === 'teacher') {
    const t = teacherPlanSummary(profile)
    if (t.ended) {
      const day = formatDay(t.endsAtMs)
      return { text: day ? t.label.replace(/ ended\)$/, ` ended ${day})`) : t.label, paid: false }
    }
    // On the starter the date is the last day of its downloads.
    if (t.plan === 'trial' && isOnStarter(profile)) {
      const day = formatDay(t.endsAtMs)
      return { text: day ? `${t.label}, all made, downloads until ${day}` : t.label, paid: false }
    }
    return { text: withEnd(t.plan === 'trial' ? 'Free trial' : t.label, t.endsAtMs), paid: t.plan === 'pro' || t.plan === 'max' }
  }
  const sub = resolveSubscriptionStatus(profile, { audience: 'learner' })
  const name = PLANS[profile?.subscriptionPlan]?.name || 'Premium'
  if (hasPremiumAccess(profile)) {
    return sub.isTrial
      ? { text: withEnd('Free trial', sub.expiry), paid: false }
      : { text: withEnd(name, sub.expiry), paid: true }
  }
  if (sub.isExpired) {
    const day = formatDay(sub.expiry)
    return { text: `Free (${name} ended${day ? ` ${day}` : ''})`, paid: false }
  }
  const trialEnd = toMillis(profile?.learnerTrialEndsAt)
  return { text: trialEnd ? `Free (free trial ended ${formatDay(trialEnd)})` : 'Free', paid: false }
}
