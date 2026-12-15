/**
 * Media queries must ship in a form old Android WebViews can parse
 * ================================================================
 *
 * The bug this guards (reported on a small Android phone, 2026-12-15): the
 * landing page's "Your Grade 7 week" preview kept its desktop two-column grid
 * at 360px wide, so the Weekly position card covered the subject rows and cut
 * their names off. The CSS was right; the BUILD broke it. With no
 * `build.cssTarget`, Lightning CSS minifies `@media (max-width: 860px)` into
 * the range form `@media (width<=860px)`, which a WebView below Chrome 104
 * reads as `not all` — so every breakpoint on the site stopped applying.
 *
 * Three checks:
 *   1. vite.config.js wires `cssTarget` to CSS_BUILD_TARGET (unwiring it
 *      silently brings the bug back).
 *   2. CSS_BUILD_TARGET stays below range-syntax support (Chrome 104,
 *      Safari 16.4).
 *   3. The real stylesheet, minified by Lightning CSS with those targets, has
 *      no range-syntax media query — and, as a control that proves the check
 *      can fail, the same stylesheet aimed at Chrome 111 does.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform } from 'lightningcss'
import { CSS_BUILD_TARGET } from './lib/cssBuildTarget.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 'chrome80' / 'safari16.4' (Vite's esbuild-style strings) → Lightning CSS
// targets ({ chrome: 80 << 16 }), the same encoding Vite's convertTargets uses.
function toLightningTargets(list) {
  const targets = {}
  for (const entry of list) {
    const m = /^([a-z]+)(\d+)(?:\.(\d+))?$/.exec(entry)
    assert.ok(m, `unrecognised CSS target "${entry}"`)
    const [, browser, major, minor = '0'] = m
    targets[browser] = (Number(major) << 16) | (Number(minor) << 8)
  }
  return targets
}

function versionOf(list, browser) {
  const hit = list.find((t) => t.startsWith(browser))
  if (!hit) return null
  const [major, minor = '0'] = hit.slice(browser.length).split('.')
  return Number(major) + Number(minor) / 100
}

// 1. Wired into the build.
const viteConfig = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8')
assert.match(
  viteConfig,
  /import\s*\{\s*CSS_BUILD_TARGET\s*\}\s*from\s*'\.\/scripts\/lib\/cssBuildTarget\.mjs'/,
  'vite.config.js must import CSS_BUILD_TARGET',
)
assert.match(
  viteConfig,
  /cssTarget:\s*CSS_BUILD_TARGET\b/,
  'vite.config.js must set build.cssTarget to CSS_BUILD_TARGET',
)

// 2. Below range-syntax support.
const chrome = versionOf(CSS_BUILD_TARGET, 'chrome')
assert.ok(chrome !== null, 'CSS_BUILD_TARGET must name a Chrome version (Android WebView)')
assert.ok(chrome < 104, `Chrome target ${chrome} would emit range-syntax media queries (Chrome 104+)`)
const safari = versionOf(CSS_BUILD_TARGET, 'safari')
if (safari !== null) {
  assert.ok(safari < 16.04, `Safari target ${safari} would emit range-syntax media queries (Safari 16.4+)`)
}

// 3. The real stylesheet keeps its breakpoints parseable.
const RANGE_QUERY = /@media[^{]*\((?:min-|max-)?(?:width|height)\s*[<>]=?/
const cssPath = path.join(root, 'src', 'index.css')
const source = fs.readFileSync(cssPath)
const minify = (targets) =>
  transform({ filename: cssPath, code: source, minify: true, targets, errorRecovery: true })
    .code.toString()

const shipped = minify(toLightningTargets(CSS_BUILD_TARGET))
assert.ok(
  !RANGE_QUERY.test(shipped),
  `range-syntax media query in minified src/index.css: ${shipped.match(RANGE_QUERY)?.[0]}`,
)
assert.ok(
  shipped.includes('@media (max-width:860px)'),
  'the landing-page breakpoint (max-width: 860px) must survive minification',
)

const control = minify(toLightningTargets(['chrome111', 'safari16.4']))
assert.ok(
  RANGE_QUERY.test(control),
  'control: aimed at Chrome 111 the same stylesheet should produce range syntax — if not, this test no longer proves anything',
)

console.log('✓ css build target keeps media queries parseable on older Android WebViews')
