import { SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core'
import { isNativePlatform } from './runtime'
import {
  parseCssColor,
  relativeLuminance,
  gradientLuminance,
  decideIconsDark,
  pageStopsBelowBars,
} from './statusBarBrightness'

/**
 * Adaptive transparent system bars for the Android Capacitor shell: the status
 * bar at the top and the phone's own buttons (or gesture line) at the bottom.
 *
 * The system bars stay fully transparent (true edge-to-edge — see
 * capacitor.config.json + android styles.xml), so the page scrolls behind the
 * OS time / signal / Wi-Fi / battery icons. This module keeps those icons
 * legible by sampling the brightness of whatever content is *behind* each bar in
 * real time and flipping the OS icon appearance to dark (over light content) or
 * light (over dark content) — the behaviour you get in Google Photos / Maps /
 * YouTube.
 *
 * An older WebView (below 140) is the exception: there the SafeArea plugin keeps
 * the page between the bars and the navy window shows behind them, so both bars
 * simply take light icons (pageStopsBelowBars).
 *
 * Design constraints honoured here:
 *  • Performance — sampling is rAF-throttled, skips no-op scrolls, reads at most
 *    a handful of points/ancestors per frame, and only crosses the native
 *    bridge when the decision actually flips. 60 FPS scrolling is unaffected.
 *  • Flicker-free — hysteresis (statusBarBrightness.decideIconsDark) plus a
 *    short settle delay before a flip is committed means a backdrop hovering
 *    near mid-grey, or scroll wobble, never thrashes the icon colour.
 *  • Smoothness — Android's status-bar icon appearance is a binary OS flag
 *    (light vs dark), so it cannot be cross-faded from JS. The "smooth, never
 *    noticed" feel comes from the hysteresis + ~180 ms settle, which is within
 *    the requested 150–200 ms window and matches how Material apps behave.
 *  • Theme fallback — when nothing usable shows through (everything
 *    transparent), we fall back to the active theme's brightness so the icons
 *    are still right on a plain page.
 *
 * Authoring escape hatch: any element can force the icon colour for content the
 * sampler can't cheaply read (raster banner images, video, canvas) by setting
 * `data-statusbar="light"` (force light icons — element is dark) or
 * `data-statusbar="dark"` (force dark icons — element is light) on the element
 * (or any ancestor) that sits under the bar.
 */

// Themes whose page background is dark → light icons by default. Keep in sync
// with the dark entries in THEMES (src/contexts/ThemeContext.jsx).
const DARK_THEMES = ['midnight']

// How long a *changed* decision must hold before we commit it to the OS. Long
// enough to swallow scroll wobble and momentary banners, short enough to feel
// instant — sits inside the requested 150–200 ms window.
const SETTLE_MS = 180

// X sample columns (fraction of viewport width) and Y sample rows (px from the
// top, inside the typical 24–48 px status-bar band). Sampling a small grid and
// averaging keeps a single dark word/icon under the bar from swinging the whole
// decision. Three columns × two rows = six cheap elementFromPoint hits.
const SAMPLE_COLS = [0.18, 0.5, 0.82]
const SAMPLE_ROWS = [6, 18]
// The bottom bar is read on one row: what sits there is a flat dock or the page.
const BOTTOM_SAMPLE_ROW = 10

// Cap the ancestor walk when resolving an element's effective background so a
// deep DOM can't make a sample expensive.
const MAX_ANCESTOR_WALK = 12

let initialized = false
let rafScheduled = false

// For each bar: the last decision pushed to the OS (true = dark icons), the one
// waiting out the settle window, and its timer.
const BARS = [
  { bar: SystemBarType.StatusBar, rows: () => SAMPLE_ROWS, current: null, pending: null, timer: null },
  { bar: SystemBarType.NavigationBar, rows: () => [viewHeight() - BOTTOM_SAMPLE_ROW], current: null, pending: null, timer: null },
]

function viewHeight() {
  return window.innerHeight || document.documentElement.clientHeight || 640
}

function themeIsDark() {
  if (typeof document === 'undefined') return false
  return DARK_THEMES.some((t) => document.body.classList.contains(`theme-${t}`))
}

/**
 * Resolve the effective luminance under one sample point, or null if it can't
 * be read cheaply. Honours an explicit `data-statusbar` override on the element
 * or any ancestor, then a solid background colour, then a parseable gradient,
 * walking up the tree until it finds an opaque backdrop.
 * @returns {{ luminance: number|null, override: boolean|null }}
 */
function sampleAt(x, y) {
  if (typeof document.elementFromPoint !== 'function') {
    return { luminance: null, override: null }
  }
  let el = document.elementFromPoint(x, y)
  let steps = 0
  while (el && el !== document.documentElement && steps < MAX_ANCESTOR_WALK) {
    // 1) Explicit author override wins immediately.
    const flag = el.dataset ? el.dataset.statusbar : null
    if (flag === 'light') return { luminance: null, override: false } // dark content → light icons
    if (flag === 'dark') return { luminance: null, override: true } // light content → dark icons

    const cs = window.getComputedStyle(el)

    // 2) Solid background colour.
    const bg = parseCssColor(cs.backgroundColor)
    if (bg) return { luminance: relativeLuminance(bg), override: null }

    // 3) Gradient background (linear/radial/conic) — average its stops.
    const gl = gradientLuminance(cs.backgroundImage)
    if (gl != null) return { luminance: gl, override: null }

    el = el.parentElement
    steps += 1
  }
  return { luminance: null, override: null }
}

/**
 * Read the average brightness behind a bar and return the icon decision (true =
 * dark icons). Falls back to the theme when nothing legible shows through.
 */
function readIconsDark({ rows, current }) {
  if (pageStopsBelowBars(navigator.userAgent)) return false
  const width = window.innerWidth || document.documentElement.clientWidth || 360

  const lums = []
  let overrideVotes = 0
  let overrideSum = 0
  for (const colFrac of SAMPLE_COLS) {
    const x = Math.round(width * colFrac)
    for (const y of rows()) {
      const { luminance, override } = sampleAt(x, y)
      if (override != null) {
        overrideVotes += 1
        overrideSum += override ? 1 : 0
      } else if (luminance != null) {
        lums.push(luminance)
      }
    }
  }

  // An explicit override on the majority of samples wins outright — that's the
  // author telling us what's under it (banner image, video, …).
  if (overrideVotes > 0 && overrideVotes >= lums.length) {
    return overrideSum * 2 >= overrideVotes
  }

  if (!lums.length) {
    // Nothing readable showed through — use the theme's own brightness.
    return !themeIsDark()
  }

  const avg = lums.reduce((sum, l) => sum + l, 0) / lums.length
  return decideIconsDark(avg, current)
}

// Set ONLY the bars' icon appearance and never a background. We use
// @capacitor/core's built-in SystemBars plugin (which just flips
// WindowInsetsControllerCompat.setAppearanceLight…Bars) rather than
// the legacy @capacitor/status-bar plugin: that plugin's Android class calls
// the Window APIs Android 15 deprecated for edge-to-edge
// (setStatusBarColor / getStatusBarColor / setSystemUiVisibility /
// FLAG_TRANSLUCENT_STATUS), and their mere presence in the DEX is what
// trips the Play Console "deprecated APIs for edge-to-edge" warning — so it
// must stay out of the build entirely. Nor do we use
// @capacitor-community/safe-area's setSystemBarsStyle, because that one
// *also* paints the window decor view solid white/black — which shows
// through the transparent (edge-to-edge) status bar and kills the
// transparency. SafeArea stays responsible only for bridging the bar insets
// into env(safe-area-*). Each bar is named, or the phone's own light or dark
// setting keeps deciding the bottom one: dark buttons on our Night page.
// Light = dark icons (for a light page); Dark = light icons.
function commit(entry, iconsDark) {
  entry.current = iconsDark
  const style = iconsDark ? SystemBarsStyle.Light : SystemBarsStyle.Dark
  SystemBars.setStyle({ style, bar: entry.bar }).catch(() => {})
}

/**
 * Evaluate the backdrop of each bar and, if its decision changed, hold it for
 * the settle window before committing — so transient backgrounds and scroll
 * wobble don't flip the icons. An evaluation that agrees with the live state
 * cancels any pending flip.
 */
function evaluate() {
  for (const entry of BARS) {
    const next = readIconsDark(entry)
    if (next === entry.current) {
      clearTimeout(entry.timer)
      entry.pending = null
    } else if (next !== entry.pending) {
      entry.pending = next
      clearTimeout(entry.timer)
      entry.timer = setTimeout(() => {
        entry.pending = null
        commit(entry, next)
      }, SETTLE_MS)
    }
  }
}

/** rAF-throttled scroll/resize entry point — at most one evaluation per frame. */
function scheduleEvaluate() {
  if (rafScheduled) return
  rafScheduled = true
  window.requestAnimationFrame(() => {
    rafScheduled = false
    evaluate()
  })
}

/**
 * Start the adaptive system-bar manager. No-ops on the web and off the native
 * platform, and is safe to call more than once.
 */
export function initAdaptiveStatusBar() {
  if (initialized) return
  if (!isNativePlatform()) return
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  initialized = true

  // First paint: commit immediately (no settle) so the icons are right before
  // the first scroll.
  for (const entry of BARS) commit(entry, readIconsDark(entry))

  // Re-sample as content moves behind the bar.
  window.addEventListener('scroll', scheduleEvaluate, { passive: true })
  window.addEventListener('resize', scheduleEvaluate, { passive: true })
  // Route changes / layout shifts (header reveal-hide, theme switch, modals)
  // change what's under the bar without a scroll — re-evaluate on DOM mutations,
  // coalesced through the same rAF gate.
  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(scheduleEvaluate)
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['class', 'data-statusbar', 'style'],
      childList: true,
      subtree: true,
    })
  }
}

// Test seam: lets the unit test reset module state between cases. Not used by
// the app.
export function __resetAdaptiveStatusBarForTest() {
  initialized = false
  rafScheduled = false
  for (const entry of BARS) {
    clearTimeout(entry.timer)
    Object.assign(entry, { current: null, pending: null, timer: null })
  }
}
