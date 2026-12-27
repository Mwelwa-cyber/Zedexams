/**
 * Google Play anti-steering, as a build guard.
 *
 * Inside the Android app, ZedExams may not describe or point at a payment
 * method other than Google Play. That is not a style preference — it is
 * the rule the app is reviewed against, and the surfaces most likely to
 * break it are the ones nobody thinks of as payment code: a marketing FAQ
 * answer, a row of Airtel/MTN logos, a reassuring sentence under a button.
 *
 * ── What this proves, and what it does not ──────────────────────────
 *
 * It is a SOURCE scan, so it proves the native gates still exist. It cannot prove
 * that what renders at runtime is clean — that is what the component specs
 * do (GuardianUnlock.spec.jsx asserts over the rendered native branch of the
 * guardian page, which names no payment method). The two layers answer
 * different questions and neither replaces the other.
 *
 * Run: node scripts/test-play-steering-copy.mjs
 */

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (err) {
    console.error(`  ✗   ${name}\n      ${err.message}`)
    process.exitCode = 1
  }
}

console.log('play steering copy')

const BANNED = [
  [/\blenco\b/i, 'names our web payment provider'],
  [/mobile money/i, 'names an alternative payment method'],
  [/\bairtel\b/i, 'names an alternative payment method'],
  [/\bMTN\b/, 'names an alternative payment method'],
  [/\bzamtel\b/i, 'names an alternative payment method'],
  [/zedexams\.com/i, 'points the buyer at the website'],
  [/\bK\d/, 'prints a ZMW price literal — Play sets the price on this rail'],
]

// ── The marketing pages' native gates ────────────────────────────────
// Both pages render inside the Android WebView, and both carry
// mobile-money copy for web visitors. The gates below are what keep that
// copy off the native build; each has already been correct once and is
// exactly the kind of thing a later edit removes without noticing.
test('/pricing swaps its FAQ for a Play-safe one natively', () => {
  const src = read('src/features/marketing/pages/Plans.jsx')
  assert.ok(/const FAQ_NATIVE\s*=/.test(src),
    'Plans.jsx no longer defines FAQ_NATIVE')
  assert.ok(/native \? FAQ_NATIVE : FAQ/.test(src),
    'Plans.jsx no longer chooses FAQ_NATIVE on the native build')
})

