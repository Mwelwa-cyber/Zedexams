/**
 * The sums behind the Zedphonics screens: fitting and turning the page, sliding
 * a finger under a word, the alphabet run and what is kept on the device.
 *
 * Run: npm run test:zedphonics-screens
 */
import assert from 'node:assert/strict'
import { fitStage, moveIn, spotIn, stageTransform } from './stageFitCore.js'
import { freshSlide, partAt, partNow, slideStep, slideTo, slideUp, wordSize } from './slideCore.js'
import { freshRead, mostOff, readShare, readStep, readTo, readUp, wordAt } from './sentenceCore.js'
import { ALL_LETTERS, openLetter, openSound, slideLetter, soundDone } from './alphabetCore.js'
import { ALPHABET } from './zedphonicsContent.js'
import { TRACE_LETTERS } from './traceLetters.js'
import { freshTrace, pathPoints, roomOf, spotAt, traceStep, traceStrokes, traceTo, tracedOf } from './traceCore.js'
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

// ── Tracing: the mark follows the finger, and only along the letter ────────
const round = ([x, y]) => [Math.round(x), Math.round(y)]
assert.deepEqual(pathPoints('M4 8H10V20L0 0'), [[4, 8], [10, 8], [10, 20], [0, 0]])
// An arc is on the side its two flags say: o goes left first, then back up on the right.
const o = pathPoints(TRACE_LETTERS.o.strokes[0])
assert.deepEqual([o[24], o[72]].map(round), [[0, 75], [50, 75]])

/** A finger that goes along every stroke, `off` to one side of it, in jumps of `by`. */
function finger(strokes, { off = 0, by = 9 } = {}) {
  return strokes.map((s) => {
    const way = []
    for (let at = 0; ; at = Math.min(s.length, at + by)) {
      const p = spotAt(s, at)
      const side = (p.turn + 90) * Math.PI / 180
      way.push([p.x + Math.cos(side) * off, p.y + Math.sin(side) * off])
      if (at >= s.length) return way
    }
  })
}
const follow = (state, way, strokes, room) => way.reduce((t, p, i) => traceTo(t, way[Math.max(0, i - 1)], p, strokes, room), state)

for (const [name, shape] of Object.entries(TRACE_LETTERS)) {
  const strokes = traceStrokes(shape)
  const room = roomOf(shape)
  for (const off of [0, 14, -14]) {
    for (const by of [3, 25]) {
      // Lifted between strokes, and never lifted at all.
      const ways = finger(strokes, { off, by })
      assert.equal(ways.reduce((t, w) => follow(t, w, strokes, room), freshTrace()).done, true, `${name}: a finger ${off} off, by ${by}, does not trace it`)
      assert.equal(follow(freshTrace(), ways.flat(), strokes, room).done, true, `${name}: not in one go, ${off} off, by ${by}`)
    }
  }
  // Each stroke waits its turn: a finger on a later one, or at the end, moves nothing.
  const ways = finger(strokes)
  const [x, y] = ways[0][0]
  for (const way of [...ways.slice(1), [ways[0].at(-1)]]) {
    if (Math.hypot(way[0][0] - x, way[0][1] - y) > 1) assert.deepEqual(traceTo(freshTrace(), way[0], way[0], strokes, room), freshTrace(), `${name}: starts away from number 1`)
  }
  // Lifted halfway, it waits there, and does not go on by itself.
  if (strokes[0].length > 100) {
    const half = follow(freshTrace(), ways[0].slice(0, Math.ceil(ways[0].length / 2)), strokes, room)
    assert.ok(half.begun && !half.done && half.stroke === 0 && half.at > 20, `${name}: no way in`)
    const held = follow(half, Array(50).fill(ways[0][Math.ceil(ways[0].length / 2) - 1]), strokes, room)
    assert.ok(held.at - half.at < 2, `${name}: traces itself`)
    const back = traceTo({ ...half, on: false }, [-500, -500], [-500, -500], strokes, room)
    assert.deepEqual([back.at, back.on], [half.at, false], `${name}: loses its place`)
    const rest = ways[0].slice(Math.ceil(ways[0].length / 2) - 1)
    const whole = [rest, ...ways.slice(1)].reduce((t, w) => follow(t, w, strokes, room), { ...half, on: false })
    assert.equal(whole.done, true, `${name}: cannot carry on from where it was left`)
  }
  // The arrow key goes all the way too, a little at a time.
  let k = freshTrace()
  let presses = 0
  while (!k.done && presses < 80) { const was = tracedOf(k, strokes); k = traceStep(k, strokes); presses += 1; assert.ok(tracedOf(k, strokes) >= was) }
  assert.ok(k.done && tracedOf(k, strokes) === 100, `${name}: the arrow key does not finish it`)
}
// Around, up and down again, without lifting: the first stroke ends at number 2.
for (const name of ['a', 'd', 'g', 'q', 'u']) {
  const [one, two] = traceStrokes(TRACE_LETTERS[name])
  assert.deepEqual(round(one.points.at(-1)), round(two.points[0]), `${name}: does not go up to number 2`)
}
{
  // A straight scribble from number 1 to the end of d does not trace it.
  const strokes = traceStrokes(TRACE_LETTERS.d)
  const cut = traceTo(freshTrace(), strokes[0].points[0], strokes[1].points.at(-1), strokes, roomOf(TRACE_LETTERS.d))
  assert.ok(!cut.done && cut.stroke === 0 && cut.at < 60)
}

