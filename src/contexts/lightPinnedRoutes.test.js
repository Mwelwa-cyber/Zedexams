/**
 * Always-light sign-in / sign-up pages, and the show-password eye.
 *
 * Two bugs from 2026-12-15, both on the sign-up page of a phone in dark mode:
 *
 *  1. The page followed the OS to Midnight, the `bg-white` card was remapped
 *     dark, and the fixed navy headings ("Create account", "Learner",
 *     "Teacher") stayed navy — 1.15:1. Owner's call: these pages stay light.
 *     The list lives in lightPinnedRoutes.js and is mirrored in boot.js so the
 *     first paint is already light; this fails if the two drift.
 *
 *  2. The show-password eye vanished while typing: index.css lifts every
 *     focused input to `z-index: 1` (so its focus ring shows), which painted
 *     the white input over the eye button sitting inside it. The eye needs a
 *     higher z-index than the focused input.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import {
  LIGHT_PINNED_PATHS,
  isLightPinnedPath,
  isLightPinned,
  setLightPinned,
} from './lightPinnedRoutes.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const read = (p) => readFileSync(resolve(root, p), 'utf8')

/* ── the route list ───────────────────────────────────────────────────── */
for (const path of ['/login', '/register', '/auth/action', '/verify-email']) {
  assert.ok(isLightPinnedPath(path), `${path} should be pinned light`)
  assert.ok(isLightPinnedPath(path + '/'), `${path}/ should be pinned light`)
}
for (const path of ['/', '/papers', '/pricing', '/teacher', '/registers', '/login/extra', '', null]) {
  assert.equal(isLightPinnedPath(path), false, `${String(path)} must not be pinned`)
}

setLightPinned(true)
assert.equal(isLightPinned(), true)
setLightPinned(false)
assert.equal(isLightPinned(), false)

/* ── boot.js mirrors the list ─────────────────────────────────────────── */
const boot = read('public/boot.js')
const bootList = boot.match(/lightPinnedPage = \[([^\]]*)\]/)
assert.ok(bootList, 'boot.js no longer declares the always-light page list')
const bootPaths = [...bootList[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
assert.deepEqual(bootPaths, [...LIGHT_PINNED_PATHS], 'boot.js and lightPinnedRoutes.js list different pages')
assert.match(boot, /if \(lightPinnedPage && resolved === 'midnight'\) resolved = light;/,
  'boot.js no longer keeps the reading theme light on pinned pages')
assert.match(boot, /if \(lightPinnedPage && savedTeacher === 'night'\) savedTeacher = teacherIds\[0\];/,
  'boot.js no longer keeps the workspace theme off Night on pinned pages')
assert.match(boot, /var teacherIds = \['terracotta',/, "boot.js teacherIds no longer starts with the default 'terracotta'")

/* ── CSS opts the page out of browser darkening ───────────────────────── */
const css = read('src/index.css')
assert.match(css, /html\.light-pinned \{ color-scheme: only light; \}/,
  'index.css no longer declares `only light` for pinned pages')
assert.ok(
  css.indexOf('html.light-pinned {') > css.indexOf("html[data-theme='night'] { color-scheme: dark; }"),
  'the light-pinned rule must come after the dark color-scheme rules to win at equal specificity',
)

/* ── the App applicator uses the pin ──────────────────────────────────── */
const app = read('src/app/App.jsx')
assert.match(app, /setLightPinned\(lightPinned\)/, 'App.jsx no longer sets the light pin per route')

/* ── the show-password eye stays above the focused input ──────────────── */
// Focus raises links and buttons only. A raised field would cover the eye.
assert.match(css, /:where\(a, button, \[tabindex\]\):where\(:focus-visible\) \{\s*position: relative; z-index: 1;/,
  'the focus z-index rule moved — re-check the eye buttons against it')
assert.doesNotMatch(css, /(?:input|select|textarea):focus-visible[^{}]*\{[^}]*z-index/,
  'a focused field is raised again — it covers the icon or eye button inside it')
for (const file of ['src/features/auth/components/EyeButton.jsx', 'src/features/auth/pages/Login.jsx']) {
  const src = read(file)
  const eyes = [...src.matchAll(/className="([^"]*)"[^>]*\n?[^>]*aria-label=\{[^}]*'Show password'/g)]
  assert.ok(eyes.length >= 1, `${file}: could not find the show-password button`)
  for (const m of eyes) {
    assert.match(m[1], /\bz-\[[2-9]\]|\bz-(10|20|30)\b/,
      `${file}: the show-password button needs a z-index above the focused input (z-index: 1)`)
  }
}

console.log('light-pinned routes + password eye: ok')
