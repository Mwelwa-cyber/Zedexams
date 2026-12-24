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
assert.equal(ignored('zedexams-logo.png'), false)

// Lazy heavy chunks stay out.
assert.ok(ignored('assets/pdfjs-CaaTTNDc.js'))
assert.ok(ignored('assets/docx-vendor-abc.js'))
assert.ok(ignored('assets/pdf-vendor-4aI8i2js.js'))
assert.ok(ignored('notes/heart.png'))
assert.ok(ignored('studio/vendor/html-docx.js'))

// Teacher- and admin-only screens stay out of every learner's install.
for (const chunk of ['assets/seedImport-BpmIOUCr.js', 'assets/TeacherNotesGuides-CqeM9RUi.js',
  'assets/AssessmentStudio-CutEGS9t.js', 'assets/LessonPlanStudio-Bk7PiHtM.js',
  'assets/ClassTimetableStudio-D2hHGrll.js', 'assets/Zedphonics-B1OjMJsW.js',
  'assets/eng_a-DEMeeVAI.js', 'assets/math_a-CmxPLoAE.js', 'assets/sci_b-DrVQZT1E.js', 'assets/soc_0-CyNOfXf5.js',
  'assets/heldNotes-BMZU9Hgz.js', 'assets/QuizPreview-Dw3K3OVB.js', 'assets/noteQuizToPdf-BgYFRxNQ.js',
  'assets/SyllabiLibrary-DollgHEY.js',
  'assets/Zedphonics-B25C64B0.css', 'assets/andika-latin-700-normal-CEI3Ihzt.woff2']) {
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
