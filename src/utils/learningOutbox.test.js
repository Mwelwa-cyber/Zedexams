// The list of finished activities waiting for the internet.
import assert from 'node:assert/strict'
import { LEARNING_OUTBOX_PREFIX, dropLearning, keepLearning, waitingLearning } from './learningOutbox.js'
import { computeLearning } from './gamificationCore.js'

const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }
}
const NOW = Date.now()
const HOUR = 3600_000

{
  const storage = memory()
  keepLearning('u1', { kind: 'quiz', key: 'quiz:q1', percentage: 80, at: NOW - HOUR }, { storage })
  keepLearning('u1', { kind: 'note', key: 'note:n1', at: NOW - 5 * HOUR }, { storage })
  keepLearning('u1', { kind: 'note', key: 'note:n1', at: NOW - 2 * HOUR }, { storage })
  assert.deepEqual(waitingLearning('u1', { storage }).map((e) => e.key), ['note:n1', 'quiz:q1'], 'oldest first, each once')
  assert.deepEqual(waitingLearning('u2', { storage }), [], 'another child on the phone has none of them')
  dropLearning('u1', { kind: 'note', key: 'note:n1', at: NOW - 5 * HOUR }, { storage })
  dropLearning('u1', waitingLearning('u1', { storage })[0], { storage })
  assert.equal(storage.m.has(`${LEARNING_OUTBOX_PREFIX}u1`), false, 'nothing is left behind once sent')
}
{
  const storage = memory()
  storage.setItem(`${LEARNING_OUTBOX_PREFIX}u1`, 'not json')
  assert.deepEqual(waitingLearning('u1', { storage }), [])
  keepLearning('u1', { kind: 'quiz', key: 'quiz:old', at: NOW - 40 * 24 * HOUR }, { storage })
  assert.deepEqual(waitingLearning('u1', { storage }), [], 'a month-old activity is let go')
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') }, removeItem() {} }
  keepLearning('u1', { kind: 'quiz', key: 'quiz:q1', at: NOW }, { storage: full })
}
{
  // Two days done offline, sent in order on the third, join the streak.
  const before = { currentStreak: 3, longestStreak: 3, lastActivityDate: '2026-12-10', xp: 100 }
  const a = computeLearning(before, { kind: 'note', key: 'note:a', todayKey: '2026-12-11' })
  const b = computeLearning({ ...before, ...a.next }, { kind: 'note', key: 'note:b', todayKey: '2026-12-12' })
  assert.equal(b.next.currentStreak, 5)
  // Sent after something was already done today: paid from today's allowance,
  // and today's tally is not wiped to make room for more.
  const today = { ...before, lastActivityDate: '2026-12-13', xpDay: '2026-12-13', xpToday: 145 }
  const late = computeLearning(today, { kind: 'note', key: 'note:c', todayKey: '2026-12-12' })
  assert.equal(late.envelope.xpEarned, 5)
  assert.equal(late.next.xpDay, '2026-12-13')
  assert.equal(late.next.xpToday, 150)
  assert.equal(late.next.lastActivityDate, '2026-12-13')
}
console.log('learningOutbox.test.js: all assertions passed')
