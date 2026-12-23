/**
 * The plans sell only what exists.
 *
 * The pricing page, checkout and My Subscription once sold bulk export, HTML
 * export, a priority queue, a better AI model, early access and a 7-day library
 * limit. None had any code behind it (removed 2026-12-23, owner's decision).
 * If one of these is built, delete its line here in the same change.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PLANS } from '../src/engines/payment-engine/subscriptionConfig.js'
import { PLAN_LIMITS } from '../src/engines/payment-engine/teacherPlans.js'
import { UNAVAILABLE_STUDIOS } from '../src/config/studioAvailability.js'

const SURFACES = [
  'src/features/marketing/pages/Plans.jsx',
  'src/features/marketing/pages/TeachersLanding.jsx',
  'src/engines/payment-engine/subscriptionConfig.js',
  'src/features/subscription/components/UpgradeModal.jsx',
  'src/features/subscription/components/PlayUpgradePanel.jsx',
  'src/features/subscription/pages/MySubscriptionPage.jsx',
  'src/features/teacherHome/pages/WelcomeToPro.jsx',
]
const NOT_BUILT = [
  /bulk export/i, /html export/i, /priority queue/i, /premium model/i, /model quality/i,
  /early access/i, /library (kept|retention)/i, /24\/7 support/i,
]

for (const file of SURFACES) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  for (const claim of NOT_BUILT) assert.doesNotMatch(text, claim, `${file} sells ${claim}, which does not exist`)
}

// A tool teachers can no longer open is not a reason to pay.
const REMOVED = { worksheet: /worksheet/i, notes: /\bnotes\b/i, homework: /homework/i, flashcards: /flashcard/i, rubric: /rubric/i }
for (const id of ['pro_monthly', 'pro_yearly', 'max_monthly', 'max_yearly']) {
  const sold = PLANS[id].features.join('\n')
  for (const [tool, name] of Object.entries(REMOVED)) {
    if (UNAVAILABLE_STUDIOS[tool]) assert.doesNotMatch(sold, name, `${id} sells ${tool}, which teachers cannot open`)
  }
}

// The Pro figures are the ones the server allows.
const pro = PLANS.pro_monthly.features.join('\n')
for (const [tool, words] of [['lesson_plan', 'lesson plans'], ['scheme_of_work', 'schemes of work'], ['assessment', 'assessment papers']]) {
  assert.ok(pro.includes(`${PLAN_LIMITS.pro[tool]} ${words}`), `Pro should offer ${PLAN_LIMITS.pro[tool]} ${words}`)
}
console.log('plan claims: ok')
