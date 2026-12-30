/** The one-day reminder from the end of a guided lesson. Run: npm run test:once-reminder */
import assert from 'node:assert/strict'
import { onceAt, onceIsDue } from './onceReminder.js'

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }

test('a reminder is for later today or tomorrow, in Zambian time, and for its owner', () => {
  const now = new Date('2026-12-31T21:30:00Z') // 23:30 on the 31st in Lusaka
  assert.deepEqual(onceAt({ day: 'today', time: '23:45' }, now), { day: '2026-12-31', minute: 1425 })
  assert.equal(onceAt({ day: 'today', time: '16:00' }, now), null)
  assert.deepEqual(onceAt({ day: 'tomorrow', time: '16:00' }, now), { day: '2027-01-01', minute: 960 })
  assert.equal(onceAt({ day: 'tomorrow', time: '' }, now), null)
  const once = { uid: 'u1', day: '2027-01-01', minute: 960 }
  assert.equal(onceIsDue(once, 'u1', new Date('2027-01-01T13:59:00Z')), false)
  assert.equal(onceIsDue(once, 'u1', new Date('2027-01-01T18:00:00Z')), true)
  assert.equal(onceIsDue(once, 'u2', new Date('2027-01-01T18:00:00Z')), false)
  assert.equal(onceIsDue(once, 'u1', new Date('2027-01-02T18:00:00Z')), false)
  assert.equal(onceIsDue(null, 'u1', now), false)
})

console.log(`\n${passed} passed`)
