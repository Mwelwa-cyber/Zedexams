/** Zing's moves in quizzes and past papers, frame by frame. Run: npm run test:zing-friend */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { FigureDrawings, FigureMove } from '../drawnFigureCore.js'
import { ZING_HOLDS } from './zingHolds.js'
import { ZING_ACTS, ZING_COLOURS, heldAt, shadowOf, swingArm } from './zingMovesCore.js'

const drawings = new FigureDrawings(JSON.parse(fs.readFileSync(new URL('./zingDrawings.json', import.meta.url), 'utf8')))
const FRAME = 1 / 60
let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }
// The moves that carry on from the sad face, for whoever has just answered it.
const AFTER_SAD = ['glad', 'bye']
const coords = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number)

for (const [name, act] of Object.entries(ZING_ACTS)) {
  const figure = new FigureMove(drawings, act)
  const frames = Array.from({ length: Math.ceil(figure.length / FRAME) + 1 }, (_, i) => Math.min(figure.length, i * FRAME))

  test(`${name}: every frame is whole, and stays near its box`, () => {
    for (const t of frames) {
      const pose = figure.pose(t)
      const shapes = figure.shapes(pose)
      const { cx, cy, rx } = shadowOf(pose)
      for (const d of [...Object.values(shapes), ...heldAt(act, pose, t), `${cx} ${cy} ${rx}`]) {
        assert.ok(!/NaN|Infinity|undefined/.test(d), `at ${t.toFixed(2)}s`)
      }
      for (const v of coords(shapes.ink)) assert.ok(v >= -130 && v <= 940, `the outline reaches ${v} at ${t.toFixed(2)}s`)
    }
  })

  test(`${name}: flows from one picture to the next`, () => {
    let before = null
    for (const t of frames) {
      const { outline } = figure.pose(t)
      if (before) {
        const furthest = Math.max(...outline.map((p, j) => Math.hypot(p[0] - before[j][0], p[1] - before[j][1])))
        assert.ok(furthest < 90, `a point moves ${furthest.toFixed(0)} units at ${t.toFixed(2)}s`)
      }
      before = outline
    }
  })

  test(`${name}: starts as the still picture that stands in for it`, () => {
    const start = AFTER_SAD.includes(name)
      ? new FigureMove(drawings, ZING_ACTS.sad).pose(ZING_ACTS.sad.loopFrom).outline
      : new FigureMove(drawings, ZING_ACTS.right).pose(0).outline
    figure.pose(0).outline.forEach((p, j) => assert.ok(Math.hypot(p[0] - start[j][0], p[1] - start[j][1]) < 1))
    for (const place of heldAt(act, figure.pose(0), 0)) assert.match(place, /scale\(0\)$/)
  })
}

test('what it holds is drawn, and is in its hand by the middle of the move', () => {
  assert.deepEqual(Object.keys(ZING_ACTS).filter((n) => ZING_ACTS[n].holds), ['again', 'timed'])
  for (const act of [ZING_ACTS.again, ZING_ACTS.timed]) {
    for (const [part] of act.holds) assert.ok(ZING_HOLDS[part])
    for (const place of heldAt(act, new FigureMove(drawings, act).pose(0.7), 0.7)) assert.doesNotMatch(place, /scale\(0\)/)
  }
})

test('sad: goes round without a jump, and its mouth turns down', () => {
  const sad = new FigureMove(drawings, ZING_ACTS.sad)
  const [from, to] = [sad.pose(ZING_ACTS.sad.loopFrom), sad.pose(sad.length)].map((pose) => sad.shapes(pose))
  for (const part of Object.keys(from)) {
    const [a, b] = [coords(from[part]), coords(to[part])]
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 6, `${part} jumps ${Math.abs(v - b[i]).toFixed(1)} units`))
  }
  const middleBelowCorners = (act, t) => {
    const f = new FigureMove(drawings, act)
    const at = coords(f.shapes(f.pose(t)).mo)
    const points = at.flatMap((v, i) => (i % 2 ? [] : [[v, at[i + 1]]]))
    const xs = points.map(([x]) => x)
    const [left, right] = [Math.min(...xs), Math.max(...xs)]
    const near = (x) => {
      const ys = points.filter(([px]) => Math.abs(px - x) < (right - left) / 6).map(([, y]) => y)
      return ys.reduce((sum, y) => sum + y, 0) / ys.length
    }
    return near((left + right) / 2) - (near(left) + near(right)) / 2
  }
  assert.ok(middleBelowCorners(ZING_ACTS.right, 0) > 0, 'a smile')
  assert.ok(middleBelowCorners(ZING_ACTS.sad, 3) < 0, 'a frown')
})

test('its teeth are drawn, and Blop’s drawings stay without any', () => {
  assert.ok(ZING_COLOURS.teeth)
  const shapes = (raw) => { const f = new FigureMove(raw, ZING_ACTS.right); return f.shapes(f.pose(0.3)) }
  assert.ok(shapes(drawings).me)
  const blop = new FigureDrawings(JSON.parse(fs.readFileSync(new URL('../blop/blopDrawings.json', import.meta.url), 'utf8')))
  const still = new FigureMove(blop, { plan: [[0, 0, 0], [1, 1, 0]] })
  assert.equal('me' in still.shapes(still.pose(0.3)), false)
})

test('waving hello swings the raised arm whole, and only that arm', () => {
  const figure = new FigureMove(drawings, ZING_ACTS.wave)
  const pose = figure.pose(1)
  const shapes = figure.shapes(pose)
  assert.equal(swingArm(shapes, pose, 0), shapes)
  const swung = swingArm(shapes, pose, 0.4)
  const points = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])
  const [before, after] = [points(shapes.ink), points(swung.ink)]
  assert.equal(before.length, after.length)
  const moved = before.map(([x, y], i) => Math.hypot(after[i][0] - x, after[i][1] - y))
  const share = moved.filter((d) => d > 0.5).length / moved.length
  assert.ok(share > 0.03 && share < 0.35, `${share} of the outline moved`)
  // It turns, and is not pulled apart: neighbours on the outline stay neighbours.
  for (let i = 1; i < before.length; i++) {
    const gap = (p) => Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
    assert.ok(gap(after) < gap(before) * 1.9 + 6, `point ${i}: ${gap(before)} became ${gap(after)}`)
  }
  assert.equal(ZING_ACTS.wave.swing(0), 0)
  assert.equal(ZING_ACTS.wave.swing(2.4), 0)
})

test('while it speaks its mouth follows the words, in every pose it can stand in', () => {
  for (const act of ['ready', 'right', 'again', 'wave']) {
    const figure = new FigureMove(drawings, ZING_ACTS[act])
    const shut = figure.shapes(figure.pose(0.9, { share: 1, wide: 1, open: 0, nod: 0, lean: 0, brow: 0, feeler: 0 }))
    const open = figure.shapes(figure.pose(0.9, { share: 1, wide: 1, open: 1, nod: 0, lean: 0, brow: 0, feeler: 0 }))
    assert.notEqual(shut.mm, open.mm, act)
    assert.doesNotMatch(open.mm + open.ink, /NaN|undefined/, act)
  }
})

test('the still pictures are there', () => {
  for (const name of ['start', 'right', 'again', 'timed', 'sad']) {
    const { size } = fs.statSync(new URL(`../../../../public/images/characters/friends/zing-${name}.webp`, import.meta.url))
    assert.ok(size > 1000 && size < 13_000, `zing-${name} is ${size} bytes`)
  }
})

console.log(`\n${passed} passed`)
