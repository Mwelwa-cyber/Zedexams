/** Plain node tests for colourCore: `node src/features/notes/reader/colourCore.test.js`. */
import assert from 'node:assert/strict'
import { BROWN, COLOUR_NAMES, POTS, hexOf, kindOf, mixPots, oppositeOf, toneHex, toneKind, toneStrip, toneWords, wheelWords } from './colourCore.js'
import { coerceStudyBlocks, studyBlockSchema } from '../lib/studySchema.js'
import { newStudyBlock } from '../lib/studyBlocks.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`) }
const of = (kind) => COLOUR_NAMES.filter((n) => kindOf(n) === kind)

test('the wheel has 3 primary, 3 secondary and 6 tertiary colours', () => {
  assert.deepEqual(of('primary'), ['red', 'yellow', 'blue'])
  assert.deepEqual(of('secondary'), ['orange', 'green', 'purple'])
  assert.deepEqual(of('tertiary'), ['red-orange', 'yellow-orange', 'yellow-green', 'blue-green', 'blue-purple', 'red-purple'])
})

test('opposite colours, both ways round', () => {
  for (const [a, b] of [['red', 'green'], ['yellow', 'purple'], ['blue', 'orange'], ['red-orange', 'blue-green'], ['yellow-orange', 'blue-purple'], ['yellow-green', 'red-purple']]) {
    assert.equal(oppositeOf(a), b)
    assert.equal(oppositeOf(b), a)
  }
})

test('the words name the kind, the opposite and violet', () => {
  assert.equal(wheelWords('red'), 'Red is a primary colour. Its opposite is green.')
  assert.equal(wheelWords('blue-green'), 'Blue-green is a tertiary colour. Its opposite is red-orange.')
  assert.equal(wheelWords('purple'), 'Purple is a secondary colour. Violet is another name for purple. Its opposite is yellow.')
})

test('every pair of pots, in both orders', () => {
  const want = {
    'red+yellow': 'orange', 'yellow+blue': 'green', 'red+blue': 'purple',
    'red+orange': 'red-orange', 'yellow+orange': 'yellow-orange', 'yellow+green': 'yellow-green',
    'blue+green': 'blue-green', 'blue+purple': 'blue-purple', 'red+purple': 'red-purple',
    'red+green': 'brown', 'blue+orange': 'brown', 'yellow+purple': 'brown',
    'orange+green': 'muted', 'orange+purple': 'muted', 'green+purple': 'muted',
  }
  assert.equal(Object.keys(want).length, (POTS.length * (POTS.length - 1)) / 2)
  for (const [pair, result] of Object.entries(want)) {
    const [a, b] = pair.split('+')
    assert.equal(mixPots(a, b).result, result, pair)
    assert.equal(mixPots(b, a).result, result, `${pair} the other way`)
    assert.equal(mixPots(a, b).hex, mixPots(b, a).hex)
  }
  assert.equal(mixPots('red', 'red'), null)
  assert.equal(mixPots('red', 'grey'), null)
})

test('what the card says about a mixture', () => {
  assert.equal(mixPots('red', 'yellow').words, 'Red + yellow = orange, a secondary colour.')
  assert.equal(mixPots('red', 'orange').words, 'Red + orange = red-orange, a tertiary colour.')
  assert.equal(mixPots('red', 'green').hex, BROWN)
  assert.match(mixPots('red', 'green').words, /dull brown/)
  assert.match(mixPots('orange', 'green').words, /a dull, brownish green.*exam papers call this a tertiary colour too/)
})

test('tints get lighter, shades get darker', () => {
  const light = (hex) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0)
  for (const base of POTS) {
    const strip = toneStrip(base)
    assert.equal(strip.length, 9)
    assert.equal(strip[4].hex, hexOf(base))
    for (let i = 1; i < 9; i += 1) assert.ok(light(strip[i].hex) < light(strip[i - 1].hex), `${base} square ${i}`)
  }
  assert.equal(toneHex('blue', 9), toneHex('blue', 4))
  assert.deepEqual([2, 0, -1].map(toneKind), ['tint', 'pure', 'shade'])
})

test('what the card says when paint is added', () => {
  assert.equal(toneWords('blue', 1, 'white'), 'You added white: a tint of blue.')
  assert.equal(toneWords('blue', -1, 'black'), 'You added black: a shade of blue.')
  assert.equal(toneWords('blue', 1, 'black'), 'You added black: still a tint of blue.')
  assert.equal(toneWords('blue', -2, 'white'), 'You added white: still a shade of blue.')
  assert.match(toneWords('blue', 0, 'black'), /back at blue/)
  assert.match(toneWords('blue', 4, 'white', true), /as light as the strip goes/)
})

test('the block passes the note schema, and an instruction nobody could follow is dropped', () => {
  assert.ok(studyBlockSchema.safeParse(newStudyBlock('colourlab')).success)
  const card = (mode, want) => coerceStudyBlocks([{ type: 'colourlab', mode, asks: [{ q: 'Do it', want }] }]).length
  assert.equal(card('wheel', 'red'), 1)
  assert.equal(card('wheel', 'pink'), 0)
  assert.equal(card('mix', 'brown'), 1)
  assert.equal(card('mix', 'red'), 0)
  assert.equal(card('tone', 'shade'), 1)
  assert.equal(card('tone', 'orange'), 0)
  assert.equal(card('spin', 'red'), 0)
})

console.log(`\ncolourCore: ${passed} tests passed`)
