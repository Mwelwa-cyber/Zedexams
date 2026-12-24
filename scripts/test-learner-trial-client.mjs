/**
 * The learner free trial, client side: which card a learner sees, and that
 * the entitlement readers treat a live trial as access and an ended one as
 * the plain free plan (never a lapsed subscription).
 *
 * Run: node scripts/test-learner-trial-client.mjs  (test:learner-trial-client)
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { GRADES } from '../src/config/curriculum.js'
import { learnerTrialState, trialTimeLeftLabel, LEARNER_TRIAL_DAYS } from '../src/services/entitlements/learnerTrial.js'
import { resolvePlanState, planChipLabel, PLAN_STATUS } from '../src/services/entitlements/planState.js'
import { hasPremiumAccess } from '../src/engines/payment-engine/subscriptionConfig.js'

const { resolveLearnerTrialEligibility } = createRequire(import.meta.url)('../functions/learnerTrial/learnerTrialCore.js')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok — ${name}`)
}

const NOW = Date.parse('2026-12-20T07:15:00Z')
const HOUR = 3600 * 1000

test('the learner trial is one day', () => assert.equal(LEARNER_TRIAL_DAYS, 1))
test('a new learner is offered the trial', () => assert.deepEqual(learnerTrialState({ role: 'learner' }, NOW), { state: 'offer' }))
test('a learner whose grade has not opened yet is not offered the one trial', () => {
  assert.equal(learnerTrialState({ role: 'learner', grade: '5' }, NOW), null)
  assert.deepEqual(learnerTrialState({ role: 'learner', grade: '7' }, NOW), { state: 'offer' })
  // A trial already running is still told, whatever the grade.
  assert.equal(learnerTrialState({ role: 'learner', grade: '5', learnerTrialStartedAt: 1, learnerTrialEndsAt: new Date(NOW + HOUR) }, NOW).state, 'active')
})
test('the offer and the server agree for every grade', () => {
  for (const grade of [undefined, null, '', ...GRADES, ...GRADES.map(String), '8', 'Form 1']) {
    const offered = learnerTrialState({ role: 'learner', grade }, NOW)?.state === 'offer'
    assert.equal(offered, resolveLearnerTrialEligibility({ role: 'learner', grade }).eligible, `grade ${JSON.stringify(grade)}`)
  }
})
test('a teacher is never offered the learner trial', () => assert.equal(learnerTrialState({ role: 'teacher' }, NOW), null))
test('a learner who has paid before is not offered it', () =>
  assert.equal(learnerTrialState({ role: 'learner', subscriptionExpiry: new Date(NOW - 10 * 24 * HOUR) }, NOW), null))
test('a running trial shows as active', () =>
  assert.equal(learnerTrialState({ role: 'learner', learnerTrialStartedAt: 1, learnerTrialEndsAt: new Date(NOW + HOUR) }, NOW).state, 'active'))
test('an ended trial shows as ended for a week, then nothing', () => {
  assert.equal(learnerTrialState({ role: 'learner', learnerTrialStartedAt: 1, learnerTrialEndsAt: new Date(NOW - HOUR) }, NOW).state, 'ended')
  assert.equal(learnerTrialState({ role: 'learner', learnerTrialStartedAt: 1, learnerTrialEndsAt: new Date(NOW - 8 * 24 * HOUR) }, NOW), null)
})
test('time left reads in hours on the last day', () => assert.equal(trialTimeLeftLabel(NOW + 23 * HOUR, NOW), '23 hours left'))

test('a live learner trial is full access in planState and hasPremiumAccess', () => {
  const profile = { role: 'learner', learnerTrialEndsAt: new Date(Date.now() + 5 * HOUR) }
  const ps = resolvePlanState(profile)
  assert.equal(ps.plan, 'trial')
  assert.equal(ps.status, PLAN_STATUS.ACTIVE)
  assert.equal(ps.unlocked, true)
  assert.match(planChipLabel(ps), /^Trial · \d+ hours? left$/)
  assert.equal(hasPremiumAccess(profile), true)
})
test('an ended learner trial is the free plan, not a lapse', () => {
  const profile = { role: 'learner', learnerTrialStartedAt: 1, learnerTrialEndsAt: new Date(Date.now() - HOUR) }
  const ps = resolvePlanState(profile)
  assert.equal(ps.plan, 'free')
  assert.equal(ps.status, PLAN_STATUS.ACTIVE)
  assert.equal(ps.unlocked, false)
  assert.equal(ps.graceEndsAt, null)
  assert.equal(hasPremiumAccess(profile), false)
})

console.log(`\nlearner trial (client): ${passed} tests passed`)
