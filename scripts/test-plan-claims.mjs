/**
 * The plans sell only what exists.
 *
 * The pricing page, checkout and My Subscription once sold bulk export, HTML
 * export, a priority queue, a better AI model, early access and a 7-day library
 * limit. None had any code behind it (removed 2026-12-23, owner's decision).
 * If one of these is built, delete its line here in the same change.
 *
 * Covers the teacher plans first, then what learners are told Premium gives.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { PLANS } from '../src/engines/payment-engine/subscriptionConfig.js'
import { LEARNER_BENEFITS, LEARNER_PAPER_BENEFITS } from '../src/engines/payment-engine/learnerBenefits.js'
import { PRO_BENEFITS } from '../src/engines/payment-engine/subscriptionStatus.js'
import { getGradeSubjects } from '../src/config/curriculum.js'
import { PLAN_LIMITS } from '../src/engines/payment-engine/teacherPlans.js'
import { UNAVAILABLE_STUDIOS } from '../src/config/studioAvailability.js'

const SURFACES = [
  'src/features/marketing/pages/Plans.jsx',
  'src/features/marketing/pages/TeachersLanding.jsx',
  'src/features/marketing/pages/AiTeam.jsx',
  'src/engines/payment-engine/subscriptionConfig.js',
  'src/features/subscription/components/UpgradeModal.jsx',
  'src/features/subscription/components/PlayUpgradePanel.jsx',
  'src/features/subscription/pages/MySubscriptionPage.jsx',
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
// ── Learners ────────────────────────────────────────────────────────────
// /grade-7 once sold worked solutions, an exam strategy guide, 20 questions per
// topic at three levels, a WhatsApp reminder and Zambian Languages. None exist.
const LEARNER_SURFACES = [
  'src/features/marketing/pages/GradePackLanding.jsx',
  'src/features/marketing/pages/Plans.jsx',
  'src/features/marketing/pages/Marketing.jsx',
  'src/features/marketing/pages/AiTeam.jsx',
  'src/engines/payment-engine/learnerBenefits.js',
  'src/engines/payment-engine/subscriptionConfig.js',
  'src/engines/payment-engine/subscriptionStatus.js',
  'src/features/subscription/components/UpgradeModal.jsx',
  'src/features/subscription/components/PlayUpgradePanel.jsx',
  'src/features/subscription/components/LockedFeatureModal.jsx',
  'src/features/subscription/components/QuizLimitPopup.jsx',
  'src/features/subscription/components/PremiumUpgradeUI.jsx',
  'src/features/subscription/components/PremiumGate.jsx',
  'src/features/subscription/pages/LearnerSubscriptionPage.jsx',
  'src/features/learnerSettings/panels/PremiumPanel.jsx',
  'src/features/learnerSettings/components/DashboardCards.jsx',
  'src/shared/components/LearnerTrialConfirm.jsx',
]
const NOT_FOR_LEARNERS = [
  /worked solutions?/i, /(papers|solutions?) with (full )?solutions/i, /\+ solutions/i,
  /strategy guide/i, /exam strategy/i, /20 questions per topic/i, /difficulty levels/i, /last 5 years/i,
  /AI[- ](powered )?(learning|tutor)/i, /priority (support|whatsapp)/i, /offline downloads?/i,
  /whatsapp reminder/i, /early-bird/i, /family pack/i,
  // The checkout takes mobile money only (UpgradeModal: method).
  /(momo|zamtel( money)?|mobile money),? (or|and) (a )?cards?\b/i,
]
for (const file of LEARNER_SURFACES) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  for (const claim of NOT_FOR_LEARNERS) assert.doesNotMatch(text, claim, `${file} sells ${claim}, which learners do not get`)
}
assert.match(
  readFileSync(new URL('../src/features/subscription/components/UpgradeModal.jsx', import.meta.url), 'utf8'),
  /const method = 'mobile_money'/,
  'The checkout changed how it takes money: check what the pricing pages say about cards',
)
// Other places that tell people how to pay: the WhatsApp agent (its reply is
// sent with nobody reading it first), the file AI assistants read, the teacher
// help page and the legal pages. The server refuses a card outright. A wider
// pattern than the learner one: these said "Zamtel, or card", "mobile money, or
// a bank card" and "mobile money (MTN, Airtel, Zamtel) and card payments".
const PAY_BY_CARD = /(momo|zamtel( money)?|mobile money)\)?["',\s]*(or|and) (an? )?(bank )?cards?\b/i
for (const file of [
  'functions/agents/runners/bonga.js',
  'functions/agents/runners/bongaAnswers.js',
  'public/llms.txt',
  'src/features/dashboardV2/pages/HelpSupportPage.jsx',
  'src/features/marketing/pages/Terms.jsx',
  'src/features/marketing/pages/PrivacyPolicy.jsx',
]) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  assert.doesNotMatch(text, PAY_BY_CARD, `${file} says people can pay by card, which the checkout refuses`)
}
for (const said of ['Airtel, Zamtel, or card', 'mobile money, or a bank card', '(MTN, Airtel, Zamtel) and card payments', 'mobile money or card at', 'mobile money and cards', 'mobile money, and cards']) {
  assert.match(said, PAY_BY_CARD)
}

// One list, and nothing on it that a free learner already has.
assert.equal(PRO_BENEFITS.learner, LEARNER_BENEFITS, 'learner screens must share one list')
assert.doesNotMatch(LEARNER_BENEFITS.join('\n'), /progress|results|weak|marking|leaderboard/i, 'free features are not a reason to pay')
assert.deepEqual(PLANS.free.locked, [...LEARNER_BENEFITS])
// A learner whose grade is not open is told about the papers only.
assert.ok(LEARNER_PAPER_BENEFITS.length > 0 && LEARNER_PAPER_BENEFITS.every((line) => LEARNER_BENEFITS.includes(line)))
assert.doesNotMatch(LEARNER_PAPER_BENEFITS.join('\n'), /note|your grade/i)

// The Grade 7 page names the subjects from the curriculum, never by hand.
const gradePage = readFileSync(new URL('../src/features/marketing/pages/GradePackLanding.jsx', import.meta.url), 'utf8')
assert.match(gradePage, /subjects: getGradeSubjects\(7\)/)
assert.ok(getGradeSubjects(7).length > 0)
// The Grade 7 pack is off sale (owner, 2026-12-24): it cost K75 for what Monthly
// opens at K50. The page sells Monthly, no screen offers the pack, and the
// server refuses it (functions/paymentHandlers.childPrice.test.js).
assert.match(gradePage, /planId: 'monthly'/)
for (const file of [...LEARNER_SURFACES.filter((f) => !f.endsWith('subscriptionConfig.js')), 'src/utils/signupPlan.js', 'src/features/adminPayments/pages/PaymentsPanel.jsx']) {
  assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /grade7_|K75/, `${file} still sells the Grade 7 pack`)
}
const serverPlans = createRequire(import.meta.url)('../functions/plans.js').PLANS
for (const id of ['grade7_monthly', 'grade7_termly']) {
  assert.ok(PLANS[id].retired && serverPlans[id].retired, `${id} must stay off sale on both sides`)
}
// White-on-orange buttons: a text override under the variant's own fill was unreadable.
assert.doesNotMatch(gradePage, /!text-\[#0B1A2C\]/)

console.log('plan claims: ok')
