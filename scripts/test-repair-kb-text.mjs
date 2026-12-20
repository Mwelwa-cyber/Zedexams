// Rules behind scripts/repair-kb-text.mjs. Run: node scripts/test-repair-kb-text.mjs
import assert from 'node:assert'
import { repairValue, planDocRepair } from './repair-kb-text.mjs'

let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok — ${name}`) }

test('repairs strings nested in arrays and maps', () => {
  const doc = {
    topic: '3.1 Conversation',
    outcomes: ['diÛerent places', 'Add fractions'],
    subtopics: [{ name: 'Directions', outcomes: ['station?Ó ÒWhere'] }],
  }
  const update = planDocRepair(doc)
  assert.deepStrictEqual(Object.keys(update).sort(), ['outcomes', 'subtopics'])
  assert.deepStrictEqual(update.outcomes, ['different places', 'Add fractions'])
  assert.strictEqual(update.subtopics[0].outcomes[0], 'station?” “Where')
})

test('a clean document plans no write', () => {
  assert.deepStrictEqual(planDocRepair({ topic: 'Fractions', outcomes: ['Add fractions'], grade: 'G6' }), {})
})

test('unchanged values keep their identity; non-plain objects pass through', () => {
  const arr = ['clean']
  assert.strictEqual(repairValue(arr), arr)
  class Ts { constructor () { this.s = 'Û' } }
  const ts = new Ts()
  assert.strictEqual(repairValue(ts), ts)
  assert.strictEqual(repairValue(42), 42)
  assert.strictEqual(repairValue(null), null)
})

test('a real capital in a French heading is not rewritten', () => {
  assert.deepStrictEqual(planDocRepair({ topic: 'ÎLE DE FRANCE' }), {})
})

console.log(`\n${passed} passed`)
