// node src/features/notes/reader/proportionCore.test.js
import assert from 'node:assert/strict'
import {
  checkTypedNumber, fillTemplate, formatNumber, graphGeometry, labValues, matchNumberHint,
  parseTypedNumber, proportionValue, ruleLine, ticks, withUnit,
} from './proportionCore.js'
import { studyBlockSchema } from '../lib/studySchema.js'

let passed = 0
const test = (name, fn) => {
  try { fn(); passed += 1 } catch (err) { console.error(`✗ ${name}`); throw err }
}

const direct = { type: 'proportionlab', mode: 'direct', k: 12, x: { label: 'Packets', values: [3, 1, 2, 2, 0, 6] }, y: { label: 'Cost', prefix: 'K ', money: true } }
const inverse = { type: 'proportionlab', mode: 'inverse', k: 6000, x: { label: 'Chickens', values: [100, 200, 300, 400, 500, 600] }, y: { label: 'Days', unit: 'days' } }

test('direct multiplies, inverse divides', () => {
  assert.equal(proportionValue('direct', 12, 3), 36)
  assert.equal(proportionValue('inverse', 6000, 300), 20)
  assert.ok(Number.isNaN(proportionValue('inverse', 6000, 0)))
})

test('numbers print the way the books print them', () => {
  assert.equal(formatNumber(6000), '6 000')
  assert.equal(formatNumber(840), '840')
  assert.equal(formatNumber(12000), '12 000')
  assert.equal(formatNumber(11.5, { money: true }), '11.50')
  assert.equal(formatNumber(11.5), '11.5')
  assert.equal(formatNumber(10 / 3), '3.33')
  assert.equal(formatNumber(-2), '−2')
  assert.equal(withUnit(36, direct.y), 'K 36')
  assert.equal(withUnit(15, inverse.y), '15 days')
})

test('slider values are clean, sorted and positive', () => {
  assert.deepEqual(labValues(direct), [1, 2, 3, 6])
})

test('the check line shows the constant', () => {
  assert.equal(ruleLine(direct, 3), '36 ÷ 3 = 12')
  assert.equal(ruleLine(inverse, 300), '300 × 20 = 6 000')
  assert.equal(fillTemplate('{x} packets cost K {y}.', { x: 3, y: 36, k: 12 }, direct), '3 packets cost K 36.')
})

test('graph: direct line starts at the origin, inverse curve never reaches an axis', () => {
  const g = graphGeometry(direct)
  assert.match(g.path, new RegExp(`^M${g.sx(0)},${g.sy(0)} L`))
  assert.equal(g.points.length, 4)
  assert.ok(g.yTicks[g.yTicks.length - 1] >= 72)
  const h = graphGeometry(inverse)
  assert.equal(h.path.split('L').length, 49)
  assert.ok(!h.path.startsWith(`M${h.sx(0)},`))
  for (const p of h.points) assert.equal(p.x * p.y, 6000)
  assert.deepEqual(ticks(72, 5), [0, 20, 40, 60, 80])
})

test('typed numbers: K, spaces, commas, units', () => {
  assert.equal(parseTypedNumber('K144'), 144)
  assert.equal(parseTypedNumber('k 144'), 144)
  assert.equal(parseTypedNumber('1 350'), 1350)
  assert.equal(parseTypedNumber('1,350'), 1350)
  assert.equal(parseTypedNumber('15 days'), 15)
  assert.equal(parseTypedNumber('11.50'), 11.5)
  assert.equal(parseTypedNumber('50%'), 50)
  assert.equal(parseTypedNumber('12.5 %'), 12.5)
  assert.ok(Number.isNaN(parseTypedNumber('')))
  assert.ok(Number.isNaN(parseTypedNumber('abc')))
  assert.equal(checkTypedNumber({ value: 11.5 }, 'K11.50').result, 'exact')
  assert.equal(checkTypedNumber({ value: 15 }, '16').result, 'wrong')
  assert.equal(checkTypedNumber({ value: 15 }, '  ').result, 'empty')
  assert.equal(matchNumberHint([{ value: 60, text: 'You multiplied.' }], 60), 'You multiplied.')
  assert.equal(matchNumberHint([{ value: 60, text: 'x' }], 61), '')
})

test('schema accepts the explorer and a typed-number try-it', () => {
  assert.equal(studyBlockSchema.safeParse({ ...direct, x: { ...direct.x, values: [1, 2, 3, 6] } }).success, true)
  assert.equal(studyBlockSchema.safeParse(direct).success, false)
  assert.equal(studyBlockSchema.safeParse({ ...direct, mode: 'sideways' }).success, false)
  assert.equal(studyBlockSchema.safeParse({ type: 'tryit', q: 'How much?', number: { value: 36, prefix: 'K ' }, numberHints: [{ value: 3, text: 'x' }] }).success, true)
})

console.log(`proportionCore: ${passed} passed`)
