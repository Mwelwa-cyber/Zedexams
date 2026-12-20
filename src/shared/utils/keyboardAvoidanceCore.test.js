/* Plain-node tests for keyboardAvoidanceCore (npm run test:keyboard-avoidance). */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  isBarSized,
  isKeyboardLikelyOpen,
  isTypingTarget,
  scrollDeltaToReveal,
  visibleBand,
  REVEAL_MARGIN_PX,
} from './keyboardAvoidanceCore.js'

/* ── which elements open the keyboard ──────────────────────────────────── */

assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text' }), true, 'a text box opens the keyboard')
assert.equal(isTypingTarget({ tagName: 'input' }), true, 'an <input> with no type is a text box')
for (const type of ['email', 'number', 'tel', 'password', 'search', 'url']) {
  assert.equal(isTypingTarget({ tagName: 'INPUT', type }), true, `${type} opens the keyboard`)
}
assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true, 'a written answer box opens the keyboard')
assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true, 'the rich editor opens the keyboard')
for (const type of ['checkbox', 'radio', 'button', 'submit', 'range', 'file']) {
  assert.equal(isTypingTarget({ tagName: 'INPUT', type }), false, `${type} opens no keyboard`)
}
assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text', readOnly: true }), false, 'a read-only box opens no keyboard')
assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text', disabled: true }), false, 'a disabled box opens no keyboard')
assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false, 'a button opens no keyboard')
assert.equal(isTypingTarget(null), false, 'nothing focused')

/* ── is the keyboard up ────────────────────────────────────────────────── */

assert.equal(isKeyboardLikelyOpen({ baseHeight: 760, viewportHeight: 420 }), true, 'a 340px shrink is a keyboard')
assert.equal(isKeyboardLikelyOpen({ baseHeight: 760, viewportHeight: 704 }), false,
  'the address bar coming back (~56px) is not a keyboard')
assert.equal(isKeyboardLikelyOpen({ baseHeight: 760, viewportHeight: 760 }), false, 'no shrink, no keyboard')
assert.equal(isKeyboardLikelyOpen({ baseHeight: 0, viewportHeight: 400 }), false, 'no base reading yet')
assert.equal(isKeyboardLikelyOpen({ baseHeight: NaN, viewportHeight: 400 }), false, 'a bad reading is not a keyboard')

/* ── the strip the box can be seen in ──────────────────────────────────── */

assert.deepEqual(visibleBand({ viewportTop: 0, viewportHeight: 400 }), { top: 0, bottom: 400 },
  'with no bars the strip is the whole viewport')
assert.deepEqual(visibleBand({ viewportTop: 0, viewportHeight: 400, topCover: 56, bottomCover: 64 }), { top: 56, bottom: 336 },
  'a sticky header and a bottom bar both come off the strip')
assert.deepEqual(visibleBand({ viewportTop: 120, viewportHeight: 400 }), { top: 120, bottom: 520 },
  'a panned visual viewport (iPhone) moves the strip with it')
assert.deepEqual(visibleBand({ viewportTop: 0, viewportHeight: 400, bottomCover: 390 }), { top: 0, bottom: 200 },
  'a cover is capped at half the screen, so the strip never vanishes')

/* ── how far to scroll ─────────────────────────────────────────────────── */

const band = { top: 0, bottom: 400 }
assert.equal(scrollDeltaToReveal({ top: 100, bottom: 140 }, band), 0, 'a box already in view is left alone')
assert.equal(scrollDeltaToReveal({ top: 500, bottom: 540 }, band), 540 - (400 - REVEAL_MARGIN_PX),
  'a box under the keyboard is scrolled up to just above it')
assert.equal(scrollDeltaToReveal({ top: 370, bottom: 410 }, band), 410 - (400 - REVEAL_MARGIN_PX),
  'a box half under the keyboard comes fully clear')
assert.equal(scrollDeltaToReveal({ top: -60, bottom: -20 }, band), -60 - REVEAL_MARGIN_PX,
  'a box above the top is scrolled back down into view')
assert.equal(scrollDeltaToReveal({ top: 300, bottom: 340 }, { top: 0, bottom: 336 }), 340 - (336 - REVEAL_MARGIN_PX),
  'a box hidden only by a fixed bottom bar is still moved clear of it')
assert.equal(scrollDeltaToReveal({ top: 100, bottom: 900 }, band), 0,
  'a tall answer box whose top shows is left where the typing starts')
assert.equal(scrollDeltaToReveal({ top: 500, bottom: 1300 }, band), 500 - REVEAL_MARGIN_PX,
  'a tall box below the keyboard is lined up by its top')
assert.equal(scrollDeltaToReveal({ top: 'x', bottom: 1 }, band), 0, 'a bad rect never scrolls')
assert.equal(scrollDeltaToReveal({ top: 10, bottom: 20 }, { top: 0, bottom: 20 }), 0, 'a strip too thin to aim at never scrolls')

/* ── bars, not full-screen layers ──────────────────────────────────────── */

assert.equal(isBarSized(64, 420), true, 'a tab bar is a bar')
assert.equal(isBarSized(420, 420), false, 'a modal backdrop is not a bar')
assert.equal(isBarSized(0, 420), false, 'an empty layer is not a bar')

/* ── the wiring that makes the core run ────────────────────────────────── */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

const viewport = read('index.html').match(/<meta name="viewport" content="([^"]+)"/)
assert.ok(viewport, 'index.html has a viewport meta')
assert.match(viewport[1], /viewport-fit=cover/, 'viewport-fit=cover stays: the Android safe-area plugin reads it')
assert.match(viewport[1], /interactive-widget=resizes-content/,
  'Android Chrome shrinks the page for the keyboard, as the app WebView does')

const main = read('src/main.jsx')
assert.match(main, /import \{ initKeyboardAvoidance \} from '\.\/utils\/keyboardAvoidance'/, 'main.jsx imports the wiring')
assert.match(main, /^initKeyboardAvoidance\(\)$/m, 'main.jsx starts it')

const css = read('src/index.css')
for (const sel of ['.lhx-nav', '.tdv2m-dockbar', '.zx-hide-on-keyboard']) {
  assert.ok(css.includes(`html.zx-kb-open ${sel}`), `${sel} steps aside while the keyboard is up`)
}
assert.match(css, /@media \(max-width: 999\.98px\)\s*\{\s*html\.zx-kb-open/,
  'the hiding is phone/tablet-width only, so the learner sidebar on a computer never hides')

console.log('✓ keyboard avoidance: typing boxes stay above the phone keyboard')
