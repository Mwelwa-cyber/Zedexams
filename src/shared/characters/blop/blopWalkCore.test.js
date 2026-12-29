/** Blop's walk along the table, frame by frame. Run: npm run test:blop-walk */
import assert from 'node:assert/strict'
import { planSteps, planWalk, walkLayers } from './blopWalkCore.js'
import { BLOP_LOOKS } from './blopMovesCore.js'

const FRAME = 1 / 60
let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }
const numbers = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number)
const layers = walkLayers(BLOP_LOOKS.photo.colours).flat()

// From a small phone photo to a tablet held upright, in units of the picture.
for (const far of [90, 300, 733, 1166, 1800]) {
  const walk = planWalk(far)
  const frames = Array.from({ length: Math.ceil(walk.length / FRAME) + 1 }, (_, i) => Math.min(walk.length, i * FRAME))

  test(`${far}: the feet take turns and both arrive`, () => {
    const steps = planSteps(far)
    assert.ok(steps.length >= 2)
    steps.forEach((s, i) => { assert.ok(s.to > s.from); if (i) assert.notEqual(s.foot, steps[i - 1].foot) })
    for (const foot of [0, 1]) assert.equal(walk.footAt(foot, walk.length).x, far)
    assert.ok(Math.abs(walk.leftToGo(walk.length)) < 1e-9)
    assert.ok(walk.leftToGo(0) > 0.99)
  })

  test(`${far}: one foot is always on the table, and a foot that is down never slides`, () => {
    let before = null
    for (const t of frames) {
      const feet = [0, 1].map((foot) => walk.footAt(foot, t))
      assert.ok(feet.some((f) => f.lift < 0.15), `both are up at ${t.toFixed(2)}s`)
      if (before) feet.forEach((f, i) => { if (f.u < 0 && before[i].u < 0) assert.equal(f.x, before[i].x) })
      before = feet
    }
  })

  test(`${far}: it only ever comes closer, without a jump`, () => {
    let before = 1
    for (const t of frames) {
      const left = walk.leftToGo(t)
      assert.ok(left <= before + 1e-9 && (before - left) * far < 30, `at ${t.toFixed(2)}s`)
      before = left
    }
  })

  test(`${far}: every frame draws a whole Blop, bag and all`, () => {
    for (const t of frames) {
      const shapes = walk.shapes(t)
      for (const name of [...layers.map((l) => l.shape), 'strap', 'bag', 'whole']) {
        assert.equal(typeof shapes[name], 'string', name)
        assert.ok(!/NaN|Infinity|undefined/.test(shapes[name]), `${name} at ${t.toFixed(2)}s`)
      }
      for (const must of ['legL', 'legR', 'armL', 'armR', 'body', 'eyeL', 'eyeR', 'mouth']) assert.ok(shapes[must], must)
      const body = numbers(shapes.body)
      for (let i = 0; i < body.length; i += 2) assert.ok(body[i] > 100 && body[i] < 820, `the body reaches ${body[i]}`)
    }
  })
}

test('it is painted in the colours of the drawn Blop it takes over from', () => {
  const { a, d, b, h, ink, brow } = BLOP_LOOKS.photo.colours
  const used = new Set(layers.flatMap((l) => [l.fill, l.stroke]))
  for (const colour of [a, d, b, h, ink, brow]) assert.ok(used.has(colour), colour)
  assert.ok(![...used].includes(undefined) || layers.every((l) => l.fill))
})

console.log(`\n${passed} passed`)
