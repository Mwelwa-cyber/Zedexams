import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdmin } from '../utils/permissions'
import { msUntilDailyReset } from '../utils/usageReset'
import {
  PLAN_LABELS,
  STARTER_PERIOD,
  allowanceFor,
} from '../engines/payment-engine/teacherPlans'
import { allGiftsLeft } from '../engines/payment-engine/teacherGifts'

// Maps live server tool keys (functions/teacherTools/teacherPlans.js PLAN_LIMITS)
// onto the dashboard-widget feature keys. Each feature row in UsageMeter.jsx
// reads the counter for the tool mapped here, so this MUST use the exact tool
// id each studio increments — e.g. the Assessment Paper Studio writes
// `assessment` for tests and examinations alike (not `quiz`, the retired quiz
// creator). `exam_paper` is the retired separate Exam studio: nothing writes it
// any more, so it has no row in UsageMeter's FEATURES list. Keep the rest 1:1.
export const TOOL_TO_FEATURE = {
  lesson_plan:    'plans',
  worksheet:      'worksheets',
  flashcards:     'flashcards',
  notes:          'notes',
  homework:       'homework',
  rubric:         'rubric',
  scheme_of_work: 'schemes',
  assessment:     'assessments',
  exam_paper:     'exams',
  sba_task:       'sba',
}

// Feature key → human label, shared by the paywall copy in useGenerationGate
// and the UsageMeter banners. Single source of truth: this map used to be
// hand-copied in both files, and a tool missing from TOOL_TO_FEATURE above
// once shipped a studio that paywalled paying teachers (the retired
// full_lesson studio) — keep these two maps together and 1:1.
export const FEATURE_LABELS = {
  plans: 'lesson plans',
  worksheets: 'worksheets',
  flashcards: 'flashcards',
  notes: 'teacher notes',
  homework: 'homework',
  rubric: 'rubrics',
  assessments: 'assessment papers',
  exams: 'exam papers',
  schemes: 'schemes of work',
  sba: 'SBA tasks',
}

// High finite cap stands in for "unlimited" so the meter widget's
// percentage math and "<used> of <cap>" rendering still work. The
// widget renders the max-tier as "<used> used" (no cap shown), so the
// number itself is never visible to the user.
const ADMIN_UNLIMITED_CAP = 99999
const ADMIN_DAILY_CAP = 99999

function yyyymm(d = new Date()) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${y}${m}`
}

// UTC day key — must match functions/teacherTools/usageMeter.js yyyymmdd()
// so the rolling daily counter the server writes resolves to "today" here.
function yyyymmdd(d = new Date()) {
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${yyyymm(d)}${day}`
}

// Server writes daily as {date, count}; a stale date (or a legacy doc with
// no daily field at all) means nothing has been generated today.
function todayCount(meterData) {
  const daily = meterData?.daily
  if (!daily || daily.date !== yyyymmdd()) return 0
  return Number(daily.count || 0)
}

function daysUntilMonthReset(now = new Date()) {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return Math.max(1, Math.ceil((next - now) / (1000 * 60 * 60 * 24)))
}

// The usageMeters doc carries `plan` + `limits`, but those are only a
// snapshot from the teacher's last generation — a mid-month upgrade leaves
// them stale ("Free" with free caps) until the next generate call rewrites
// them. So the plan, label, caps and daily cap are resolved from the LIVE
// profile entitlement (`allowanceFor`, the same rule the server gates on); the
// meter doc is used only for the actual usage counters. This keeps the
// widget consistent with the "Current plan" banner instead of showing Free
// options to someone who already paid for Pro.
function project(meterData, allowance, credits = 0, gifts = {}) {
  const { plan, limits: planLimits, total } = allowance
  const counters = meterData?.counters || {}

  const used = {}
  const caps = {}
  for (const [tool, feature] of Object.entries(TOOL_TO_FEATURE)) {
    used[feature] = Number(counters[tool] || 0)
    caps[feature] = Number(planLimits[tool] ?? 0)
  }

  return {
    plan,
    planLabel: plan === 'trial' && !total ? 'Trial' : PLAN_LABELS[plan] || 'Free',
    used,
    caps,
    // Purchased pay-per-generation top-ups (users/{uid}.generationCredits).
    // Each covers one extra generation on any tool once a cap is hit.
    credits: Math.max(0, Number(credits || 0)),
    // Gifted papers left, by feature ({schemes: 3}). Each covers one more of its
    // own kind once a cap is hit, before a credit is used.
    gifts,
    // null = this plan has no daily cap (the Free starter).
    daily: allowance.daily,
    today: todayCount(meterData),
    // The Free starter is counted once: its papers never come back, so nothing
    // may say when they do.
    total,
    resetDays: total ? null : daysUntilMonthReset(),
  }
}

