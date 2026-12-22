/**
 * The sums behind the Zedphonics screens: fitting and turning the page, sliding
 * a finger under a word, the alphabet run and what is kept on the device.
 *
 * Run: npm run test:zedphonics-screens
 */
import assert from 'node:assert/strict'
import { fitStage, moveIn, spotIn, stageTransform } from './stageFitCore.js'
import { freshSlide, partAt, partNow, slideStep, slideTo, slideUp, wordSize } from './slideCore.js'
import { ALL_LETTERS, openLetter, openSound, slideLetter, soundDone } from './alphabetCore.js'
import { ALPHABET } from './zedphonicsContent.js'
import { ZEDPHONICS_BASE, alphabetPath, lessonPath } from './paths.js'

// ── Fitting ────────────────────────────────────────────────────────────────
const near = (a, b, by = 2) => Math.abs(a - b) <= by
for (const [w, h, name] of [[390, 844, 'phone'], [360, 640, 'small phone'], [360, 560, 'small phone, browser bars'],
  [320, 480, 'tiny'], [820, 1180, 'tablet']]) {
  const up = fitStage(w, h)
  assert.equal(up.up, true, `${name} upright is turned`)
  // Turned, the layout is as wide as the phone is tall, and fills it exactly.
  assert.ok(near(up.w * up.k, h) && near(up.h * up.k, w), `${name}: does not fill the screen`)
  assert.match(stageTransform(up), /^translateX\(\d+px\) rotate\(90deg\) scale\(/)
  // Once the phone itself is turned nothing is turned again, and it looks the same.
  const side = fitStage(h, w)
  assert.equal(side.up, false, `${name} sideways is not turned twice`)
  assert.doesNotMatch(stageTransform(side), /rotate/)
  assert.deepEqual([side.w, side.h, side.k], [up.w, up.h, up.k], `${name}: differs between the two ways of holding it`)
  assert.ok(up.midH >= 320 && up.midW >= 380, `${name}: no room left in the middle`)
}
assert.ok(fitStage(1180, 820).k > 1, 'a tablet gets the same layout, larger')
const pc = fitStage(1366, 768, { mouse: true })
assert.deepEqual([pc.wide, pc.up, pc.k, stageTransform(pc)], [true, false, 1, 'none'])
assert.equal(fitStage(1366, 768, { mouse: true, rails: true }).midW, 1366 - 484)
assert.equal(fitStage(700, 1000, { mouse: true }).up, false, 'a tall computer window is not turned')
assert.ok(Number.isFinite(fitStage(0, 0).k))

// ── Touches along the turned axis ──────────────────────────────────────────
const box = { left: 100, top: 200, width: 50, height: 400 }
assert.deepEqual(spotIn({ clientX: 150, clientY: 200 }, box, true), { x: 0, y: 0 }) // top right of the phone = top left for the child
assert.deepEqual(spotIn({ clientX: 100, clientY: 600 }, box, true), { x: 1, y: 1 })
assert.deepEqual(spotIn({ clientX: 125, clientY: 300 }, box, false), { x: 0.5, y: 0.25 })
assert.deepEqual(moveIn(0, 20, { up: true, k: 2 }), { x: 10, y: -0 })
assert.deepEqual(moveIn(-20, 0, { up: true, k: 2 }), { x: 0, y: 10 })
assert.deepEqual(moveIn(20, 10, { up: false, k: 1 }), { x: 20, y: 10 })

// ── Sliding slowly: no sound is skipped ────────────────────────────────────
const slow = { parts: 3, fast: false }
let s = slideTo(freshSlide(), 0.2, slow)
assert.equal(partNow(s, 3), 0)
s = slideTo(s, 2.9, slow)
assert.equal(s.at, 1, 'a jump to the end moves on by one sound')
assert.equal(s.done, false)
s = slideUp(s, slow)
assert.equal(s.at, 1, 'the tortoise waits where it was left')
s = slideTo(slideTo(s, 2, slow), 2.95, slow)
assert.deepEqual([s.done, s.at, partNow(s, 3)], [true, 3, -1])
assert.equal(slideTo(s, 0, slow), s, 'a finished slide stays finished')
s = freshSlide()
for (let i = 0; i < 3; i += 1) s = slideStep(s, 1, slow)
assert.equal(s.done, true, 'the arrow keys read it too')

// ── Sliding fast: the whole word in one go ─────────────────────────────────
const fast = { parts: 3, fast: true }
assert.equal(slideTo(freshSlide(), 1, fast).done, false, 'a tap at the end is not reading')
let f = slideTo(slideTo(freshSlide(), 0.4, fast), 1, fast)
assert.equal(f.done, true)
f = slideUp(slideTo(freshSlide(), 0.6, fast), fast)
assert.equal(f.at, 0, 'lifted early, the hare goes back')
f = freshSlide()
for (let i = 0; i < 4; i += 1) f = slideStep(f, 1, fast)
assert.equal(f.done, true)

const marks = [{ l: 0, r: 100 }, { l: 112, r: 212 }]
assert.deepEqual([partAt(-5, marks), partAt(50, marks), partAt(106, marks), partAt(162, marks), partAt(999, marks)], [0, 0.5, 1, 1.5, 2])

// Words are drawn as large as they fit, and always fit.
for (const [w, h] of [[596, 378], [300, 320], [380, 330]]) {
  for (const word of ['it', 'sat', 'mat']) {
    const size = wordSize([...word], w, h)
    assert.ok(size >= 40 && size * 1.2 + 76 <= h + 1, `${word} is too tall for ${w}x${h}`)
  }
}

// ── The alphabet ───────────────────────────────────────────────────────────
let a = openLetter(0)
a = slideLetter(a, 1)
assert.equal(a.p, 0.35, 'a tap at the end only moves a little')
a = slideLetter(slideLetter(a, 0.7), 0.97)
assert.deepEqual([soundDone(a), a.p], [true, 1])
a = openSound(a, 1)
assert.deepEqual([a.p, soundDone(a)], [0, false], 'the second sound starts afresh')
assert.equal(openSound(a, 0).p, 1, 'the first stays done')
assert.equal(openLetter(99).i, ALL_LETTERS)
assert.equal(openLetter(-1).i, 0)
assert.equal(ALPHABET.length, ALL_LETTERS)

// ── Where it lives: under /admin until it opens to learners ────────────────────
for (const path of [ZEDPHONICS_BASE, alphabetPath(), lessonPath('t')]) assert.match(path, /^\/admin\/zedphonics/)

// ── What is kept on the device ─────────────────────────────────────────────
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
}
globalThis.window = { localStorage: globalThis.localStorage }
const { markDone, readDone } = await import('./progressStore.js')
assert.deepEqual(readDone('one'), [])
assert.deepEqual(markDone('one', 's'), ['s'])
assert.deepEqual(markDone('one', 's'), ['s'], 'once is enough')
assert.deepEqual(markDone('one', 'nope'), ['s'], 'only real sounds')
assert.deepEqual(markDone('one', 'a'), ['s', 'a'])
assert.deepEqual(readDone('two'), [], 'another account on the same phone starts fresh')
for (const key of store.keys()) store.set(key, '{broken')
assert.deepEqual(readDone('one'), [])

console.log('zedphonics screens: all assertions passed')
