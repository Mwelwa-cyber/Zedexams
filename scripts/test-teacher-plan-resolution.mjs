// Regression tests for the teacher-plan resolution that drives the dashboard
// "Current plan" stat and the UsageMeter widget.
//
// The bug this guards against: the dashboard banner read the learner-style
// isPremium flag while the usage meter read the stale usageMeters snapshot, so
// a teacher who paid for Pro could see "Pro" in the banner but free-tier caps,
// locked Pro tools and a "Free" chip in the meter. Both surfaces now resolve
// the LIVE teacher plan from the profile via src/engines/payment-engine/teacherPlans.js, using
// the same logic + limits the server gates on.
//
// Run: node scripts/test-teacher-plan-resolution.mjs

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const {
  resolveTeacherPlan,
  normalizeTeacherPlan,
  PLAN_LIMITS,
  PLAN_LABELS,
  DAILY_LIMITS,
  FREE_PREVIEW_LIMITS,
  PLAN_CATALOG_VERSION,
  DATED_TRIAL_LIMITS,
  FREE_MONTH_CLOSED_FOR,
  FREE_MONTH_CLOSED_FROM_MS,
  OLD_FREE_DAILY_LIMIT,
  OLD_FREE_LIMITS,
  STARTER_DOWNLOAD_DAYS,
  STARTER_FOR_PAST_TRIALS,
  STARTER_KIND,
  STARTER_NAME,
  STARTER_ONE_PER_SCHOOL,
  STARTER_PAPERS,
  STARTER_PERIOD,
  allowanceFor,
  isOnStarter,
  isStarterOffered,
  keepsOldFreeMonth,
  opensStudio,
  starterAllUsed,
  starterPapersText,
  upgradeTargetFor,
} = await import('../src/engines/payment-engine/teacherPlans.js')

// Server-side catalogue the client mirror must stay in sync with.
const server = require('../functions/teacherTools/teacherPlans.js')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

// ── resolveTeacherPlan ────────────────────────────────────────────────────
test('no profile resolves to free', () => {
  assert.equal(resolveTeacherPlan(null), 'free')
  assert.equal(resolveTeacherPlan(undefined), 'free')
  assert.equal(resolveTeacherPlan({}), 'free')
})

test('canonical pro / max resolve as-is', () => {
  assert.equal(resolveTeacherPlan({ teacherPlan: 'pro' }), 'pro')
  assert.equal(resolveTeacherPlan({ teacherPlan: 'max' }), 'max')
})

test('legacy individual / school ids still map to pro / max', () => {
  assert.equal(resolveTeacherPlan({ teacherPlan: 'individual' }), 'pro')
  assert.equal(resolveTeacherPlan({ teacherPlan: 'school' }), 'max')
})

test('unknown teacherPlan value falls back to free', () => {
  assert.equal(resolveTeacherPlan({ teacherPlan: 'platinum' }), 'free')
  assert.equal(resolveTeacherPlan({ teacherPlan: 42 }), 'free')
})

test('a premium learner with no teacher plan is NOT Pro (the reported bug)', () => {
  // This is exactly the screenshot: premium flags set, but teacherPlan unset.
  // The banner used to read isPremium and falsely showed "Pro".
  const premiumLearner = {
    premium: true,
    isPremium: true,
    paymentStatus: 'active',
    subscriptionStatus: 'active',
    subscriptionPlan: 'monthly',
  }
  assert.equal(resolveTeacherPlan(premiumLearner), 'free')
})

test('expired teacherPlanExpiresAt downgrades to free', () => {
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000)
  assert.equal(resolveTeacherPlan({ teacherPlan: 'pro', teacherPlanExpiresAt: past }), 'free')
  // Firestore Timestamp-like shape (has toDate()).
  assert.equal(
    resolveTeacherPlan({ teacherPlan: 'pro', teacherPlanExpiresAt: { toDate: () => past } }),
    'free',
  )
})

