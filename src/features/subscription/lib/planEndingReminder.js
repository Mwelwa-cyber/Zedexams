/**
 * planEndingReminder — the pure decision behind the "your plan is ending"
 * pop-up (PlanEndingPopup).
 *
 * The owner asked (2026-12-14) for learners and teachers to be reminded in the
 * app, and by email, 3 days before, 1 day before and on the day a paid plan
 * ends — once per step, never on every visit. The email side is decided by
 * functions/notifications/planEndingReminderCore.js on Zambia's calendar; this
 * decides the same steps on the device's own calendar (for our users the two
 * are the same day).
 *
 * Steps, by calendar days left:
 *   3 or 2 → 'd3'   (someone who first opens the app on day 2 still sees it)
 *   1      → 'd1'
 *   0      → 'd0'   (the day it ends, before or after the hour)
 *
 * Nobody is shown it whose plan is set to stop (`cancelAtPeriodEnd`), whose
 * Google Play subscription renews by itself, whose learner plan is a Day pass,
 * or whose plan a guardian pays for (the guardian is emailed instead — the
 * child has no way to pay).
 *
 * After the end (2026-12), a LEARNER whose plan has ended gets one more
 * step, 'ended': "Your subscription has expired", once a day on this device
 * until they renew. The owner chose a pop-up for this (2026-12-21) in place
 * of the two strips at the top of the screen ("Expired Subscription" and a
 * "3 days of access left" ribbon that contradicted it). A Day pass gets it
 * too; a plan a guardian pays for does not (the child has no way to pay).
 *
 * A TEACHER gets the 'ended' step too (2026-12-23, owner): once a day after a
 * Pro or Max plan ends until they renew, and once a day for the first
 * TRIAL_ENDED_DAYS days after a free trial ends, then no more. It opens on the
 * teacher home page only (opensOn), never over a document being written.
 *
 * Before its end, a teacher's free trial (3 days) gets only the last two
 * steps, "ends tomorrow" and "ends today", worded as a trial with Teacher Pro
 * and its price to move on to. The owner asked for this day-before pop-up on
 * 2026-12-14; it goes with the second trial email in
 * functions/teacherTrial/expiryReminder.js.
 *
 * The Free starter (2026-12-27) counts papers, not days, so it has no end and
 * no reminder while papers are left. When the last is made the server writes
 * the day its downloads close; the same steps then say that, in those words.
 */
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { STARTER_KIND, STARTER_NAME, normalizeTeacherPlan } from '../../../engines/payment-engine/teacherPlans'

export const STEP = Object.freeze({ D3: 'd3', D1: 'd1', D0: 'd0', ENDED: 'ended' })
export const SHOWN_KEY = 'zedexams.planEndingPopup.shown'

/** Days after a teacher's free trial ends in which the pop-up says so. */
export const TRIAL_ENDED_DAYS = 7
export const TEACHER_HOME = '/teacher'

const MS_PER_DAY = 24 * 60 * 60 * 1000

