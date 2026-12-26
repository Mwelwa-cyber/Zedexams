#!/usr/bin/env node
/* global console, process */
/**
 * Regression guard: the prerendered home page must stay on screen while the
 * app boots.
 *
 * PageSpeed (21 Dec 2026, mobile) showed the home page at 2.5 s, then a blank
 * cream screen for several seconds, then the page again, with LCP timed at
 * 15.9 s. createRoot() clears the prerendered #root on its first commit, and
 * three things made that first commit something other than the home page:
 *
 *  1. RootRedirect showed <FullScreenLoader /> until Firebase auth answered,
 *     even for a visitor with no signed-in hint.
 *  2. The home page chunk (lazy) was only requested on that first render.
 *  3. The lazy popup hosts (PaywallHost, PlanEndingPopup, …) shared the page's
 *     <Suspense>, so the page stayed behind the loader until all of their
 *     chunks and CSS had downloaded.
 *
 * Text-level checks over src/app/App.jsx and src/main.jsx, because the failure
 * is about where code sits, and the behaviour only shows on a throttled phone.
 * lazyWithPreload's "renders without suspending once preloaded" behaviour is
 * covered by src/app/routes/lazyWithPreload.spec.jsx.
 *
 * Run: npm run test:home-first-paint   (also via npm run test:all)
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const app = readFileSync(join(ROOT, 'src', 'app', 'App.jsx'), 'utf8')
const main = readFileSync(join(ROOT, 'src', 'main.jsx'), 'utf8')

let failed = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ok  ${name}`)
  } catch (err) {
    failed++
    console.error(`  FAIL ${name}\n       ${err.message}`)
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }

// Drop whole-line // comments so prose can't satisfy a check. Block comments
// are left alone: a regex strip can eat code after a "/*" inside a string.
const code = (src) => src.replace(/^\s*\/\/.*$/gm, '')
const appCode = code(app)
const mainCode = code(main)

console.log('\nRootRedirect')
test('a visitor with no hint gets the home page while auth resolves (web)', () => {
  const start = appCode.indexOf('function RootRedirect()')
  assert(start !== -1, 'RootRedirect not found in App.jsx')
  const body = appCode.slice(start, appCode.indexOf('\n}\n', start))
  const gate = body.indexOf('if (!authReady)')
  assert(gate !== -1, 'RootRedirect must still gate on authReady')
  const gateBlock = body.slice(gate, body.indexOf('}', body.indexOf('{', gate)) + 1)
  assert(/<Marketing\s*\/>/.test(gateBlock),
    'inside `if (!authReady)`, a visitor with no session hint must get <Marketing /> (not a loader) so the prerendered page is not wiped')
  assert(/hasAuthSessionHint\(\)/.test(gateBlock), 'the authReady gate must still use the session hint to keep the loader for returning users')
})

console.log('\nHome page chunk')
test('the Android app shows its own welcome screen, and downloads nothing of the home page', () => {
  assert(/if \(!currentUser\) return isNativePlatform\(\) \? <AppWelcome \/> : <Marketing \/>/.test(appCode),
    'a signed-out person in the app must get <AppWelcome />, never <Marketing />')
  assert(/const AppWelcome = lazy\(/.test(appCode), 'AppWelcome must stay out of the entry bundle')
  const boot = readFileSync(join(ROOT, 'public', 'boot.js'), 'utf8')
  assert(/!\(app && app\.isNativePlatform && app\.isNativePlatform\(\)\)\s*&& !document\.getElementById\('zed-hero-preload'\)/.test(boot),
    'boot.js must not preload the home page photo in the app')
})
test('Marketing is preloadable and preloadHomePage is exported', () => {
  assert(/const Marketing = lazyWithPreload\(\s*\(\)\s*=>\s*import\(['"]\.\.\/features\/marketing\/pages\/Marketing['"]\)\s*\)/.test(appCode),
    'Marketing must be declared with lazyWithPreload so main.jsx can fetch it before the first render')
  assert(/export function preloadHomePage\(\)/.test(appCode), 'App.jsx must export preloadHomePage()')
})
test('main.jsx waits for the home page chunk before rendering a prerendered "/"', () => {
  assert(/preloadHomePage\(\)\s*\.finally\(\s*renderOnce\s*\)/.test(mainCode), 'main.jsx must render once preloadHomePage() settles')
  assert(/setTimeout\(\s*renderOnce\s*,\s*HOME_CHUNK_WAIT_MS\s*\)/.test(mainCode), 'main.jsx must cap the wait with HOME_CHUNK_WAIT_MS')
  assert(/#root \.marketing-page/.test(mainCode), 'main.jsx must only wait when a prerendered home page is in #root')
})

console.log('\nLearner Home chunk')
test('a signed-in learner’s Home starts downloading before the session is restored', () => {
  for (const [name, path] of [['LearnerLayout', 'components/LearnerLayout'], ['LearnerHomePage', 'pages/LearnerHomePage']]) {
    assert(appCode.includes(`const ${name} = lazyWithPreload(() => import('../features/learnerHome/${path}'))`),
      `${name} must be declared with lazyWithPreload, and stay lazy`)
  }
  assert(/export function preloadLearnerHome\(\)/.test(appCode), 'App.jsx must export preloadLearnerHome()')
  assert(/if \(opensLearnerHome\(\)\) preloadLearnerHome\(\)/.test(mainCode), 'main.jsx must start it for a learner’s device')
  assert(/if \(!hasAuthSessionHint\(\)\) return false/.test(mainCode), 'a signed-out visitor must not download it')
  const saved = readFileSync(join(ROOT, 'src/features/learnerHome/lib/savedHomeCore.js'), 'utf8')
  assert(saved.includes('`lhx:home-saved:${') && mainCode.includes("'lhx:home-saved:'"),
    'main.jsx looks for the marker savedHomeCore writes; the two keys must match')
})

console.log('\nPage Suspense')
test('no lazy popup host shares the page <Suspense fallback={<PageLoader />}>', () => {
  const open = appCode.indexOf('<Suspense fallback={<PageLoader />}>')
  assert(open !== -1, 'page Suspense with PageLoader fallback not found')
  // Find the matching close, counting nested Suspense.
  let depth = 0
  let close = -1
  const re = /<Suspense\b|<\/Suspense>/g
  re.lastIndex = open
  let m
  while ((m = re.exec(appCode))) {
    if (m[0] === '</Suspense>') { depth--; if (depth === 0) { close = m.index; break } } else depth++
  }
  assert(close !== -1, 'could not find the end of the page Suspense')
  const inside = appCode.slice(open, close)
  for (const host of ['PaywallHost', 'PostUpgradeContinuation', 'LockedFeatureModal', 'QuizLimitPopup', 'UnlockSheetHost', 'PlanEndingPopup', 'WinUpgradeHost', 'NativePlayBillingSync']) {
    assert(!new RegExp(`<${host}\\b`).test(inside),
      `<${host} /> is inside the page Suspense: its chunk would hold every page behind the loader. Give it its own <Suspense fallback={null}>.`)
  }
})

console.log('\nWhat a visitor does not download')
test('parts that need an account wait for one', () => {
  const shell = appCode.slice(appCode.indexOf('export default function App()'))
  const outside = shell.replace(/<SignedInOnly\b[\s\S]*?<\/SignedInOnly>/g, '')
  for (const host of ['FocusTimerHost', 'NotesSeedAutoSync', 'SignupPlanReturn', 'SurveyPrompt', 'StudioFeedbackPrompt',
    'PostUpgradeContinuation', 'LockedFeatureModal', 'PlanEndingPopup', 'WinUpgradeHost']) {
    assert(new RegExp(`<${host}\\b`).test(shell), `<${host} /> is no longer drawn by App.jsx`)
    assert(!new RegExp(`<${host}\\b`).test(outside), `<${host} /> must sit inside <SignedInOnly>: every visitor downloads it otherwise`)
  }
  assert(/isNativePlatform\(\)\s*\? <Suspense fallback=\{null\}><SlotReminders \/>/.test(shell),
    'in the Android app SlotReminders must run signed out too: it takes the last learner’s ringing reminders off the phone')
})

if (failed) {
  console.error(`\n─── ${failed} home-first-paint check(s) failed ───`)
  process.exit(1)
}
console.log('\n─── all home-first-paint checks passed ───')