test('future teacherPlanExpiresAt keeps the plan active', () => {
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000)
  assert.equal(resolveTeacherPlan({ teacherPlan: 'pro', teacherPlanExpiresAt: future }), 'pro')
})

test('super admins resolve to max regardless of teacherPlan / expiry', () => {
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000)
  assert.equal(resolveTeacherPlan({ role: 'admin' }), 'max')
  assert.equal(resolveTeacherPlan({ role: 'superAdmin', teacherPlan: 'free' }), 'max')
  assert.equal(resolveTeacherPlan({ role: 'admin', teacherPlanExpiresAt: past }), 'max')
})

// ── the free teacher trial ────────────────────────────────────────────────
test('an active trial resolves to trial', () => {
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000)
  assert.equal(resolveTeacherPlan({ teacherPlan: 'trial', teacherTrialEndsAt: future }), 'trial')
})

test('a lapsed trial falls back to free — never to pro/max', () => {
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000)
  assert.equal(resolveTeacherPlan({ teacherPlan: 'trial', teacherTrialEndsAt: past }), 'free')
  // Firestore Timestamp-like shape.
  assert.equal(
    resolveTeacherPlan({ teacherPlan: 'trial', teacherTrialEndsAt: { toDate: () => past } }),
    'free',
  )
})

test('an old trial with no teacherTrialEndsAt stamped at all is free, not indefinitely trial', () => {
  assert.equal(resolveTeacherPlan({ teacherPlan: 'trial' }), 'free')
})

test('PLAN_LIMITS.trial is its own allowance, matching the server', () => {
  assert.notEqual(PLAN_LIMITS.trial, PLAN_LIMITS.pro)
  assert.deepEqual(PLAN_LIMITS.trial, server.PLAN_LIMITS.trial)
  assert.equal(PLAN_LIMITS.trial.scheme_of_work, 1)
  assert.equal(PLAN_LIMITS.trial.lesson_plan, 2)
})

// ── the Free starter ──────────────────────────────────────────────────────
const DAY = 24 * 60 * 60 * 1000
const starter = (over = {}) => ({ role: 'teacher', teacherPlan: 'trial', teacherTrialKind: STARTER_KIND, teacherTrialEndsAt: null, ...over })

test('every starter and Free-month setting matches the server', () => {
  const mine = {
    DATED_TRIAL_LIMITS, FREE_MONTH_CLOSED_FOR, FREE_MONTH_CLOSED_FROM_MS, OLD_FREE_LIMITS,
    STARTER_DOWNLOAD_DAYS, STARTER_FOR_PAST_TRIALS, STARTER_KIND, STARTER_NAME,
    STARTER_ONE_PER_SCHOOL, STARTER_PAPERS, STARTER_PERIOD,
  }
  for (const [name, value] of Object.entries(mine)) assert.deepEqual(value, server[name], name)
  assert.equal(OLD_FREE_DAILY_LIMIT, server.OLD_FREE_DAILY_LIMIT)
  assert.equal(starterPapersText(), server.starterPapersText())
})

test('the starter is 2 lesson plans, 1 scheme of work and 1 test paper', () => {
  assert.deepEqual({ ...STARTER_PAPERS }, { lesson_plan: 2, scheme_of_work: 1, assessment: 1 })
  assert.equal(starterPapersText(), '2 lesson plans, 1 scheme of work and 1 test paper')
})

test('it has no end while papers are left, then its downloads close by date', () => {
  assert.equal(resolveTeacherPlan(starter()), 'trial')
  assert.equal(isOnStarter(starter()), true)
  assert.equal(resolveTeacherPlan(starter({ teacherTrialEndsAt: new Date(Date.now() + DAY) })), 'trial')
  assert.equal(resolveTeacherPlan(starter({ teacherTrialEndsAt: new Date(Date.now() - DAY) })), 'free')
  assert.equal(isOnStarter({ role: 'teacher', teacherPlan: 'trial', teacherTrialEndsAt: new Date(Date.now() + DAY) }), false)
})

