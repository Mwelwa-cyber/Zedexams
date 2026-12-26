// An exam answered without internet: what the phone does with it afterwards.
import assert from 'node:assert/strict'
import {
  deviceExam, examTimeOver, planDeviceExam, runningWithDevice, settledExamWords, waitingExamWords,
} from './deviceExamCore.js'

const NOW = 1_800_000_000_000
const MIN = 60_000
const run = (over = {}) => ({
  attemptId: 'a1', mode: 'exam', answers: { q1: 0, q2: 1, q3: 2 }, savedAtMs: NOW - 5 * MIN,
  expiresAtMs: NOW - MIN, clockOffsetMs: 0, ...over,
})
const attempt = (over = {}) => ({
  status: 'in_progress', answers: { q1: 0 }, updatedAtMs: NOW - 20 * MIN, expiresAtMs: NOW - MIN, ...over,
})
const plan = (r, a) => planDeviceExam({ run: r, attempt: a, nowMs: NOW })

// Time over while offline: hand in, with the answers the server never got.
assert.deepEqual(plan(run(), attempt()), { action: 'hand-in', send: { q2: 1, q3: 2 } })
// Still running: the answers go, the clock is left alone.
assert.deepEqual(plan(run(), attempt({ expiresAtMs: NOW + MIN })), { action: 'save', send: { q2: 1, q3: 2 } })
// The phone's clock is an hour fast: the exam is not over yet.
assert.equal(plan(run({ clockOffsetMs: -60 * MIN }), attempt()).action, 'save')
// The phone was 3 hours slow at Start and has been put right since: 50 minutes
// are left, so it must not be handed in. The server is asked what time it is.
const slow = run({ clockOffsetMs: 180 * MIN, expiresAtMs: NOW + 50 * MIN })
const open = attempt({ expiresAtMs: NOW + 50 * MIN })
assert.deepEqual(plan(slow, open), { action: 'check', send: { q2: 1, q3: 2 } })
assert.equal(plan(slow, null).action, 'check')
const told = (serverNowMs) => planDeviceExam({ run: slow, attempt: open, nowMs: NOW, serverNowMs }).action
assert.equal(told(NOW), 'save')
assert.equal(told(NOW + 51 * MIN), 'hand-in', 'the phone is still slow and the time is over')
// Another phone answered q2 later: its answer stands, and q3 still goes.
assert.deepEqual(plan(run(), attempt({ answers: { q1: 0, q2: 3 }, updatedAtMs: NOW - 2 * MIN })).send, { q3: 2 })
// Already closed with fewer answers: nothing is sent, and the learner is told how many.
assert.deepEqual(plan(run(), attempt({ status: 'expired' })), { action: 'closed', send: {}, lost: 2 })
assert.equal(plan(run(), attempt({ status: 'submitted', answers: run().answers })).lost, 0)
assert.equal(plan(run(), attempt({ status: 'abandoned' })).action, 'forget')
// The attempt could not be read: the phone's copy decides, and nothing is forgotten.
assert.deepEqual(plan(run(), null), { action: 'hand-in', send: run().answers })
assert.equal(plan(run({ expiresAtMs: undefined }), null).action, 'save')

assert.equal(deviceExam(run({ mode: 'practice' }), NOW), null)
assert.equal(deviceExam(run({ answers: {} }), NOW), null)
assert.equal(deviceExam(run(), NOW).over, true)
assert.equal(deviceExam(run({ expiresAtMs: undefined }), NOW).known, false)
assert.equal(examTimeOver({ expiresAtMs: null }, NOW), false)

// The cover counts the answers on this phone.
const row = { id: 'a1', expiresAtMs: NOW + MIN, answered: 1, answeredIds: ['q1'] }
const live = run({ expiresAtMs: NOW + MIN })
assert.equal(runningWithDevice(row, live, { nowMs: NOW }).answered, 3)
assert.equal(runningWithDevice({ ...row, id: 'other' }, live, { nowMs: NOW }).answered, 1)
assert.equal(runningWithDevice(null, live, { offline: true, nowMs: NOW }).answered, 3)
assert.equal(runningWithDevice(null, live, { nowMs: NOW }), null, 'online, the server has closed it')
assert.equal(runningWithDevice(null, run(), { offline: true, nowMs: NOW }), null)

const score = { right: 5, total: 6 }
assert.equal(settledExamWords({ score, status: 'expired', answered: 6, savedAtMs: NOW }, NOW),
  'Your exam time ran out. We handed in your 6 answers. You got 5 of 6.')
assert.match(settledExamWords({ score, status: 'expired', lost: 1, savedAtMs: NOW }, NOW), /before 1 answer on this phone reached us, so it was not counted/)
assert.equal(settledExamWords({ score, status: 'expired', savedAtMs: NOW - 5 * 24 * 60 * MIN }, NOW), '', 'an old one is not news')
assert.match(waitingExamWords({ answered: 6 }), /Your 6 answers are safe on this phone/)
console.log('deviceExamCore.test.js: all assertions passed')
