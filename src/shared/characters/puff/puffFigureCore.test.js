/** Puff's moves in the notes, frame by frame. Run: npm run test:puff-friend */
import assert from 'node:assert/strict'
import { PLACES, PUFF_ACTS, actLength, placeAt } from './puffActsCore.js'
import { PROPS, puffBox, puffLayers, puffShapes } from './puffFigureCore.js'

const FRAME = 1 / 60
let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }
const numbers = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number)
const framesOf = (act) => Array.from({ length: Math.ceil(actLength(act) / FRAME) + 1 }, (_, i) => Math.min(actLength(act), i * FRAME))

for (const [name, act] of Object.entries(PUFF_ACTS)) {
  const layers = puffLayers(act)
  const frames = framesOf(act)

  test(`${name}: every place names every part`, () => {
    for (const [t, , place] of act.keys) {
      for (const part of PLACES) assert.ok(Number.isFinite(place[part]), `${part} at ${t}s`)
    }
  })

  test(`${name}: every frame draws a whole Puff`, () => {
    for (const t of frames) {
      const shapes = puffShapes(act, t)
      for (const { shape, prop, inside } of layers) {
        const drawn = prop ? shapes.props[prop] : shapes[shape]
        assert.equal(typeof drawn, 'string', `${shape ?? prop} at ${t.toFixed(2)}s`)
        assert.ok(!/NaN|Infinity|undefined/.test(drawn), `${shape ?? prop} at ${t.toFixed(2)}s: ${drawn}`)
        if (inside) assert.ok(shapes[inside], `${shape} needs ${inside} at ${t.toFixed(2)}s`)
        if (prop) assert.ok(PROPS[prop])
      }
      for (const must of ['legL', 'legR', 'tipL', 'tipR', 'body', 'eyeL', 'eyeR', 'browL', 'browR', 'mouth']) {
        assert.ok(shapes[must], `${must} at ${t.toFixed(2)}s`)
      }
    }
  })

  test(`${name}: two arms, never a third`, () => {
    for (const t of frames) {
      const shapes = puffShapes(act, t)
      const farHand = act.has.includes('book') || act.has.includes('card')
      const left = Number(Boolean(shapes.frontArm)) + Number(Boolean(shapes.armL))
      const right = Number(farHand) + Number(Boolean(shapes.armR))
      assert.deepEqual([left, right], [1, 1], `at ${t.toFixed(2)}s`)
    }
  })

  test(`${name}: flows, with no jump from one frame to the next`, () => {
    let before = null
    for (const t of frames) {
      const place = placeAt(act, t)
      if (before) {
        // The act may only switch arms where both draw the same one.
        for (const part of PLACES.filter((p) => !['fa', 'fin', 'U0', 'op', 'nar'].includes(p))) {
          assert.ok(Math.abs(place[part] - before[part]) < 45, `${part} jumps ${Math.abs(place[part] - before[part]).toFixed(0)} at ${t.toFixed(2)}s`)
        }
      }
      before = place
    }
  })

  test(`${name}: stands on its feet inside its box, and comes to rest`, () => {
    const [left, top, width, height] = puffBox(act).split(' ').map(Number)
    for (const t of frames) {
      const { body } = puffShapes(act, t)
      const n = numbers(body).map((v, i) => (i % 2 ? v : v + (act.shiftX ?? 0)))
      for (let i = 0; i < n.length; i += 2) {
        assert.ok(n[i] > left && n[i] < left + width && n[i + 1] > top && n[i + 1] < top + height, `at ${t.toFixed(2)}s`)
      }
    }
    assert.equal(act.keys.at(-1)[1], 0)
    assert.deepEqual(puffShapes(act, actLength(act)), puffShapes(act, actLength(act) + 5))
  })
}

test('it blinks, and its pupils stay inside its eyes', () => {
  const { check } = PUFF_ACTS
  assert.equal(puffShapes(check, check.blink + 0.09).pupilL, '')
  assert.ok(puffShapes(check, check.blink + 0.3).pupilL)
})

test('its hand is at its chin only while it thinks', () => {
  const { ponder } = PUFF_ACTS
  assert.ok(puffShapes(ponder, ponder.still).frontArm)
  assert.equal(puffShapes(ponder, ponder.still).finger, '')
  assert.equal(puffShapes(ponder, actLength(ponder)).frontArm, '')
  assert.ok(puffShapes(ponder, actLength(ponder)).finger)
})

test('the light bulb comes on after the finger goes up', () => {
  const { key } = PUFF_ACTS
  assert.match(puffShapes(key, 0).props.bulb, /scale\(0\)/)
  assert.match(puffShapes(key, actLength(key)).props.bulb, /scale\((0\.9\d|1(\.0\d)?)\)/)
})

console.log(`\n${passed} Puff checks passed`)