test('starterAllUsed needs every paper, and agrees with the server', () => {
  for (const counters of [null, {}, { lesson_plan: 2, scheme_of_work: 1 }, { lesson_plan: 1, scheme_of_work: 1, assessment: 1 }, { lesson_plan: 2, scheme_of_work: 1, assessment: 1 }]) {
    assert.equal(starterAllUsed(counters), server.starterAllUsed(counters), JSON.stringify(counters))
  }
  assert.equal(starterAllUsed({ lesson_plan: 2, scheme_of_work: 1, assessment: 1 }), true)
})

test('allowanceFor gives the server its own answer for every kind of teacher', () => {
  const soon = new Date(Date.now() + DAY)
  const rows = [
    [{ role: 'teacher' }, 'free', null],
    [starter(), 'trial', STARTER_KIND],
    [{ role: 'teacher', teacherPlan: 'trial', teacherTrialEndsAt: soon }, 'trial', null],
    [{ role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: soon }, 'pro', null],
    [{ role: 'teacher', teacherPlan: 'max', teacherPlanExpiresAt: soon }, 'max', null],
  ]
  for (const [profile, plan, trialKind] of rows) {
    const a = allowanceFor(profile)
    const b = server.teacherAllowance(plan, { trialKind })
    assert.equal(a.plan, plan)
    assert.deepEqual({ limits: a.limits, daily: a.daily, total: a.total }, { limits: b.limits, daily: b.daily, total: b.total }, plan)
  }
  assert.equal(allowanceFor(starter()).daily, null)
  assert.equal(allowanceFor(starter()).total, true)
})

test('Free makes nothing with AI, and the one setting can spare older teachers', () => {
  assert.ok(Object.values(PLAN_LIMITS.free).every((n) => n === 0))
  assert.equal(DAILY_LIMITS.free, 0)
  const before = FREE_MONTH_CLOSED_FROM_MS - DAY
  for (const [made, closedFor, keeps] of [
    [before, 'everyone', false], [before, 'new-teachers', true], [null, 'new-teachers', true],
    [FREE_MONTH_CLOSED_FROM_MS, 'new-teachers', false],
  ]) {
    assert.equal(keepsOldFreeMonth(made, closedFor), keeps, `${made}/${closedFor}`)
    assert.equal(server.keepsOldFreeMonth(made, closedFor), keeps, `server ${made}/${closedFor}`)
  }
})

test('the starter is offered once, to a teacher who has not had it and never paid', () => {
  const offered = { role: 'teacher', teacherTrialOffer: { status: 'available' } }
  assert.equal(isStarterOffered(offered), true)
  assert.equal(isStarterOffered({ ...offered, role: 'learner' }), false)
  assert.equal(isStarterOffered({ ...offered, teacherPlanActivatedAt: new Date() }), false)
  assert.equal(isStarterOffered(starter()), false)
  assert.equal(isStarterOffered(starter({ teacherTrialEndsAt: new Date(Date.now() - DAY) })), false)
  const pastTrial = { role: 'teacher', teacherPlan: 'trial', teacherTrialStartedAt: new Date(Date.now() - 9 * DAY), teacherTrialEndsAt: new Date(Date.now() - 6 * DAY) }
  assert.equal(isStarterOffered(pastTrial), STARTER_FOR_PAST_TRIALS)
  assert.equal(isStarterOffered({ ...pastTrial, teacherTrialEndsAt: new Date(Date.now() + DAY) }), false)
})

test('every teacher is offered the starter once, a colleague at their school or not', () => {
  assert.equal(STARTER_ONE_PER_SCHOOL, false)
  // No offer stamp: the old one-per-school rule shut this teacher out at signup.
  assert.equal(isStarterOffered({ role: 'teacher', school: 'Sanga Secondary' }), true)
  // A paid tier that has lapsed, with no payment stamp, was given by hand.
  assert.equal(isStarterOffered({ role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: new Date(Date.now() - DAY) }), false)
})

