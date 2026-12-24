// node src/features/papers/quiz/lib/deviceRuns.test.js
import assert from 'node:assert/strict'

const map = new Map()
globalThis.window = {
  localStorage: {
    get length() { return map.size },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: (k) => { map.delete(k) },
  },
}
map.set('zedexams:anonId', 'anon-1')

const d = await import('./deviceRuns.js')
const { summarizeMyPapers, paperStatus } = await import('../../lib/papersListCore.js')
const { carryOnRuns } = await import('../../lib/carryOnCore.js')

// A visitor's half-done run shows on the Papers list without a database read.
d.writeRun('p1', null, { attemptId: null, mode: 'practice', answers: { q1: 0, q2: 3, q3: 1, q4: 2 } })
d.writeRun('p2', 'u1', { attemptId: null, mode: 'practice', answers: { q1: 0 } })
d.writeRun('p3', null, { attemptId: null, mode: 'practice', answers: {} })
const rows = d.devicePracticeRows(null)
assert.deepEqual(rows.map((r) => r.paperId), ['p1'], 'only this owner, only with answers')
const paper = { id: 'p1', quizId: 'z', quizStatus: 'attached', questionCount: 50 }
const record = d.withDeviceRuns(null, rows)
assert.deepEqual(paperStatus(paper, summarizeMyPapers(record)), { kind: 'progress', text: 'Question 5' })
assert.equal(carryOnRuns(record, [paper]).get('p1').question, 5)
assert.deepEqual(d.devicePracticeRows('u1').map((r) => r.paperId), ['p2'])

// The account's word on a paper is never replaced by the phone's.
const kept = d.withDeviceRuns({ submitted: [{ paperId: 'p1' }], live: [], practice: [] }, rows)
assert.deepEqual(kept.practice, [])

// The last finished run, per owner, and only a usable one.
d.writeDone('p1', null, { answers: { q1: 0 }, right: 18, total: 30 })
assert.deepEqual({ ...d.readDone('p1', null), updatedAt: 0 }, { finished: true, answered: { q1: 0 }, right: 18, total: 30, updatedAt: 0 })
assert.equal(d.readDone('p1', 'u1'), null, 'another child on this phone sees none')
assert.deepEqual(d.devicePracticeRows(null).map((r) => r.finished), [false], 'a run under way comes before the one finished earlier')
d.clearRun('p1', null, 'practice')
assert.deepEqual(d.devicePracticeRows(null).map((r) => [r.paperId, r.finished]), [['p1', true]])
d.writeDone('p4', null, { answers: {}, right: 0, total: 30 })
assert.equal(d.readDone('p4', null), null, 'a blank run is not a result')
d.clearDone('p1', null)
assert.equal(d.readDone('p1', null), null)

console.log('device runs: ok')
