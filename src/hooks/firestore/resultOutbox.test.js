// Plain-node tests for the result outbox (no Firebase, injectable storage).
// Run: node src/hooks/firestore/resultOutbox.test.js
import assert from 'node:assert/strict'
import {
  addToOutbox, removeFromOutbox, noteOutboxFailure, listOutbox,
  trackResultSync, resultSyncState, whenResultSynced, settleWithin,
  _resetResultSyncRegistry, OUTBOX_RETRY_LIMIT,
} from './resultOutbox.js'

let failures = 0
async function check(name, fn) {
  try { await fn(); console.log(`  ok  ${name}`) }
  catch (e) { failures++; console.error(`  FAIL ${name}\n       ${e.stack || e.message}`) }
}

function memoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: (k) => { m.delete(k) },
    _map: m,
  }
}

const payload = { userId: 'u1', quizId: 'q1', score: 3, totalMarks: 5, percentage: 60, answers: { a: 1 } }

await check('a result stays in the outbox until it is removed', () => {
  const storage = memoryStorage()
  addToOutbox('u1', 'r1', payload, { nowMs: 1000, storage })
  const list = listOutbox('u1', { storage })
  assert.equal(list.length, 1)
  assert.equal(list[0].resultId, 'r1')
  assert.deepEqual(list[0].payload, payload)
  assert.equal(list[0].savedAtMs, 1000)
  assert.equal(list[0].attempts, 0)
  removeFromOutbox('u1', 'r1', { storage })
  assert.equal(listOutbox('u1', { storage }).length, 0)
  assert.equal(storage._map.size, 0, 'an empty outbox leaves no key behind')
})

await check('outboxes are per learner', () => {
  const storage = memoryStorage()
  addToOutbox('u1', 'r1', payload, { storage })
  addToOutbox('u2', 'r2', { ...payload, userId: 'u2' }, { storage })
  assert.deepEqual(listOutbox('u1', { storage }).map((e) => e.resultId), ['r1'])
  assert.deepEqual(listOutbox('u2', { storage }).map((e) => e.resultId), ['r2'])
})

await check('oldest result first', () => {
  const storage = memoryStorage()
  addToOutbox('u1', 'late', payload, { nowMs: 2000, storage })
  addToOutbox('u1', 'early', payload, { nowMs: 1000, storage })
  assert.deepEqual(listOutbox('u1', { storage }).map((e) => e.resultId), ['early', 'late'])
})

await check('failures are counted and kept, never dropped', () => {
  const storage = memoryStorage()
  addToOutbox('u1', 'r1', payload, { storage })
  for (let i = 0; i < OUTBOX_RETRY_LIMIT + 2; i++) noteOutboxFailure('u1', 'r1', 'permission-denied', { storage })
  const [entry] = listOutbox('u1', { storage })
  assert.equal(entry.attempts, OUTBOX_RETRY_LIMIT + 2)
  assert.equal(entry.lastError, 'permission-denied')
})

await check('corrupt or missing storage never throws', () => {
  const storage = memoryStorage()
  storage.setItem('zedexams:resultOutbox:v1:u1', '{not json')
  assert.deepEqual(listOutbox('u1', { storage }), [])
  const throwing = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('quota') }, removeItem() {} }
  assert.equal(addToOutbox('u1', 'r1', payload, { storage: throwing }), false)
  assert.deepEqual(listOutbox('u1', { storage: throwing }), [])
  assert.equal(addToOutbox('', 'r1', payload, { storage }), false, 'no learner, no entry')
})

await check('settleWithin returns the value when it is quick', async () => {
  const v = await settleWithin(Promise.resolve('done'), 50, 'late')
  assert.equal(v, 'done')
})

await check('settleWithin returns the fallback when it is slow', async () => {
  const slow = new Promise((r) => setTimeout(() => r('done'), 200))
  const v = await settleWithin(slow, 20, 'late')
  assert.equal(v, 'late')
})

await check('settleWithin passes a quick refusal through', async () => {
  const err = Object.assign(new Error('no'), { code: 'permission-denied' })
  await assert.rejects(settleWithin(Promise.reject(err), 50, 'late'), /no/)
})

await check('the sync registry follows a write to synced or failed', async () => {
  _resetResultSyncRegistry()
  assert.equal(resultSyncState('r1'), 'unknown')
  assert.equal(whenResultSynced('r1'), null)
  let ack
  trackResultSync('r1', new Promise((r) => { ack = r }))
  assert.equal(resultSyncState('r1'), 'pending')
  ack()
  assert.equal(await whenResultSynced('r1'), true)
  assert.equal(resultSyncState('r1'), 'synced')

  trackResultSync('r2', Promise.reject(new Error('refused')))
  assert.equal(await whenResultSynced('r2'), false)
  assert.equal(resultSyncState('r2'), 'failed')
})

if (failures) {
  console.error(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nresultOutbox: all passed')