test('studios that hold saved work open on every plan; the rest need Pro', () => {
  for (const profile of [{ role: 'teacher' }, starter()]) {
    for (const tool of ['lesson_plan', 'scheme_of_work', 'assessment', 'worksheet', 'homework']) assert.equal(opensStudio(tool, profile), true, tool)
    for (const tool of ['sba_task', 'notes', 'weekly_forecast', 'mark_schedule', 'exam-paper']) assert.equal(opensStudio(tool, profile), false, tool)
  }
  assert.equal(opensStudio('weekly_forecast', { role: 'teacher', teacherPlan: 'pro' }), true)
  assert.equal(opensStudio('weekly_forecast', { role: 'admin' }), true)
})

// ── normalizeTeacherPlan parity with the server ───────────────────────────
test('normalizeTeacherPlan matches the server for every relevant input', () => {
  for (const raw of ['free', 'pro', 'max', 'individual', 'school', 'nope', '', null, 7]) {
    assert.equal(normalizeTeacherPlan(raw), server.normalizeTeacherPlan(raw), `input=${raw}`)
  }
})

// ── client mirror stays in sync with the server catalogue ─────────────────
test('client PLAN_LIMITS deep-equals the server PLAN_LIMITS', () => {
  assert.deepEqual(PLAN_LIMITS, server.PLAN_LIMITS)
})

test('client PLAN_LABELS and DAILY_LIMITS match the server', () => {
  assert.deepEqual(PLAN_LABELS, server.PLAN_LABELS)
  assert.deepEqual(DAILY_LIMITS, server.DAILY_LIMITS)
})

test('client FREE_PREVIEW_LIMITS deep-equals the server', () => {
  assert.deepEqual(FREE_PREVIEW_LIMITS, server.FREE_PREVIEW_LIMITS)
})

test('client PLAN_CATALOG_VERSION matches the server', () => {
  assert.equal(PLAN_CATALOG_VERSION, server.PLAN_CATALOG_VERSION)
})

// ── upgrade suggestions: only when the next plan raises that limit ────────
test('client upgradeTargetFor matches the server for every plan × tool × kind', () => {
  for (const plan of ['free', 'trial', 'pro', 'max', 'nope']) {
    for (const tool of Object.keys(PLAN_LIMITS.free)) {
      for (const kind of ['monthly', 'daily']) {
        assert.equal(
          upgradeTargetFor(plan, tool, kind),
          server.upgradeTargetFor(plan, tool, kind),
          `${plan}/${tool}/${kind}`,
        )
      }
    }
  }
})

test('upgradeTargetFor never suggests a plan that does not raise the limit', () => {
  assert.equal(upgradeTargetFor('max', 'scheme_of_work', 'monthly'), null)
  assert.equal(upgradeTargetFor('max', 'worksheet', 'daily'), null)
  assert.equal(upgradeTargetFor('pro', 'scheme_of_work', 'monthly'), 'max')
  assert.equal(upgradeTargetFor('trial', 'worksheet', 'daily'), 'pro')
  assert.equal(upgradeTargetFor('trial', 'assessment', 'monthly'), 'pro')
  assert.equal(upgradeTargetFor('trial', 'scheme_of_work', 'monthly'), 'pro')
  assert.equal(upgradeTargetFor('trial', 'exam_paper', 'monthly'), 'pro')
  assert.equal(upgradeTargetFor('free', 'scheme_of_work', 'monthly'), 'pro')
  for (const plan of ['free', 'trial', 'pro']) {
    for (const tool of Object.keys(PLAN_LIMITS.free)) {
      const target = upgradeTargetFor(plan, tool, 'monthly')
      if (target) assert.ok(PLAN_LIMITS[target][tool] > PLAN_LIMITS[plan][tool], `${plan}/${tool}`)
    }
  }
})

console.log(`\nteacher-plan-resolution: ${passed} tests passed`)
