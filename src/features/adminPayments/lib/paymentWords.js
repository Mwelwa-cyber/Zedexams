/**
 * The words, filters and sales file of /admin/payments. Pure: no Firebase and
 * no React, so every rule here is tested on its own (paymentWords.spec.js).
 */
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig.js'
import { availablePlans } from '../../../config/plans.js'
import { csvCell } from '../../../utils/csvCell.js'
import { LUSAKA_UTC_OFFSET_MS, lusakaDayString, lusakaParts } from '../../../shared/utils/lusakaWeek.js'
import { arrivedZMW, isFreeGrant, isRefunded, keptZMW, refundLabel, refundedZMW } from '../../../shared/utils/paymentMoney.js'
import { customerWhatsAppUrl } from './whatsappLink.js'

// Only these open the teacher studios. A learner plan on a teacher account sets
// the premium flags but no teacherPlan, so the teacher would stay on Free.
export const TEACHER_PLAN_IDS = ['pro_monthly', 'pro_yearly', 'max_monthly', 'max_yearly']

/** The learner plans on sale today, plus the full-term plan (owner's choice). */
export function learnerPlanIds(now = new Date()) {
  const onSale = availablePlans(now).map((rung) => rung.checkoutPlanId)
  return onSale.includes('term_pass') ? onSale : [...onSale, 'term_pass']
}

/** Which plans can be given to this person. No person yet: every plan, in groups. */
export function planGroupsFor(user, now = new Date()) {
  const learner = { label: 'Learner plans', ids: learnerPlanIds(now) }
  const teacher = { label: 'Teacher plans', ids: TEACHER_PLAN_IDS }
  if (!user) return [learner, teacher]
  return user.role === 'teacher' ? [teacher] : [learner]
}

export function planName(payment) {
  const id = payment?.planId ?? payment?.plan
  return payment?.planName || PLANS[id]?.name || 'Plan not recorded'
}

export const kwacha = (amount) => `K${(Number(amount) || 0).toLocaleString('en-GB')}`

/** "24 Dec", with the year when it is not this one, in Zambia. */
function shortDay(value, now = new Date()) {
  const d = value?.toDate?.() ?? (value ? new Date(value) : null)
  if (!d || Number.isNaN(d.getTime())) return ''
  const sameYear = lusakaParts(d).year === lusakaParts(now).year
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'Africa/Lusaka' })
}

/** "Refunded K15 on 24 Dec", or null for a payment that was not refunded. */
export function refundLine(p, now) {
  if (!isRefunded(p)) return null
  const on = shortDay(p.refund?.at ?? p.refundedAt, now)
  const what = p.refund ? `Refunded ${kwacha(refundedZMW(p))}` : 'Refunded in Google Play'
  return on ? `${what} on ${on}` : what
}

const PAID = 'bg-green-100 text-green-800'
const FAILED = 'bg-red-100 text-red-800'
const WAITING = 'bg-yellow-100 text-yellow-800'

/** { label, tone, group } — group is what the chips above the list filter by. */
export function paymentStatus(p) {
  if (isRefunded(p)) return { label: refundLabel(p), tone: 'bg-orange-100 text-orange-800', group: 'refunded' }
  switch (p?.status) {
    case 'successful': return { label: 'Paid', tone: PAID, group: 'paid' }
    case 'confirmed':
      if (isFreeGrant(p)) return { label: 'Free access', tone: 'bg-blue-100 text-blue-800', group: 'paid' }
      if (p.provider === 'manual_grant') return { label: 'Given by an admin', tone: PAID, group: 'paid' }
      return { label: 'Paid, confirmed by an admin', tone: PAID, group: 'paid' }
    case 'amount_mismatch': return { label: 'Wrong amount', tone: FAILED, group: 'mismatch' }
    case 'rejected': return { label: 'Rejected', tone: FAILED, group: 'failed' }
    case 'timeout': return { label: 'Not approved in time', tone: FAILED, group: 'failed' }
    case 'failed':
    case 'error': return { label: 'Failed', tone: FAILED, group: 'failed' }
    default: return { label: 'Waiting', tone: WAITING, group: 'waiting' }
  }
}

export const STATUS_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'failed', label: 'Failed' },
  { id: 'mismatch', label: 'Wrong amount' },
  { id: 'refunded', label: 'Refunded' },
]

// The payment company's own words, in words the owner can act on. Tried in
// order; anything not recognised is shown as it came.
const REASONS = [
  [/not enabled|not activated/, 'The payment company has not turned payments on for ZedExams'],
  [/gateway|unavailable|server error|\b50\d\b|network error|connection/, 'The payment company was not working'],
  [/insufficient|not enough (money|funds|balance)|low balance/, 'Not enough money in their account'],
  [/\bpin\b/, 'Wrong PIN'],
  [/\botp\b|wrong code|invalid code/, 'Wrong or missing code'],
  [/cancel|(declined|rejected) by (the )?(user|customer|payer|subscriber)|(user|customer|payer|subscriber) declined/, 'They cancelled it'],
  [/expired|timed? ?out|no response|did not (approve|respond|confirm)|not approved/, 'They did not approve it in time'],
  [/limit/, 'Over their mobile money limit'],
  [/wallet (is )?(locked|suspended|blocked|inactive)/, 'Their mobile money account is blocked'],
  [/invalid (phone|mobile|msisdn|wallet)/, 'Wrong phone number'],
  [/unauthori[sz]ed|forbidden|api key|\b40[13]\b/, 'The payment company refused our account'],
]
export function plainReason(reason) {
  const raw = String(reason || '').trim()
  if (!raw || raw === '(no reason given)') return 'No reason given'
  const hit = REASONS.find(([re]) => re.test(raw.toLowerCase()))
  return hit ? hit[1] : raw
}

