/**
 * Guards the service worker's precache exclusions
 * (scripts/lib/swPrecacheIgnores.mjs). Workbox matches globIgnores with
 * minimatch over paths relative to dist/; node's matchesGlob agrees with it on
 * every pattern shape used here, without a dependency on a transitive package.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { matchesGlob } from 'node:path'
import { PRECACHE_GLOB_IGNORES } from './lib/swPrecacheIgnores.mjs'

const ignored = (path) => PRECACHE_GLOB_IGNORES.some((g) => matchesGlob(path, g))

// KaTeX fallback formats are never requested by a woff2-capable engine.
assert.ok(ignored('assets/KaTeX_Main-Regular-Dr94JaBh.woff'))
assert.ok(ignored('assets/KaTeX_AMS-Regular-DRggAlZN.ttf'))
// ...but the woff2 face IS what renders maths, and must stay precached so a
// note or quiz opened offline does not draw formulas in a fallback font.
assert.equal(ignored('assets/KaTeX_Main-Regular-B22Nviop.woff2'), false)

assert.ok(ignored('password-reset-logo.png'))
// The app draws the small WebP logos; the PNG ones are 60 KB each and only for
// emails, pushes and very old browsers.
assert.ok(ignored('zedexams-logo.png') && ignored('zedexams-logo-light.png'))
assert.equal(ignored('zedexams-logo.webp'), false)
assert.ok(ignored('images/icons/icon-512.png') && ignored('images/icons/icon-maskable-512.png'))
assert.equal(ignored('images/icons/icon-192.png'), false, 'the tab picture works offline')
assert.ok(ignored('assets/posthog-vendor-Ab12Cd34.js'))
assert.ok(ignored('studio/06-generate.js'))
assert.equal(ignored('studio/lesson.css'), false, 'a printed or previewed plan is drawn with it')

// Lazy heavy chunks stay out.
assert.ok(ignored('assets/pdfjs-CaaTTNDc.js'))
assert.ok(ignored('assets/docx-vendor-abc.js'))
assert.ok(ignored('assets/pdf-vendor-4aI8i2js.js'))
assert.ok(ignored('notes/heart.png'))
assert.ok(ignored('studio/vendor/html-docx.js'))

// Teacher and admin screens are worked out from the build: test-sw-staff-files.mjs.
for (const chunk of ['assets/seedImport-BpmIOUCr.js', 'assets/Zedphonics-B1OjMJsW.js', 'assets/heldNotes-BMZU9Hgz.js',
  'assets/puffPlayer-DmY0gNEh.js', 'assets/Zedphonics-B25C64B0.css', 'assets/andika-latin-700-normal-CEI3Ihzt.woff2']) {
  assert.ok(ignored(chunk), `${chunk} should not be precached`)
}
// Every Teacher's Guide file is covered, so a new one cannot slip in by its name.
for (const file of readdirSync(new URL('../src/features/notes/guides/data', import.meta.url))) {
  const chunk = `assets/${file.replace(/\.\w+$/, '')}-Ab12Cd34.js`
  assert.ok(ignored(chunk), `${chunk} should not be precached`)
}
// ...but nothing a learner opens may be caught by those patterns.
for (const learnerChunk of ['assets/QuizRunnerV2-Dbh04bFH.js', 'assets/QuizResultsV2-abc.js',
  'assets/LearnerNotesReader-abc.js', 'assets/mathRender-abc.js', 'assets/mathNotation-abc.js', 'assets/firebase-firestore-BNbWpG_J.js']) {
  assert.equal(ignored(learnerChunk), false, `${learnerChunk} must stay precached`)
}

// The shell must never be excluded — an SW with no index.html in its
// precache cannot answer an offline navigation at all.
for (const shell of ['index.html', 'assets/index-B1OjMJsW.js', 'assets/index-B25C64B0.css',
  'assets/react-vendor-CEI3Ihzt.js', 'manifest.webmanifest']) {
  assert.equal(ignored(shell), false, `${shell} must stay precached`)
}

// vite.config.js must actually hand this list to workbox.
const config = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
assert.match(config, /globIgnores:\s*PRECACHE_GLOB_IGNORES/)

console.log('sw-precache-ignores: all assertions passed')