test('/pricing hides the mobile-money brand row natively', () => {
  const src = read('src/features/marketing/pages/Plans.jsx')
  assert.ok(/\{!native && <Section[^>]*>[\s\S]{0,400}PAYMENT_METHODS\.map/.test(src),
    'the PAYMENT_METHODS row is no longer behind a !native gate')
})

test('the homepage swaps its cost answer for a Play-safe one natively', () => {
  const src = read('src/features/marketing/pages/Marketing.jsx')
  assert.ok(/const FAQ_NATIVE\s*=/.test(src),
    'Marketing.jsx no longer defines FAQ_NATIVE')
  assert.ok(/native \? FAQ_NATIVE : FAQ/.test(src),
    'Marketing.jsx no longer chooses FAQ_NATIVE on the native build')
  assert.ok(/priceNative/.test(src) && /noteNative/.test(src),
    'Marketing.jsx no longer carries native price copy')
})

test('the native cost answer names Google Play and nothing else', () => {
  const src = read('src/features/marketing/pages/Marketing.jsx')
  const block = src.slice(src.indexOf('const FAQ_NATIVE'))
    .slice(0, src.slice(src.indexOf('const FAQ_NATIVE')).indexOf('\n)'))
  assert.ok(/Google Play/.test(block), 'the native cost answer no longer names Google Play')
  for (const [pattern] of BANNED.slice(0, 5)) {
    const hit = block.match(pattern)
    assert.ok(!hit, `the native cost answer contains "${hit?.[0]}"`)
  }
})

// ── The web copy must not promise mobile money "in the app" ──────────
// True on the website, false in the Android app, and read by the same
// Zambian parent who will install it.
test('web payment copy is scoped to the website, not to "the app"', () => {
  for (const file of [
    'src/features/marketing/pages/Marketing.jsx',
    'src/features/marketing/pages/Plans.jsx',
  ]) {
    const src = read(file)
    const claim = /(Airtel Money|MTN MoMo)[^`"']{0,120}right inside the app/i
    assert.ok(!claim.test(src),
      `${file} promises mobile money "right inside the app" — untrue on Android`)
  }
})

// ── Every other screen ──────────────────────────────────────────────
// The same React site runs inside the Android app, so ANY file may be the one
// that names a payment method there. This reads all of src/ (comments left out)
// and fails on a new file that does. Before you add a file to ALLOWED, make
// sure the app cannot show the words: put them behind isNativePlatform(). A
// row with `gate` must keep that code, or this fails too.
const ALLOWED = {
  // Never on a screen of the app.
  'src/features/admin': 'staff only',
  'src/features/companyHQ': 'staff only',
  'src/features/agentsConsole': 'staff only',
  'src/config/agents.js': 'staff only: the list of our AI helpers',
  'src/shared/utils/auditWords.js': 'staff only: the admin history list',
  'src/offline/offlineSecurity.js': 'code: words that are kept out of the saved copy',
  'src/utils/lenco.js': 'code of the website checkout',
  // Kwacha as school work, never as our price.
  'src/data/': 'questions, notes and samples about money',
  'src/features/games/': 'maths questions about money',
  'src/features/notes/guides/data/': 'lesson words',
  'src/features/lessonPlanStudio/lib/studioSystemPrompt.js': 'tells the AI to use Zambian examples',
  // Price words that a screen hides inside the app.
  'src/config/plans.js': 'formatKwacha; each caller hides it in the app',
  'src/engines/payment-engine/subscriptionConfig.js': 'words of plans that are off sale',
  'src/shared/components/MobileMoneyMark.jsx': 'drawn by the website checkout only',
  'src/shared/constants/teacherSearchEntries.js': 'search words, never shown',
  // The website checkout. UpgradeModal shows PlayUpgradePanel in the app.
  'src/features/subscription/components/UpgradeModal.jsx': { gate: /isNativePlatform\(\)[\s\S]{0,120}<PlayUpgradePanel/ },
  'src/features/subscription/components/PaymentStatusTracker.jsx': 'only inside the website checkout',
  'src/features/subscription/components/NetworkField.jsx': 'only inside the website checkout',
  'src/features/subscription/components/MobileMoneyBrands.jsx': 'only inside TopUpModal',
  'src/features/subscription/components/TopUpModal.jsx': { gate: /\{native \? \([\s\S]{0,700}<TopUpModal/, in: 'src/features/subscription/components/PaywallHost.jsx' },
  'src/features/parentPortal/components/GuardianCheckout.jsx': { gate: /\{native \? \([\s\S]{0,400}\) : plan \? \([\s\S]{0,500}<GuardianCheckout/, in: 'src/features/parentPortal/pages/GuardianUnlock.jsx' },
  // Screens the app has too: the words sit behind a check for the app.
  'src/features/parentPortal/pages/GuardianUnlock.jsx': { gate: /!native && Number\.isFinite\(link\.priceZMW\)/ },
  'src/features/parentPortal/lib/parentAppView.js': { gate: /return native\s*\?/ },
  'src/features/subscription/components/AdultUnlockSheet.jsx': { gate: /\{native \? 'Ask your parent[\s\S]*\{!native && \([\s\S]*\{!native && \([\s\S]*Lenco/ },
  'src/features/subscription/components/ContextualUpgradeModal.jsx': { gate: /priceLabel: native \? null/, in: 'src/features/subscription/lib/upgradeScenarios.js' },
  'src/features/subscription/lib/upgradeScenarios.js': { gate: /secondary: native \? null[\s\S]*secondary: native \? null/ },
  'src/features/subscription/components/PremiumUpgradeUI.jsx': { gate: /hidePrices \?[\s\S]*!hidePrices &&[\s\S]*\{!native && \(/ },
  'src/features/subscription/components/PremiumGate.jsx': { gate: /isNativePlatform\(\) \? 'Go Premium' :/ },
  'src/features/subscription/lib/planEndingReminder.js': { gate: /!native && priceZMW != null/ },
  'src/features/teacherBooks/components/BookLock.jsx': { gate: /price = isNativePlatform\(\) \? 0 :[\s\S]{0,1800}\{price \? \([\s\S]{0,250}MoMo/ },
  'src/features/subscription/components/RenewalBanner.jsx': { gate: /\{isNativePlatform\(\)\s*\?/ },
  'src/features/teacherPaywall/components/UsageMeter.jsx': { gate: /\{!native && \(/ },
  'src/features/teacherSettings/panels/SubscriptionPanel.jsx': { gate: /\{!native && plan !== 'free'/ },
  'src/features/notes/components/NoteContinueLock.jsx': { gate: /plans\.length > 0 && !native[\s\S]*\{!native && / },
  'src/features/papers/components/PaperContinueLock.jsx': { gate: /plans\.length > 0 && !native[\s\S]*\{!native && / },
  'src/features/dashboardV2/pages/HelpSupportPage.jsx': { gate: /isNativePlatform\(\) && item\.aNative/ },
  'src/features/auth/pages/Register.jsx': { gate: /\{isNativePlatform\(\)\s*\?[\s\S]{0,320}mobile money/ },
  'src/features/marketing/pages/Plans.jsx': { gate: /native \? FAQ_NATIVE : FAQ/ },
  'src/features/marketing/pages/Marketing.jsx': { gate: /native \? FAQ_NATIVE : FAQ/ },
  'src/features/marketing/pages/TeachersLanding.jsx': { gate: /isNativePlatform\(\) \? TEACHER_FAQ_NATIVE/ },
  'src/features/marketing/pages/GradePackLanding.jsx': { gate: /native \? FAQ_NATIVE : FAQ/ },
  // No route opens this panel (checked below).
  'src/features/learnerSettings/panels/PremiumPanel.jsx': 'not reachable',
  // Legal words: which companies may hold a payment. Each names Google Play for the app.
  'src/features/marketing/pages/Terms.jsx': { gate: /Google Play in the Android app/ },
  'src/features/marketing/pages/PrivacyPolicy.jsx': { gate: /In the Android app, purchases go through Google\s+Play/ },
  'src/features/marketing/pages/ChildSafety.jsx': { gate: /\{isNativePlatform\(\) \? \([\s\S]{0,600}\) : \([\s\S]{0,600}mobile money/ },
  // The person's own past payments, not an offer.
  'src/features/learnerDashboard/components/PaymentHistoryCard.jsx': 'a list of what was paid',
}
const PAY_WORDS = [
  /\blenco\b/i, /mobile[- ]money/i, /\bairtel\b/i, /\bMTN\b/i, /\bmomo\b/i, /\bzamtel\b/i, /\bkwacha\b/i,
  // Our own price: "K50", `K${price}` or K{price}.
  /(^|[^\w`$.-])K\d{1,3}\b/, /\bK\$?\{/, /formatKwacha\(/,
  // The website as a place to pay.
  /\b(pay|buy|renew|upgrade|subscribe)\b[^'"`<]{0,60}(zedexams\.com|website|browser)/i,
]
const withoutComments = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|\s)\/\/[^\n]*/g, '$1')
  .replace(/^import [\s\S]*?from '[^']+';?$/gm, '')
const walk = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
  const rel = `${dir}/${e.name}`
  if (e.isDirectory()) return walk(rel)
  return /\.jsx?$/.test(rel) && !/\.(spec|test)\.jsx?$/.test(rel) ? [rel] : []
})
const allowedFor = (file) => Object.keys(ALLOWED).find((key) => file.startsWith(key))
const found = new Map()
for (const file of walk('src')) {
  const src = withoutComments(read(file))
  const hit = PAY_WORDS.map((p) => src.match(p)?.[0]).find(Boolean)
  if (hit) found.set(file, hit.trim())
}

test('no new file names another way to pay, or a price of ours', () => {
  const bad = [...found].filter(([file]) => !allowedFor(file)).map(([file, hit]) => `${file}: "${hit}"`)
  assert.deepEqual(bad, [], `these can show inside the Android app:\n      ${bad.join('\n      ')}`)
})

test('every allowed place is still needed, and still hides the words in the app', () => {
  for (const [key, why] of Object.entries(ALLOWED)) {
    assert.ok([...found.keys()].some((file) => file.startsWith(key)), `${key} names no payment any more: take it off the list`)
    if (why.gate) assert.match(read(why.in || key), why.gate, `${why.in || key} no longer hides the words inside the app`)
  }
})

test('the old Premium settings panel stays closed', () => {
  assert.doesNotMatch(read('src/features/learnerSettings/pages/LearnerSettingsRoute.jsx'), /section="premium"/)
})

test('the scan sees what it should', () => {
  for (const said of ['Pay K50 now', 'K{plan.priceZMW}', '`K${price}`', 'MTN MoMo', 'pay on the website', 'Buy it at zedexams.com']) {
    assert.ok(PAY_WORDS.some((p) => p.test(said)), `missed: ${said}`)
  }
  for (const said of ['Paid through Google Play', 'Grade K-12', 'OK', 'Email support@zedexams.com']) {
    assert.ok(!PAY_WORDS.some((p) => p.test(said)), `wrongly caught: ${said}`)
  }
})

console.log(`\n${passed} passed`)
