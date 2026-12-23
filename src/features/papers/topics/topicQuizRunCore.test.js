// node src/features/papers/topics/topicQuizRunCore.test.js
import assert from 'node:assert/strict'
import { packTopicRun, topicRunKey, unpackTopicRun, TOPIC_RUN_MAX_AGE_MS } from './topicQuizRunCore.js'

let passed = 0
let failures = 0
const test = (name, fn) => {
  try { fn(); passed++; console.log('ok -', name) } catch (err) { failures++; console.error('FAIL -', name, '\n', err) }
}

const NOW = Date.UTC(2026, 11, 16, 12)
const allowed = [1, 2, 3].map((n) => ({ quizId: 'qa', id: `q${n}`, n, free: true }))
const picked = [allowed[2], allowed[0]]
const saved = (over = {}) => packTopicRun({
  picked, answers: { 'qa~q3': 1 }, revealed: { 'qa~q3': true }, currentIndex: 1, nowMs: NOW, ...over,
})

test('the key is one per learner and topic, so a shared phone never mixes two learners', () => {
  const topic = { grade: '7', subject: 'integrated-science', topic: 'plants' }
  assert.equal(topicRunKey({ uid: 'u1', ...topic }), 'zx.topicQuizRun.v1:u1:7/integrated-science/plants')
  assert.notEqual(topicRunKey({ uid: 'u1', ...topic }), topicRunKey({ uid: 'u2', ...topic }))
  assert.equal(topicRunKey(topic), 'zx.topicQuizRun.v1:anon:7/integrated-science/plants')
})
test('a run in progress comes back with the same questions, answers and place', () => {
  const run = unpackTopicRun(saved(), { allowed, nowMs: NOW + 5000 })
  assert.deepEqual(run.picked, picked)
  assert.deepEqual(run.answers, { 'qa~q3': 1 })
  assert.deepEqual(run.revealed, { 'qa~q3': true })
  assert.equal(run.currentIndex, 1)
})
test('the returned refs are the allowed ones, not the stored copies', () => {
  const tampered = JSON.parse(saved())
  tampered.picked[0].free = 'yes please'
  const run = unpackTopicRun(JSON.stringify(tampered), { allowed, nowMs: NOW })
  assert.equal(run.picked[0], allowed[2])
})
test('a question the learner may no longer draw on means a fresh ten', () => {
  assert.equal(unpackTopicRun(saved(), { allowed: allowed.slice(0, 2), nowMs: NOW }), null)
})
test('older than a day means a fresh ten', () => {
  assert.equal(unpackTopicRun(saved(), { allowed, nowMs: NOW + TOPIC_RUN_MAX_AGE_MS + 1 }), null)
})
test('a save from the future is not trusted', () => {
  assert.equal(unpackTopicRun(saved(), { allowed, nowMs: NOW - 10 * 60_000 }), null)
})
test('nothing answered yet means a fresh ten', () => {
  assert.equal(unpackTopicRun(saved({ answers: {}, revealed: {} }), { allowed, nowMs: NOW }), null)
})
test('malformed or missing data means a fresh ten, never a throw', () => {
  for (const raw of [null, '', '{', '[]', '{"v":2}', JSON.stringify({ v: 1, savedAt: NOW, picked: 'x' })]) {
    assert.equal(unpackTopicRun(raw, { allowed, nowMs: NOW }), null)
  }
})
test('bad answers are dropped and the place is kept in range', () => {
  const run = unpackTopicRun(saved({
    answers: { 'qa~q3': 1, 'qa~q1': 'evil', x: -1 },
    revealed: { 'qa~q3': true, 'qa~q1': true },
    currentIndex: 99,
  }), { allowed, nowMs: NOW })
  assert.deepEqual(run.answers, { 'qa~q3': 1 })
  assert.deepEqual(run.revealed, { 'qa~q3': true })
  assert.equal(run.currentIndex, 1)
})

if (failures) {
  console.error(`topic quiz run — ${failures} failed`)
  process.exit(1)
}
console.log(`topic quiz run — all ${passed} passed`)