/** The last nine digits, so 0977…, 977… and +260977… are one number. */
const phoneKey = (value) => String(value || '').replace(/\D/g, '').slice(-9)

/** Rows matching what was typed (name, email, phone or reference) and the chip. */
export function filterPayments(rows, { q = '', status = 'all' } = {}) {
  const words = String(q).trim().toLowerCase().split(/\s+/).filter(Boolean)
  // A typed phone number only: "50" or a reference must not match by digits.
  const digits = /^[\d+\s()-]{7,}$/.test(String(q).trim()) ? phoneKey(q) : ''
  return (rows || []).filter((p) => {
    if (status !== 'all' && paymentStatus(p).group !== status) return false
    if (!words.length) return true
    if (digits && phoneKey(p.phoneNumber).includes(digits)) return true
    const hay = [p.displayName, p.email, p.phoneNumber, p.paymentReference, p.transactionRef, p.id, planName(p)]
      .filter(Boolean).join(' ').toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

/** Can the payment company be asked about it? Only its own payments. */
export const canCheck = (p) => (p?.provider || 'lenco') === 'lenco'

/**
 * What the check answered, in words. `patch` is what changed on the payment,
 * or null when nothing did. The server only LOOKS: it never charges.
 */
export function checkAnswer(result, name) {
  const who = name || 'They'
  if (result?.status === 'successful') {
    return { ok: true, text: `Paid. ${who === 'They' ? 'Their' : `${who}'s`} plan is on.`, patch: { status: 'successful' } }
  }
  if (result?.needsSupport) {
    return { ok: false, text: 'The money arrived, but it is not the right amount. Look at the amount, then press Confirm.', patch: null }
  }
  if (result?.status === 'failed') return { ok: false, text: 'Not paid. No money was taken.', patch: { status: 'failed' } }
  if (/we received your payment/i.test(result?.message || '')) {
    return { ok: false, text: 'The money arrived, but the plan is not on yet. Wait two minutes and check again, or press Confirm.', patch: null }
  }
  return { ok: false, text: 'Still waiting. The payment company has not said it is paid.', patch: null }
}

const REMINDER_REASONS = {
  'out-of-window': 'The plan ended too long ago',
  'no-renewal-needed': 'The plan renews by itself, or they chose to stop',
  cooldown: 'They already got this message in the last 20 hours',
  'guardian-no-phone': 'Their parent has no phone number here',
  'no-phone': 'No phone number we can use',
}
/** The people a reminder run did not reach, and why. */
export function notMessaged(results) {
  return (results || []).filter((r) => r.status !== 'sent').map((r) => ({
    uid: r.uid,
    name: r.name || 'This person',
    why: r.status === 'failed' ? 'WhatsApp did not take the message' : REMINDER_REASONS[r.reason] || 'Not sent',
  }))
}

/** "28 January 2027", in Zambia. */
export function dayWords(value) {
  const d = value?.toDate?.() ?? (value ? new Date(value) : null)
  if (!d || Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lusaka' })
}

/** The WhatsApp message after a grant. A gift never mentions a price. */
export function grantMessage({ name, planLabel, email, untilWords, free, amountZMW }) {
  const first = String(name || '').trim().split(' ')[0] || 'there'
  const start = free
    ? `Hi ${first}! You now have the ${planLabel} plan on ZedExams, free of charge.`
    : `Hi ${first}! Thank you for your payment of ${kwacha(amountZMW)}. Your ${planLabel} plan on ZedExams is on.`
  const until = untilWords ? ` It runs until ${untilWords}.` : ''
  return `${start}${until} Sign in at zedexams.com${email ? ` with ${email}` : ''}.`
}

export { customerWhatsAppUrl }

// ── The sales file ──────────────────────────────────────────────────────────

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** This month and the eleven before it, newest first, on the Zambian calendar. */
export function monthChoices(now = new Date(), count = 12) {
  const { year, month } = lusakaParts(now)
  return Array.from({ length: count }, (_, i) => {
    const m = new Date(Date.UTC(year, month - 1 - i, 1))
    const id = `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, '0')}`
    return { id, label: `${MONTHS[m.getUTCMonth()]} ${m.getUTCFullYear()}` }
  })
}

/** Midnight in Zambia at the start of the month, and of the next one. */
export function monthRange(id) {
  const [year, month] = id.split('-').map(Number)
  const at = (m) => new Date(Date.UTC(year, m, 1) - LUSAKA_UTC_OFFSET_MS)
  return { from: at(month - 1), to: at(month) }
}

function lusakaStamp(value) {
  const d = value?.toDate?.() ?? new Date(value)
  const { hour, minute } = lusakaParts(d)
  return `${lusakaDayString(d)} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function howPaid(p) {
  if (isFreeGrant(p)) return 'Free access'
  if (p.provider === 'manual_grant') return 'Given by an admin'
  if (p.provider === 'google_play') return 'Google Play'
  return 'Mobile money'
}

/** One line per sale: what arrived, what was given back, and what was kept. */
export function salesCsv(rows) {
  return [
    ['Date (Zambia)', 'Name', 'Email', 'Plan', 'Amount (K)', 'Refunded (K)', 'Kept (K)', 'How', 'Reference', 'Payment number'],
    ...(rows || []).map((p) => [
      lusakaStamp(p.confirmedAt), p.displayName || '', p.email || '', planName(p),
      arrivedZMW(p), refundedZMW(p), keptZMW(p), howPaid(p),
      p.paymentReference || p.transactionRef || '', p.id,
    ]),
  ].map((line) => line.map(csvCell).join(',')).join('\n')
}
