/** Blop's moves, played through the real drawings. Run: npm run test:blop-friend */
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { FigureDrawings, FigureMove, mean, track } from '../drawnFigureCore.js'
import { BLOP_LOOKS, BLOP_TAPS, bagAt } from './blopMovesCore.js'

const file = new URL('./blopDrawings.json', import.meta.url)
const drawings = new FigureDrawings(JSON.parse(readFileSync(file, 'utf8')))
const FRAME = 1 / 60
// Below the canvas and above it: nothing of Blop may be cut off by its box.
const BOX = { min: -10, max: 930 }

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }

const pathNumbers = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number)
const centre = (figure, t) => mean(figure.pose(t).outline.slice(0, drawings.bodySize))

for (const [look, { move, colours }] of Object.entries(BLOP_LOOKS)) {
  const figure = new FigureMove(drawings, move)
  const frames = Array.from({ length: Math.ceil(figure.length / FRAME) + 1 }, (_, i) => Math.min(figure.length, i * FRAME))

  test(`${look}: every frame draws every shape, inside the box`, () => {
    for (const t of frames) {
      const shapes = figure.shapes(figure.pose(t))
      for (const [name, d] of Object.entries(shapes)) {
        assert.ok(!/NaN|Infinity|undefined/.test(d), `${name} at ${t.toFixed(2)}s`)
      }
      assert.ok(shapes.ink && shapes.a && shapes.eLo && shapes.eRo && shapes.mo, `something is missing at ${t.toFixed(2)}s`)
      for (const v of pathNumbers(shapes.ink)) assert.ok(v >= BOX.min && v <= BOX.max, `outline reaches ${v} at ${t.toFixed(2)}s`)
    }
  })

  test(`${look}: flows, with no jump from one frame to the next`, () => {
    let before = null
    for (const t of frames) {
      const { outline } = figure.pose(t)
      if (before) {
        const furthest = Math.max(...outline.map((p, j) => Math.hypot(p[0] - before[j][0], p[1] - before[j][1])))
        assert.ok(furthest < 60, `a point moves ${furthest.toFixed(0)} units at ${t.toFixed(2)}s`)
      }
      before = outline
    }
  })

  test(`${look}: a short move, that starts and ends standing in the same place`, () => {
    assert.ok(figure.length <= 3)
    const [a, b] = [centre(figure, 0), centre(figure, figure.length)]
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 30)
  })

  test(`${look}: really waves`, () => {
    const hand = frames.map((t) => figure.pose(t).outline[178])
    const highest = Math.min(...hand.map((p) => p[1]))
    assert.ok(hand[0][1] - highest > 100, `the hand rises ${(hand[0][1] - highest).toFixed(0)} units`)
  })

  test(`${look}: the bag stays at Blop's side`, () => {
    for (const t of frames) {
      const { strap, bag } = bagAt(figure, t)
      assert.ok(!/NaN/.test(strap + bag))
      const [x, y] = pathNumbers(bag)
      assert.ok(x > 200 && x < 500 && y > 450 && y < 800, `the bag is at ${x}, ${y}`)
    }
  })

  test(`${look}: has every colour it is drawn with`, () => {
    for (const c of ['a', 'd', 'b', 'h', 'ink', 'brow', 'white', 'pupil', 'mouth', 'tongue']) assert.match(colours[c], /^#[0-9a-f]{3,6}$/)
  })
}

for (const [name, move] of Object.entries(BLOP_TAPS)) {
  const figure = new FigureMove(drawings, move)
  const frames = Array.from({ length: Math.ceil(figure.length / FRAME) + 1 }, (_, i) => Math.min(figure.length, i * FRAME))

  test(`tapped, ${name}: every frame draws every shape, near its box`, () => {
    for (const t of frames) {
      const shapes = figure.shapes(figure.pose(t))
      const { strap, bag } = bagAt(figure, t)
      for (const d of [...Object.values(shapes), strap, bag]) assert.ok(!/NaN|Infinity|undefined/.test(d), `at ${t.toFixed(2)}s`)
      for (const v of pathNumbers(shapes.ink)) assert.ok(v >= -140 && v <= 960, `outline reaches ${v} at ${t.toFixed(2)}s`)
    }
  })

  test(`tapped, ${name}: flows, and starts and ends as the greeting ended`, () => {
    let before = null
    for (const t of frames) {
      const { outline } = figure.pose(t)
      if (before) {
        const furthest = Math.max(...outline.map((p, j) => Math.hypot(p[0] - before[j][0], p[1] - before[j][1])))
        assert.ok(furthest < 90, `a point moves ${furthest.toFixed(0)} units at ${t.toFixed(2)}s`)
      }
      before = outline
    }
    for (const { move: greeting } of Object.values(BLOP_LOOKS)) {
      const standing = new FigureMove(drawings, greeting)
      const rest = standing.pose(standing.length).outline
      for (const t of [0, figure.length]) {
        figure.pose(t).outline.forEach((p, j) => assert.ok(Math.hypot(p[0] - rest[j][0], p[1] - rest[j][1]) < 1, `at ${t}s`))
      }
    }
  })
}

test('it laughs with its eyes shut', () => {
  for (const name of ['giggle', 'laugh']) {
    const figure = new FigureMove(drawings, BLOP_TAPS[name])
    const eyes = (t) => figure.shapes(figure.pose(t)).eLk
    assert.ok(eyes(0))
    assert.equal(eyes(figure.length / 2), '')
    assert.ok(eyes(figure.length))
  }
})

test('the still pictures are there, and everything stays small', () => {
  const kb = (n) => n / 1024
  for (const name of ['blop-photo', 'blop-page']) {
    const size = kb(statSync(new URL(`../../../../public/images/characters/friends/${name}.webp`, import.meta.url)).size)
    assert.ok(size < 16, `${name}.webp is ${size.toFixed(1)} KB`)
  }
  assert.ok(kb(gzipSync(readFileSync(file)).length) < 40)
})

test('track eases between its entries and holds at both ends', () => {
  const line = [[1, 0], [2, 10]]
  assert.deepEqual([track(line, 0), track(line, 1.5), track(line, 9), track(null, 1)], [0, 5, 10, 0])
})

console.log(`\n${passed} passed`)
