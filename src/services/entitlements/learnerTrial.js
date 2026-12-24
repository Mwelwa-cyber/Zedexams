/**
 * The opt-in learner free trial, client side — what the trial card and the
 * unlock sheet need to decide what to SHOW. Nothing here grants anything:
 * activateLearnerTrial (functions/learnerTrial/) re-checks eligibility and
 * writes learnerTrialStartedAt / learnerTrialEndsAt itself.
 *
 * Mirrors functions/learnerTrial/learnerTrialCore.js; keep the two in step.
 * Lives in services/ (not the subscription feature) because the learner
 * shell, PlanReminder and the unlock sheet all read it.
 */

import { isPendingLearnerGrade } from '../../config/curriculum.js'

// Operator decision, 2026-12-20: learners get one day.
export const LEARNER_TRIAL_DAYS = 1

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
// How long after it ends the "trial ended" card is shown on Home.
export const ENDED_CARD_DAYS = 7

const LEARNER_ROLES = new Set(['learner', 'student'])

function toMs(value) {
  if (!value) return null
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value?.toDate === 'function') return value.toDate().getTime()
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? null : t
}

function everPaid(p) {
  return !!p.subscriptionPaymentId ||
    !!toMs(p.subscriptionExpiry) ||
    !!p.premiumActivatedAt ||
    p.subscriptionLifetime === true ||
    (!!p.subscriptionPlan && p.subscriptionPlan !== 'free')
}

/**
 * Which trial state, if any, this learner is in.
 * @returns {null | {state: 'offer'} | {state: 'active', endsAtMs: number}
 *   | {state: 'ended', endsAtMs: number}}
 */
export function learnerTrialState(profile, now = Date.now()) {
  if (!profile || !LEARNER_ROLES.has(profile.role)) return null
  const endsAtMs = toMs(profile.learnerTrialEndsAt)
  if (profile.learnerTrialStartedAt || endsAtMs) {
    if (endsAtMs && endsAtMs > now) return { state: 'active', endsAtMs }
    if (endsAtMs && now - endsAtMs < ENDED_CARD_DAYS * DAY_MS && !everPaid(profile)) {
      return { state: 'ended', endsAtMs }
    }
    return null
  }
  if (everPaid(profile)) return null
  // One trial per account: a learner whose grade has not opened yet would spend
  // it on a waitlist screen. No grade yet is not a closed grade.
  if (isPendingLearnerGrade(profile.grade)) return null
  return { state: 'offer' }
}

// "Not now" once hides the offer for the rest of the day; a second time, for a
// week. Kept on the device as {count, untilMs}.
export const OFFER_LONG_HIDE_DAYS = 7

export function nextOfferHide(previous, now = Date.now()) {
  const count = (Number.isInteger(previous?.count) ? previous.count : 0) + 1
  if (count >= 2) return { count, untilMs: now + OFFER_LONG_HIDE_DAYS * DAY_MS }
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  return { count, untilMs: midnight.getTime() }
}

export function isOfferHidden(stored, now = Date.now()) {
  return Number.isFinite(stored?.untilMs) && stored.untilMs > now
}

export function isLearnerTrialOffered(profile, now = Date.now()) {
  return learnerTrialState(profile, now)?.state === 'offer'
}

/** "23 hours left" / "1 hour left" / "2 days left". */
export function trialTimeLeftLabel(endsAtMs, now = Date.now()) {
  const left = endsAtMs - now
  if (!(left > 0)) return 'Trial ended'
  if (left < DAY_MS) {
    const h = Math.max(1, Math.ceil(left / HOUR_MS))
    return `${h} ${h === 1 ? 'hour' : 'hours'} left`
  }
  const d = Math.ceil(left / DAY_MS)
  return `${d} ${d === 1 ? 'day' : 'days'} left`
}

/** "Mon 21 Dec at 09:15" — 24-hour, the learner's own clock. */
export function formatTrialTime(ms) {
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${day} at ${time}`
}

/** When a trial started now would end. */
export function trialEndIfStartedNow(days, now = Date.now()) {
  return now + days * DAY_MS
}
