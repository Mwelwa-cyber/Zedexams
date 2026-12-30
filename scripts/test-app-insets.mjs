/**
 * test-app-insets.mjs — in the Android app the page runs under the phone's
 * clock and its three buttons. jsdom draws nothing, so the rules that keep our
 * words and buttons out of those two strips are held here, as text:
 *
 *   - the learner column, the app-wide strips, the paper bars and the studio's
 *     pinned bar each leave the room at the top, once;
 *   - every window that sits on the bottom edge leaves it at the bottom.
 *
 * On the website both insets are 0, so none of this moves anything there.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const plain = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

const learner = plain(read('src/shared/styles/learnerTheme.css'))
const index = plain(read('src/index.css'))

assert.match(learner, /:root \{ --lhx-safe-top: env\(safe-area-inset-top, 0px\); \}/)
for (const own of ['12px', '22px']) {
  assert.ok(learner.includes(`calc(${own} + var(--lhx-safe-top))`), `.lhx-page starts ${own} below the clock`)
}
assert.match(learner, /\.lhx-topbar \{[^}]*top: var\(--lhx-safe-top\)/, 'Home’s bar sticks below the clock')
assert.match(learner, /\.lhx-note-top ~ \.lhx-page[^{]*\{ --lhx-safe-top: 0px; \}/, 'the note bar has already left the room')

assert.match(learner, /\.lhx-page::after \{[^}]*position: fixed; bottom: 0;[^}]*height: env\(safe-area-inset-bottom, 0px\); background: var\(--lhx-bg\);/, 'no words are read through the phone’s buttons')

assert.match(index, /\.app-notices > :first-child \{ border-top: var\(--notice-top\)/)
assert.match(index, /html\[data-teacher-mobile-header\] \.app-notices \{ --notice-top: 0px; \}/)
assert.match(index, /\.sheet-safe::after \{[^}]*height: env\(safe-area-inset-bottom, 0px\)/)
const app = read('src/app/App.jsx')
const strips = app.slice(app.indexOf('<div className="app-notices">'), app.indexOf('<OfflineIndicator />'))
for (const strip of ['MaintenanceBanner', 'AnnouncementBanner', 'AndroidUpdateBanner', 'SubscriptionStatusBanner']) {
  assert.ok(strips.includes(`<${strip} />`), `${strip} is inside .app-notices, so it clears the clock`)
}

assert.match(read('src/features/papers/pages/PastPaperViewer.jsx'), /className="safe-top sticky top-0[^"]*zs-paper-bar"/)
assert.match(read('src/features/papers/pages/PastPaperPractice.jsx'), /fixed top-0[^"]*pt-\[calc\(6px\+env\(safe-area-inset-top,0px\)\)\]/)
assert.match(plain(read('src/shared/styles/assessmentStudio.css')), /\.studio-v2 \{ --sv-stack-top: env\(safe-area-inset-top, 0px\); \}/)

// Full-screen windows and full-height side panels: the title and Close clear the
// clock, and the last line clears the phone's buttons.
/** Every declaration written for exactly this selector, at any screen size. */
const rules = (path, selector) => plain(read(path)).split(/[{}]/)
  .flatMap((part, i, all) => (part.split(',').some((one) => one.trim() === selector) ? [all[i + 1]] : [])).join(' ')
assert.match(read('src/features/papers/components/PaperReaderOverlay.jsx'), /papers-reader-topbar[^"]*pt-\[calc\(12px\+env\(safe-area-inset-top,0px\)\)\]/)
for (const panel of ['src/features/classTimetable/components/WorkspaceDrawer.jsx', 'src/features/assessmentStudio/components/QuestionBankPanel.jsx']) {
  assert.match(read(panel), /(sm|md):pt-\[calc\(12px\+env\(safe-area-inset-top,0px\)\)\]/, `${panel}: the title on a tablet`)
  assert.match(read(panel), /overflow-y-auto[^"]*pb-\[calc\(\d+px\+env\(safe-area-inset-bottom,0px\)\)\]/, `${panel}: its last button`)
}
const zedphonics = 'src/features/zedphonics/zedphonics.css'
const dashboard = 'src/shared/styles/dashboardV2.css'
const search = 'src/features/teacherShell/styles/teacherSearch.css'
for (const [path, selector, ...sides] of [
  [zedphonics, '.zph-desk-large', 'top', 'bottom', 'left', 'right'],
  [zedphonics, '.zph-desk-bar', 'top'],
  [zedphonics, '.zph-desk .zph-desk-note', 'bottom'],
  ['src/shared/styles/lessonStudio.css', '.lpw-sheet', 'top', 'bottom'],
  ['src/features/assessmentStudio/styles/paperPages.css', '.pp-preview.pp-fullscreen', 'top', 'bottom', 'left', 'right'],
  // Held sideways, the phone's buttons and its camera hole are at the sides.
  [dashboard, '.tdv2m-header', 'top', 'left', 'right'],
  [dashboard, '.tdv2m-drawer', 'top', 'bottom', 'left'],
  ['src/shared/components/studioGuide.css', '.studio-guide__panel', 'top', 'bottom', 'left', 'right'],
  [search, '.tsearch-panel', 'left', 'right'],
]) {
  for (const side of sides) assert.ok(rules(path, selector).includes(`safe-area-inset-${side}`), `${selector} leaves room at the ${side}`)
}
assert.match(read('src/features/notifications/components/NotificationCenter.jsx'), /fixed inset-0[^`]*pr-\[env\(safe-area-inset-right,0px\)\]/)

// ── Windows on the bottom edge ────────────────────────────────────────────
// One that floats 16px above the edge. Shrink only.
const NOT_YET = new Set([
  'src/shared/components/OnboardingOverlay.jsx',
])
const files = readdirSync(join(ROOT, 'src'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.jsx$/.test(entry.name) && !/\.(spec|test)\./.test(entry.name))
  .map((entry) => relative(ROOT, join(entry.parentPath ?? entry.path, entry.name)).replace(/\\/g, '/'))
const missing = []
let windows = 0
for (const file of files) {
  const source = read(file)
  const onTheEdge = /["'`][^"'`\n]*\bfixed inset-0[^"'`\n]*\bitems-end\b/.test(source)
  if (!onTheEdge) continue
  windows += 1
  const clears = /sheet-safe|safe-area-inset-bottom/.test(source)
  if (!clears && !NOT_YET.has(file)) missing.push(file)
  if (clears && NOT_YET.has(file)) missing.push(`${file} (fixed: take it off the list)`)
}
assert.ok(windows >= 12, `the search still finds the bottom windows (${windows})`)
assert.deepEqual(missing, [], 'a window on the bottom edge needs `sheet-safe` on its panel, or its last button is under the phone’s own buttons')

// The strips lie over the page, never over the full-screen quiz.
const zIndex = (css, name) => Number(new RegExp(`\\.${name} \\{[^}]*z-index: (\\d+)`).exec(css)?.[1])
assert.ok(zIndex(read('src/features/papers/quiz/paperQuiz.css'), 'pq-runner') > zIndex(index, 'app-notices'), 'a notice must not hide the quiz’s Leave button')

console.log(`app insets: ok (${windows} bottom windows)`)
