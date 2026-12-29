/** What a tap on Blop does. Run: npm run test:blop-taps */
import assert from 'node:assert/strict'
import { createTaps } from './blopTapsCore.js'
import { BLOP_TAPS } from './blopMovesCore.js'

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }

test('taps take turns: a wave, a jump, a giggle, and round again', () => {
  const taps = createTaps()
  const seen = [0, 5000, 10_000, 15_000].map((at) => taps.tap(at, null))
  assert.deepEqual(seen, [
    { move: 'hi', sound: 'pop' }, { move: 'jump', sound: 'hop' }, { move: 'giggle', sound: 'giggle' }, { move: 'hi', sound: 'pop' },
  ])
  for (const { move } of seen) assert.ok(BLOP_TAPS[move])
})

test('a tap while it is moving answers with a pop and never cuts the move short', () => {
  const taps = createTaps()
  taps.tap(0, null)
  assert.deepEqual(taps.tap(400, 'hi'), { sound: 'pop' })
  assert.deepEqual(taps.tap(800, 'giggle'), {}, 'no pop over its giggle')
  assert.deepEqual(taps.tap(900, 'walk'), { sound: 'pop' })
  assert.equal(taps.afterwards(), null)
})

test('a tap during the greeting is kept for when it has finished', () => {
  const taps = createTaps()
  assert.deepEqual(taps.tap(0, 'greeting'), { sound: 'pop' })
  taps.tap(500, 'greeting')
  assert.deepEqual(taps.afterwards(), { move: 'hi', sound: 'pop' })
  assert.equal(taps.afterwards(), null)
  assert.equal(taps.tap(9000, null).move, 'jump')
})

test('someone who keeps tapping gets one long laugh', () => {
  const taps = createTaps()
  taps.tap(0, null)
  for (const at of [200, 400, 600, 800]) taps.tap(at, 'hi')
  assert.deepEqual(taps.afterwards(), { move: 'laugh', sound: 'laugh' })
  assert.deepEqual(taps.tap(1000, 'laugh'), {})
  assert.equal(taps.tap(4000, null).move, 'jump', 'and then it takes turns again')
})

test('five slow taps are not the same as five quick ones', () => {
  const taps = createTaps()
  const moves = [0, 1000, 2000, 3000, 4000].map((at) => taps.tap(at, null).move)
  assert.ok(!moves.includes('laugh'))
})

test('it forgets what was asked for when it has to go', () => {
  const taps = createTaps()
  taps.tap(0, 'greeting')
  taps.forget()
  assert.equal(taps.afterwards(), null)
})

console.log(`\n${passed} passed`)
