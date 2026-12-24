/**
 * Tests for the Visual Studio picture-cost aggregator (pure).
 */
import assert from 'node:assert'
import {
  estimateCost, serviceName, aggregateImageCosts,
} from '../src/features/visualStudio/lib/visualCostReportCore.js'

// estimateCost maps provider strings to a price; unknown → default.
assert.equal(estimateCost('recraft-v3'), 0.04)
assert.equal(estimateCost('gpt-image-2.5-flare'), 0.06)
assert.equal(estimateCost('openai'), 0.06)
assert.equal(estimateCost('nano-banana-pro'), 0.05)
assert.equal(estimateCost('kie'), 0.05)
assert.equal(estimateCost('mystery'), 0.04)
assert.equal(estimateCost(''), 0.04)

// Closed services are never listed as if they were still in use.
assert.equal(serviceName('openai'), 'OpenAI')
for (const old of ['recraft-v3', 'kie', 'nano-banana-pro', 'mystery', '']) {
  assert.equal(serviceName(old), 'Older services')
}

const now = Date.parse('2026-12-24T09:00:00Z')
const at = (iso) => ({ toMillis: () => Date.parse(iso) })
const agg = aggregateImageCosts([
  { uid: 'a', generator: 'recraft-v3', createdAt: at('2026-05-02T08:00:00Z') },
  { uid: 'a', generator: 'recraft-v3', createdAt: at('2026-06-02T08:00:00Z') },
  // 23:30 on 30 November in UTC is already 1 December in Lusaka.
  { uid: 'b', generator: 'openai', createdAt: at('2026-11-30T23:30:00Z') },
  { uid: 'b', provider: 'kie' }, // no date: counted in all, not in the month
  null, // tolerated
], now)
// 2*0.04 + 0.06 + 0.05 = 0.19
assert.deepEqual(agg.all, { count: 4, cost: 0.19 })
assert.deepEqual(agg.month, { count: 1, cost: 0.06 })
assert.equal(agg.since, Date.parse('2026-05-02T08:00:00Z'))
assert.deepEqual(agg.byService, [
  { service: 'Older services', count: 3, cost: 0.13 },
  { service: 'OpenAI', count: 1, cost: 0.06 },
])
assert.deepEqual(agg.byMaker.find((t) => t.uid === 'a'), { uid: 'a', count: 2, cost: 0.08 })
assert.deepEqual(agg.byMaker.find((t) => t.uid === 'b'), { uid: 'b', count: 2, cost: 0.11 })

// Empty input → zeroes, no throw.
const empty = aggregateImageCosts([])
assert.deepEqual(empty.all, { count: 0, cost: 0 })
assert.deepEqual(empty.byService, [])
assert.equal(empty.since, null)

console.log('✓ visual-cost tests passed')