// Words are drawn as large as they fit, and always fit.
for (const [w, h] of [[596, 378], [300, 320], [380, 330]]) {
  for (const word of ['it', 'sat', 'mat']) {
    const size = wordSize([...word], w, h)
    assert.ok(size >= 40 && size * 1.2 + 76 <= h + 1, `${word} is too tall for ${w}x${h}`)
  }
}

// Four parts, two of them two letters: launch, on the smallest phone's fast slide.
assert.ok(wordSize(['l', 'au', 'n', 'ch'], 282, 348) * (0.6 + 1.16 + 0.6 + 1.1) + 56 + 4 * 20 + 3 * 12 <= 283)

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

// ── Sliding under a sentence ───────────────────────────────────────────────
const line = { marks: [{ l: 26, r: 126 }, { l: 146, r: 346 }, { l: 366, r: 446 }, { l: 466, r: 666 }], wide: 400 }
assert.equal(mostOff(666, 400), 292)
assert.equal(mostOff(300, 400), 0, 'a line that fits does not move')
assert.deepEqual([26, 110, 146, 660].map((at) => wordAt(at, line.marks)), [0, 1, 1, 4])
const start = { off: 0, knob: 26 }
let r = readTo(freshRead(), 60, start, line)
assert.deepEqual([r.at, r.off, r.done], [146, 60, false], 'the marker stays under the finger while the line moves')
r = readTo(freshRead(), 390, start, line)
assert.deepEqual([r.at, r.done], [346, false], 'a jump moves on by one word only')
r = readUp(r, line)
assert.deepEqual([r.off, r.at, r.held], [292, 366, false], 'the word to read next glides to the front')
for (let dx = 10; dx <= 380; dx += 10) r = readTo(dx === 10 ? freshRead() : r, dx, start, line)
assert.deepEqual([r.done, r.at, r.off], [true, 666, 292], 'one slide across the screen reads the whole line')
assert.equal(readTo(r, 0, start, line), r, 'a finished sentence stays finished')
assert.deepEqual(line.marks.map((_, i) => readShare({ at: 246 }, i, line.marks)), [1, 0.5, 0, 0])
r = freshRead()
for (const want of [146, 366, 466]) { r = readStep(r, 1, line); assert.equal(r.at, want) }
assert.equal(readStep(r, -1, line).at, 366)
assert.equal(readStep(r, 1, line).done, true)

console.log('zedphonics screens: all assertions passed')