// Super admins bypass the usage meter entirely: every tool is unlocked,
// no limits, no "Free" chip, no Upgrade CTA. The meter doc may still
// exist (so admins can see what they've actually generated), but we
// substitute admin-tier caps so the widget never paints "X of Y" or the
// locked "Not on Free — unlock" rows.
function projectAdmin(meterData) {
  const counters = meterData?.counters || {}
  const used = {}
  const caps = {}
  for (const [tool, feature] of Object.entries(TOOL_TO_FEATURE)) {
    used[feature] = Number(counters[tool] || 0)
    caps[feature] = ADMIN_UNLIMITED_CAP
  }
  return {
    plan: 'max',
    planLabel: 'Admin',
    used,
    caps,
    credits: 0,
    gifts: {},
    daily: ADMIN_DAILY_CAP,
    today: todayCount(meterData),
    resetDays: daysUntilMonthReset(),
  }
}

export function useTeacherUsage(uid) {
  const { userProfile } = useAuth()
  const isAdmin = isSuperAdmin(userProfile)
  // The LIVE allowance. Its key changes when the plan does, or when the teacher
  // moves between the starter's own meter and the monthly one.
  const allowance = allowanceFor(userProfile)
  const allowanceKey = `${allowance.plan}:${allowance.starter}:${allowance.daily}:${allowance.limits.lesson_plan}`
  const allowanceRef = useRef(allowance)
  allowanceRef.current = allowance
  // Live top-up balance from the profile (AuthContext subscribes to the user
  // doc), so a credit bought from the paywall unblocks the next generate
  // without a reload.
  const credits = Math.max(0, Number(userProfile?.generationCredits || 0))
  // The same for gifted papers. A string, so the effect below runs again only
  // when one is given or used.
  const giftsKey = JSON.stringify(Object.fromEntries(
    allGiftsLeft(userProfile).map(({ tool, count }) => [TOOL_TO_FEATURE[tool], count])))
  const [state, setState] = useState({ loading: true, data: null, error: null })
  // Latest raw meter snapshot, kept so the projection can be recomputed
  // WITHOUT a new Firestore read when the UTC day rolls over or the app
  // resumes from the background — todayCount() compares against the current
  // day key, so a stale "today" self-corrects on re-projection.
  const rawRef = useRef(null)
  const hasSnapshotRef = useRef(false)
  // The month being counted. Each month has its own meter doc, so a screen left
  // open past midnight on the last day has to move to the next one.
  const [month, setMonth] = useState(() => yyyymm())
  // An admin counts by the month whatever their profile says.
  const period = allowance.starter && !isAdmin ? STARTER_PERIOD : month
  const periodRef = useRef(period)

  useEffect(() => {
    if (!uid) {
      setState({ loading: false, data: null, error: null })
      return
    }
    const projectNow = () =>
      isAdmin ? projectAdmin(rawRef.current) : project(rawRef.current, allowanceRef.current, credits, JSON.parse(giftsKey))
    if (periodRef.current !== period) {
      // Another meter. A new month starts at nothing made; the starter's own
      // counts are not known until they are read, so it shows none.
      const starterMeter = [periodRef.current, period].includes(STARTER_PERIOD)
      periodRef.current = period
      rawRef.current = null
      hasSnapshotRef.current = false
      setState({ loading: starterMeter, data: starterMeter ? null : projectNow(), error: null })
    }

    const ref = doc(db, `usageMeters/${uid}/periods/${period}`)
    const unsub = onSnapshot(
      ref,
      (snap) => {
        rawRef.current = snap.exists() ? snap.data() : null
        hasSnapshotRef.current = true
        setState({ loading: false, data: projectNow(), error: null })
      },
      (error) => setState({ loading: false, data: null, error })
    )

    // Re-project just after the daily reset boundary so "today" flips back
    // to 0 without waiting for the next write, re-arming for each new day.
    const refresh = () => {
      if (yyyymm() !== month) {
        // The effect runs again and drops last month's counts.
        setMonth(yyyymm())
      }
      if (hasSnapshotRef.current) setState({ loading: false, data: projectNow(), error: null })
    }
    let boundaryTimer
    const armBoundary = () => {
      boundaryTimer = setTimeout(() => {
        refresh()
        armBoundary()
      }, msUntilDailyReset() + 1000)
    }
    armBoundary()

    // App resume (tab refocus / Capacitor foreground): the clock may have
    // crossed the boundary while backgrounded — re-project from the cache.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      unsub()
      clearTimeout(boundaryTimer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid, isAdmin, allowanceKey, credits, giftsKey, period, month])

  return state
}
