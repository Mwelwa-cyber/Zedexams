/*
 * test:android-splash — guards the Android in-app splash wiring
 * (index.html + public/zx-splash.js + src/app/App.jsx + the native hand-off).
 *
 * The failure modes this pins are all quiet ones:
 *   • The controller migrating back to an inline <script> — the site CSP has
 *     no 'unsafe-inline' in script-src, so an inline controller is silently
 *     blocked on the website and the hidden splash node never gets removed.
 *   • Detection via localStorage — a TWA shares Chrome's storage with the
 *     browser on the same phone, so a persistent flag leaks the splash onto
 *     the website. sessionStorage only.
 *   • Losing the Capacitor signal — the shipped Android app is a Capacitor
 *     shell (webDir=dist, https://localhost), NOT a TWA; TWA-only detection
 *     means the splash never shows in the real app.
 *   • `hidden` losing to `display: flex` — without an explicit
 *     #zx-splash[hidden] rule the splash paints on the website whenever the
 *     controller fails to run.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(path.join(root, p), 'utf8')

let failures = 0
function check(name, ok, detail = '') {
  if (ok) {
    console.log(`  ✓ ${name}`)
  } else {
    failures++
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const indexHtml = read('index.html')
const controller = read('public/zx-splash.js')
const appJsx = read('src/app/App.jsx')
const colorsXml = read('android/app/src/main/res/values/colors.xml')

console.log('index.html')
check('splash markup present and hidden by default', /<div id="zx-splash" hidden>/.test(indexHtml))
check('splash <style id="zx-splash-style"> present', indexHtml.includes('<style id="zx-splash-style">'))
check(
  'splash block sits before <div id="root"> so it can cover the boot skeleton from the first frame',
  indexHtml.indexOf('id="zx-splash"') !== -1 &&
    indexHtml.indexOf('id="zx-splash"') < indexHtml.indexOf('<div id="root">')
)
check(
  'controller is the external /zx-splash.js (CSP: script-src has no unsafe-inline)',
  indexHtml.includes('<script src="/zx-splash.js"></script>')
)
check(
  'controller script tag comes after the splash markup it controls',
  indexHtml.indexOf('id="zx-splash"') < indexHtml.indexOf('<script src="/zx-splash.js"></script>')
)
check('/zx-splash.js is preloaded in <head>', /rel="preload" href="\/zx-splash\.js" as="script"/.test(indexHtml))
check(
  'hidden attribute beats display:flex (#zx-splash[hidden] rule)',
  /#zx-splash\[hidden\]\s*\{\s*display:\s*none/.test(indexHtml)
)
// The splash must stack above EVERY app layer. It shipped at 9999, which tied
// FullScreenLoader (fixed, 9999, later in the DOM → painted on top) and sat
// under PageLoader (10000) — on a real device the cream "Welcome back…"
// loader covered the splash mid-boot and it re-emerged after auth resolved.
const splashZ = Number((splashStyleZ().match(/z-index:\s*(\d+)/) || [])[1])
check('splash sits at max z-index (2147483647)', splashZ === 2147483647, `found ${splashZ}`)
const loaderZ = Number((read('src/shared/components/FullScreenLoader.jsx').match(/zIndex:\s*(\d+)/) || [])[1])
// PageLoader is the shared top line; its stacking lives in the loading system's
// `.zx-topline--fixed` rule, not in an inline style on the component.
const pageLoaderZ = Number(
  (read('src/shared/styles/zxLoading.css').match(
    /\.zx-topline--fixed\s*\{[^}]*?z-index:\s*(\d+)/
  ) || [])[1]
)
check(
  'splash z-index beats FullScreenLoader and PageLoader',
  Number.isFinite(loaderZ) && Number.isFinite(pageLoaderZ) && splashZ > loaderZ && splashZ > pageLoaderZ,
  `splash ${splashZ} vs FullScreenLoader ${loaderZ} / PageLoader ${pageLoaderZ}`
)
function splashStyleZ() {
  const m = indexHtml.match(/#zx-splash\s*\{[\s\S]*?\}/)
  return m ? m[0] : ''
}
check('prefers-reduced-motion handled inside the splash style', indexHtml.includes('prefers-reduced-motion'))
// Every splash keyframe must be zx-prefixed so it can't collide with app CSS.
const splashStyle = indexHtml.split('<style id="zx-splash-style">')[1].split('</style>')[0]
const keyframeNames = [...splashStyle.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])
check(
  `all splash keyframes are zx-prefixed (${keyframeNames.length} found)`,
  keyframeNames.length > 0 && keyframeNames.every((n) => n.startsWith('zx')),
  keyframeNames.filter((n) => !n.startsWith('zx')).join(', ')
)

console.log('public/zx-splash.js')
// Match actual API usage (`localStorage.` / `localStorage[`), not the word in
// the header comment that explains why it is forbidden.
check('never touches localStorage (would leak the splash onto the website)', !/localStorage\s*[.[]/.test(controller))
check('uses sessionStorage zx_twa flag', controller.includes("sessionStorage.getItem('zx_twa')"))
check('detects the Capacitor shell (the real Android app is Capacitor, not a TWA)', /isNativePlatform/.test(controller))
check('keeps the TWA signals (android-app:// referrer + ?twa=1)', controller.includes('android-app://') && controller.includes("'twa'"))
check('removes splash AND style on the website path', /splash\.remove\(\);\s*\n?\s*style\.remove\(\);\s*\n?\s*return;/.test(controller))
// The animation plays on every start (owner, 30 Dec 2026), but only the first start
// after installing waits for its end (2600 ms). Every other start leaves as soon as
// the page is there: the owner's decision of 24 Dec 2026, because waiting held
// people about 3 seconds every time.
check('the 2600ms minimum is for the first start only', /MIN_SHOW\s*=\s*full\s*\?\s*2600\s*:\s*0;/.test(controller))
// Run the controller itself, with a phone that answers `full`, or cannot answer.
function openApp({ full, native = true, hide = true }) {
  const classes = new Set()
  const timers = []
  const said = []
  const node = () => ({ style: { setProperty() {} }, appendChild() { said.push('speck') } })
  const splash = {
    hides: 0, covered: true, gone: false,
    get hidden() { return this.covered },
    set hidden(v) { this.covered = v; if (v) this.hides++ },
    remove() { this.gone = true }, classList: { add: (c) => classes.add(c) },
  }
  const window = { location: { search: '' }, Capacitor: { isNativePlatform: () => native } }
  if (full !== undefined) window.ZedOpening = { takeFull: () => full, drawn: () => said.push(`drawn:${splash.hidden}`) }
  const document = {
    referrer: '', createElement: node, documentElement: { style: {} },
    getElementById: (id) => (id === 'zx-splash' ? splash : id === 'zx-splash-style' ? { remove() {} } : node()),
  }
  const session = { getItem: () => null, setItem() {} }
  new Function('window', 'document', 'sessionStorage', 'setTimeout', controller)(window, document, session, (fn, ms) => timers.push([fn, ms]))
  timers.length = 0 // the failsafe
  if (hide) window.ZedSplash?.hide()
  const wait = timers[0]?.[1]
  timers.shift()?.[0]()
  return { classes, wait, leaving: timers[0]?.[1], specks: said.filter((s) => s === 'speck').length, said, splash, window }
}
const first = openApp({ full: true })
check('first start: the animation to its end', first.wait > 2500 && !first.classes.has('zx-quick') && first.specks > 0)
const later = openApp({ full: false })
check('later starts: the animation too, no minimum, gone in 200ms', later.wait === 0 && later.classes.has('zx-quick') && later.specks > 0 && later.leaving <= 200)
check('an app that cannot say does not wait for the end', openApp({}).wait === 0)
check("the phone's own opening screen is told only once this one shows", later.said[0] === 'drawn:false')
const heard = openApp({ full: false, hide: false })
const again = (at) => { heard.splash.hides = 0; heard.window.ZedSplash.uncover(at); return heard.splash.hides === 1 && !heard.splash.hidden }
check('it starts again when the phone uncovers it late', again(Date.now() + 150) && !again(Date.now() - 1000))
check('nothing on the website', openApp({ native: false }).splash.gone && !openApp({ native: false }).window.ZedSplash)
check('no start turns the animation off', !/animation:\s*none/.test(splashStyle))
// While the phone reads the app's code, only transform and opacity keep moving.
// The circle was a growing mask once: it stood still, and then was there at once.
const moved = [...splashStyle.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*)/g)]
  .flatMap((m) => [...m[1].matchAll(/([\w-]+)\s*:/g)].map((p) => p[1]))
check(
  'the animation moves by transform and opacity alone',
  moved.length > 10 && moved.every((p) => ['transform', 'opacity', 'visibility'].includes(p)),
  [...new Set(moved)].join(', '),
)
check('no keyframes hold one value from start to end (the browser then waits for the busy page)', !/from\s*,\s*to\s*\{/.test(splashStyle))
check('plain navy under the gradient (a slow phone draws the gradient late, and the page behind is light)',
  /#zx-splash \{[^}]*background: #081226;/.test(splashStyle) && /\.zx-sky \{[^}]*will-change: transform;[^}]*radial-gradient/.test(splashStyle))
check('10s failsafe hide', /setTimeout\(hide,\s*10000\)/.test(controller))
check('exposes window.ZedSplash.hide', /window\.ZedSplash\s*=\s*\{\s*hide:\s*hide,\s*uncover:\s*uncover\s*\}/.test(controller))

console.log('src/app/App.jsx')
check('App signals ready via window.ZedSplash?.hide?.()', appJsx.includes('window.ZedSplash?.hide?.()'))
// hide() must be anchored to the auth boot decision, never bare App mount —
// otherwise the splash's exit isn't tied to a decided first screen and the
// user can watch it lift onto FullScreenLoader mid-boot.
const dismissal = (appJsx.match(/function SplashDismissal\(\)[\s\S]*?\n\}/) || [''])[0]
check(
  'hide() lives in SplashDismissal, gated on auth settle (useAuth + loading + userProfile)',
  dismissal.includes('useAuth()') && dismissal.includes('window.ZedSplash?.hide?.()') &&
    /settled/.test(dismissal) && /loading/.test(dismissal) && /userProfile/.test(dismissal)
)
check('it waits for the page itself, not only for sign-in', dismissal.includes('whenFirstPageDrawn('))
check('SplashDismissal is mounted in the App tree', appJsx.includes('<SplashDismissal />'))
check(
  'no bare-mount hide effect in App()',
  !/function App\(\)[\s\S]{0,400}ZedSplash/.test(appJsx)
)

console.log('android/')
check(
  'native splash background matches the animation navy (#081226) for a seamless hand-off',
  /zed_splash_bg">#081226</.test(colorsXml)
)

if (failures > 0) {
  console.error(`\ntest:android-splash FAILED — ${failures} check(s) failed`)
  process.exit(1)
}
console.log('\ntest:android-splash passed')