function toDate(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') return value.toDate()
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Whole local calendar days from `now` to `then` (negative if past). */
export function calendarDaysBetween(now, then) {
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const b = Date.UTC(then.getFullYear(), then.getMonth(), then.getDate())
  return Math.round((b - a) / MS_PER_DAY)
}

/** Local calendar day, YYYY-MM-DD: the 'ended' pop-up is once a day. */
export function localDayKey(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function stepFor(daysLeft) {
  if (daysLeft === 3 || daysLeft === 2) return STEP.D3
  if (daysLeft === 1) return STEP.D1
  if (daysLeft === 0) return STEP.D0
  return null
}

function hasActiveLearnerFlag(p) {
  return p.premium === true || p.isPremium === true ||
    p.paymentStatus === 'active' || p.subscriptionStatus === 'active'
}

function teacherPlanId(profile, tier) {
  const id = profile?.subscriptionPlan
  if (typeof id === 'string' && PLANS[id]?.tier === tier) return id
  return tier === 'max' ? 'max_monthly' : 'pro_monthly'
}

/**
 * @param {object|null} profile  userProfile
 * @param {{now?: Date}} [opts]
 * @returns {null | {
 *   audience: 'learner'|'teacher', step: string, daysLeft: number, ended: boolean,
 *   expiry: Date, planWord: string, planId: string|null, planName: string|null,
 *   priceZMW: number|null, key: string,
 * }}
 */
export function resolvePlanEnding(profile, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date()
  if (!profile || typeof profile !== 'object') return null
  if (profile.role === 'admin' || profile.role === 'superAdmin') return null
  if (profile.cancelAtPeriodEnd === true) return null
  // The flag outlives a move from Google Play to another way of paying, and
  // that plan does not renew by itself. Same rule as renewalReminderUnwanted in
  // functions/notifications/subscriptionExpiryReminderCore.js.
  if (profile.googlePlayAutoRenewing === true &&
    (!profile.subscriptionProvider || profile.subscriptionProvider === 'google_play')) return null

  let audience = null
  let expiry = null
  let planWord = 'Pro'
  let planId = null

  let trial = false
  let starter = false
  if (profile.role === 'teacher' && normalizeTeacherPlan(profile.teacherPlan) === 'trial') {
    expiry = toDate(profile.teacherTrialEndsAt)
    if (!expiry) return null
    audience = 'teacher'
    planWord = 'trial'
    planId = 'pro_monthly'
    trial = true
    starter = profile.teacherTrialKind === STARTER_KIND
  } else if (profile.role === 'teacher') {
    const tier = normalizeTeacherPlan(profile.teacherPlan)
    if (tier !== 'pro' && tier !== 'max') return null
    expiry = toDate(profile.teacherPlanExpiresAt)
    audience = 'teacher'
    planWord = tier === 'max' ? 'Max' : 'Pro'
    planId = teacherPlanId(profile, tier)
  } else {
    if (!hasActiveLearnerFlag(profile)) return null
    if (typeof profile.subscriptionGrantedByGuardian === 'string' &&
      profile.subscriptionGrantedByGuardian.trim()) return null
    expiry = toDate(profile.subscriptionExpiry)
    audience = 'learner'
    planWord = 'Premium'
    planId = typeof profile.subscriptionPlan === 'string' && PLANS[profile.subscriptionPlan]
      ? profile.subscriptionPlan
      : null
  }
  if (!expiry) return null

  const daysLeft = calendarDaysBetween(now, expiry)
  // Ended a day or more ago: the 'ended' step, once a day. A free trial cost
  // nothing, so its teacher hears it for a week and is then left alone.
  if (trial && daysLeft < -TRIAL_ENDED_DAYS) return null
  const step = daysLeft < 0 ? STEP.ENDED : stepFor(daysLeft)
  if (!step) return null
  // A Day pass is too short to warn about ahead; it is reminded once over.
  if (audience === 'learner' && profile.subscriptionPlan === 'day_pass' && step !== STEP.ENDED) return null
  // A three-day trial would otherwise be told "ends in 3 days" the day it
  // starts; it hears only "tomorrow" and "today".
  if (trial && step === STEP.D3) return null

  const plan = planId ? PLANS[planId] : null
  return {
    audience,
    trial,
    starter,
    step,
    daysLeft,
    ended: expiry.getTime() <= now.getTime(),
    expiry,
    planWord,
    planId,
    planName: plan?.name || null,
    priceZMW: Number.isFinite(plan?.priceZMW) ? plan.priceZMW : null,
    // One pop-up per step per plan end: a renewal moves the end, which makes
    // a new key, so the next period is reminded afresh.
    // 'ended' adds the day, so it comes back once a day until a renewal.
    key: `${trial ? 'trial' : audience}:${expiry.toISOString()}:${step}` +
      (step === STEP.ENDED ? `:${localDayKey(now)}` : ''),
  }
}

/**
 * May this reminder open on this page? Only the teacher's daily 'ended' step is
 * choosy: it waits for the teacher home page, so it never lands on a lesson
 * plan or a register being filled in.
 */
export function opensOn(reminder, pathname) {
  if (!reminder) return false
  if (reminder.audience !== 'teacher' || reminder.step !== STEP.ENDED) return true
  return String(pathname || '').replace(/\/+$/, '') === TEACHER_HOME
}

/**
 * The words on the card, from the mock-up the owner approved. No `secondary`
 * means there is nothing to buy yet: the main button only closes it.
 */
export function planEndingCopy(reminder, { native = false } = {}) {
  if (!reminder) return null
  const { step, daysLeft, ended, expiry, planWord, audience, planName, priceZMW, trial, starter } = reminder
  const day = expiry.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const time = expiry.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (starter) {
    // Its papers are all made; the date is the last day of their downloads.
    return {
      heading: step === STEP.D1
        ? 'Your free downloads close tomorrow'
        : ended ? `Your ${STARTER_NAME} is finished` : 'Your free downloads close today',
      dateLine: ended ? `Downloads closed on ${day}` : `They close ${day} at ${time}`,
      body: ended
        ? 'Upgrade to Teacher Pro to make more lesson plans, schemes of work and tests every month, and to download them. Your saved work is safe.'
        : 'Download your free papers before then. Teacher Pro lets you make more every month and download them any time. Your saved work stays either way.',
      planName: 'Teacher Pro',
      price: !native && priceZMW != null ? `K${priceZMW} a month` : null,
      primary: 'Upgrade to Pro',
      secondary: step === STEP.ENDED ? 'Not now' : 'Remind me later',
    }
  }
  if (trial && step === STEP.ENDED) {
    return {
      heading: 'Your free trial has ended',
      dateLine: `It ended on ${day}`,
      body: 'Upgrade to Teacher Pro to keep making schemes of work, lesson plans and tests every month. Your saved work is safe.',
      planName: 'Teacher Pro',
      price: !native && priceZMW != null ? `K${priceZMW} a month` : null,
      primary: 'Upgrade to Pro',
      secondary: 'Not now',
    }
  }
  if (trial) {
    return {
      heading: step === STEP.D0
        ? (ended ? 'Your free trial ended today' : 'Your free trial ends today')
        : 'Your free trial ends tomorrow',
      dateLine: ended ? `Ended ${day} at ${time}` : `Ends ${day} at ${time}`,
      body: 'Upgrade to Teacher Pro to keep making schemes of work, lesson plans and tests every month. Your saved work stays either way.',
      planName: 'Teacher Pro',
      price: !native && priceZMW != null ? `K${priceZMW} a month` : null,
      primary: 'Upgrade to Pro',
      secondary: 'Remind me later',
    }
  }
  if (step === STEP.ENDED) {
    return {
      heading: audience === 'teacher' ? `Your ${planWord} plan has ended` : 'Your subscription has expired',
      dateLine: `It ended on ${day}`,
      body: audience === 'teacher'
        ? 'Renew to keep making schemes of work, lesson plans and tests, and to download them. Your saved work is safe.'
        : 'Renew to get whole notes, every past paper question, exam mode and Listen back. What you have done so far is kept.',
      planName: planName || `ZedExams ${planWord}`,
      price: !native && priceZMW != null ? `K${priceZMW}` : null,
      primary: 'Renew now',
      secondary: 'Not now',
    }
  }
  const heading = step === STEP.D0
    ? (ended ? `Your ${planWord} plan ended today` : `Your ${planWord} plan ends today`)
    : step === STEP.D1
      ? `Your ${planWord} plan ends tomorrow`
      : `Your ${planWord} plan ends in ${daysLeft} days`

  const dateLine = ended ? `Ended ${day} at ${time}` : `Ends ${day} at ${time}`

  // Google Play cannot add days to a running plan: a second one is charged on
  // top. So the app only says when it ends, and sells the next one after that.
  if (native && !ended) {
    return {
      heading,
      dateLine,
      body: `You can get a new plan here after that. ${audience === 'teacher' ? 'Your saved work is' : 'Your results are'} safe.`,
      planName: null,
      price: null,
      primary: 'OK',
      secondary: null,
    }
  }

  const body = audience === 'teacher'
    ? 'Renew now to keep making schemes of work, lesson plans and tests.'
    : 'Renew now to keep whole notes, every past paper question and exam mode. Your results stay either way.'

  return {
    heading,
    dateLine,
    body,
    planName: planName || `ZedExams ${planWord}`,
    // Google Play's sheet owns the price on Android, so the app prints none.
    price: !native && priceZMW != null ? `K${priceZMW}` : null,
    primary: 'Renew now',
    secondary: 'Remind me later',
  }
}

// ── "already shown" record (this device) ─────────────────────────────────

export function readShown(storageKey = SHOWN_KEY) {
  try {
    const raw = localStorage.getItem(storageKey)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function markShown(key, storageKey = SHOWN_KEY) {
  try {
    const list = readShown(storageKey).filter((k) => k !== key)
    list.push(key)
    localStorage.setItem(storageKey, JSON.stringify(list.slice(-12)))
  } catch { /* private mode — it may show again next visit, never twice now */ }
}

export function wasShown(key, storageKey = SHOWN_KEY) {
  return readShown(storageKey).includes(key)
}
