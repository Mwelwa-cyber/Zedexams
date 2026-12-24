import assert from 'node:assert/strict'
import { isBlindEmpty, seenOrThrow } from './liveRead.js'

const snap = (n, fromCache) => ({ empty: n === 0, docs: Array(n).fill({}), metadata: { fromCache } })

assert.equal(isBlindEmpty(snap(0, true)), true, 'empty from the device is not an answer')
assert.equal(isBlindEmpty(snap(0, false)), false, 'empty from the server is')
assert.equal(isBlindEmpty(snap(3, true)), false, 'rows from the device are still rows')
assert.equal(isBlindEmpty({ docs: [], metadata: { fromCache: true } }), true, 'works without snap.empty')
assert.equal(isBlindEmpty(undefined), false)
assert.throws(() => seenOrThrow(snap(0, true)))
const good = snap(0, false)
assert.equal(seenOrThrow(good), good)
console.log('liveRead: ok')
