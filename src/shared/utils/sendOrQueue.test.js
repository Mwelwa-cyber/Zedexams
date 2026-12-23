/** Run: node src/shared/utils/sendOrQueue.test.js */
import assert from 'node:assert/strict'
import { sendOrQueue } from './sendOrQueue.js'

assert.equal(await sendOrQueue(Promise.resolve('id'), { online: true }), 'sent')
await assert.rejects(sendOrQueue(Promise.reject(new Error('refused')), { online: true }), /refused/)

// Offline the write never settles: the person is told it is queued straight away.
const never = new Promise(() => {})
assert.equal(await sendOrQueue(never, { online: false }), 'queued')
// Online on a dead connection: queued after the wait.
assert.equal(await sendOrQueue(never, { online: true, waitMs: 10 }), 'queued')

// A refusal after 'queued' is reported, not thrown.
let refuse
const late = new Promise((_, reject) => { refuse = reject })
const seen = []
assert.equal(await sendOrQueue(late, { online: false, onLateError: (e) => seen.push(e.message) }), 'queued')
refuse(new Error('late'))
await new Promise((r) => setTimeout(r, 0))
assert.deepEqual(seen, ['late'])

console.log('sendOrQueue tests passed')
