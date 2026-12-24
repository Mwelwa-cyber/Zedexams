// node src/shared/utils/visitorWork.test.js
import assert from 'node:assert/strict'
import { claimVisitorWork, joinedAfter, takeVisitorWork, visitorWorkOn } from './visitorWork.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`) }

const HOUR = 3_600_000
const T0 = Date.parse('2026-12-24T10:00:00Z')

function store(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))
  return {
    get length() { return map.size },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: (k) => { map.delete(k) },
    json: (k) => JSON.parse(map.get(k) ?? 'null'),
    has: (k) => map.has(k),
  }
}
const account = (uid, atMs) => ({ uid, metadata: { creationTime: new Date(atMs).toUTCString() } })
const RUN = 'zedexams:paperQuizRun:maths-2025:anon-1:practice'
const run = (at = T0) => ({ attemptId: null, mode: 'practice', answers: { q1: 2 }, savedAtMs: at })
const take = (user, s) => takeVisitorWork(user, s, 'anon-1')

console.log('a visitor\'s work goes to the account they make')

test('a half-done paper, a finished paper and a topic quiz all move', () => {
  const s = store({
    [RUN]: run(),
    'zedexams:paperQuizDone:english-2024:anon-1': { answers: { a: 1 }, right: 18, total: 30, finishedAtMs: T0 },
    'zx.topicQuizRun.v1:anon:7/english/nouns': { v: 1, savedAt: T0, answers: { x: 1 } },
  })
  assert.equal(take(account('u1', T0 + HOUR), s), 3)
  assert.deepEqual(s.json('zedexams:paperQuizRun:maths-2025:u1:practice').answers, { q1: 2 })
  assert.equal(s.json('zedexams:paperQuizDone:english-2024:u1').right, 18)
  assert.deepEqual(s.json('zx.topicQuizRun.v1:u1:7/english/nouns').answers, { x: 1 })
  assert.equal(s.length, 3, 'the visitor copies are gone')
})

test('only once: the next child to join on the phone finds nothing', () => {
  const s = store({ [RUN]: run() })
  assert.equal(take(account('u1', T0 + HOUR), s), 1)
  assert.equal(take(account('u1', T0 + HOUR), s), 0)
  assert.equal(take(account('u2', T0 + 2 * HOUR), s), 0)
  assert.equal(s.has('zedexams:paperQuizRun:maths-2025:u2:practice'), false)
})

test('a child who signs back in does not get what a brother did meanwhile', () => {
  const s = store({ [RUN]: run() })
  assert.equal(take(account('chanda', T0 - 90 * 24 * HOUR), s), 0)
  // Made an hour before the brother played.
  assert.equal(take(account('chanda', T0 - HOUR), s), 0)
  assert.ok(s.has(RUN), 'it stays the visitor\'s')
})

test('an account that was there already is asked, and only its own yes moves the answers', () => {
  const s = store({ [RUN]: run(), 'zedexams:paperQuizRun:other:anon-1:practice': run() })
  const at = (hours) => ({ store: s, visitorId: 'anon-1', now: T0 + hours * HOUR })
  assert.deepEqual(visitorWorkOn('maths-2025', 'chanda', at(1)), { answered: 1, finished: false })
  assert.equal(visitorWorkOn('maths-2025', 'chanda', at(25)), null, 'a day later it is not offered')
  assert.equal(visitorWorkOn('maths-2025', null, at(1)), null)
  assert.ok(s.has(RUN), 'asking moves nothing')
  assert.equal(claimVisitorWork('maths-2025', 'chanda', at(1)), 1)
  assert.deepEqual(s.json('zedexams:paperQuizRun:maths-2025:chanda:practice').answers, { q1: 2 })
  assert.ok(s.has('zedexams:paperQuizRun:other:anon-1:practice'), 'only this paper')
  assert.equal(visitorWorkOn('maths-2025', 'chanda', at(1)), null, 'asked once')
})

test('nothing is offered on a paper the account has answers for', () => {
  const s = store({ [RUN]: run(), 'zedexams:paperQuizRun:maths-2025:u1:practice': run() })
  assert.equal(visitorWorkOn('maths-2025', 'u1', { store: s, visitorId: 'anon-1', now: T0 }), null)
})

test('work older than a day is not assumed to be theirs', () => {
  assert.equal(joinedAfter(T0 + 23 * HOUR, T0), true)
  assert.equal(joinedAfter(T0 + 25 * HOUR, T0), false)
  assert.equal(joinedAfter(T0 - 60_000, T0), true, 'the two clocks may differ a little')
  assert.equal(joinedAfter(NaN, T0), false)
  assert.equal(joinedAfter(T0, undefined), false)
})

test('work the account already has is never replaced', () => {
  const mine = { attemptId: 'a1', mode: 'practice', answers: { q9: 0 }, savedAtMs: T0 + HOUR }
  const s = store({ [RUN]: run(), 'zedexams:paperQuizRun:maths-2025:u1:practice': mine })
  assert.equal(take(account('u1', T0 + HOUR / 2), s), 0)
  assert.deepEqual(s.json('zedexams:paperQuizRun:maths-2025:u1:practice'), mine)
})

test('what moved counts as the older copy, so the account\'s own answers win', () => {
  const s = store({ [RUN]: run() })
  take(account('u1', T0 + HOUR), s)
  assert.equal(s.json('zedexams:paperQuizRun:maths-2025:u1:practice').savedAtMs, 0)
})

test('an exam, another visitor\'s run and unrelated keys are left alone', () => {
  const s = store({
    'zedexams:paperQuizRun:maths-2025:anon-1': { ...run(), mode: 'exam', attemptId: 'e1' },
    'zedexams:paperQuizRun:maths-2025:anon-2:practice': run(),
    'zedexams:paperQuizRun:old:anon-1:practice': { ...run(), attemptId: 'srv' },
    'zedexams:anonId': 'anon-1',
    [`${RUN}x`]: 'not json',
  })
  assert.equal(take(account('u1', T0 + HOUR), s), 0)
  assert.equal(s.length, 5)
})

test('a full phone keeps the visitor copy, and nothing throws', () => {
  const s = store({ [RUN]: run() })
  s.setItem = () => { throw new Error('quota') }
  assert.equal(take(account('u1', T0 + HOUR), s), 0)
  assert.ok(s.has(RUN))
  assert.equal(take(null, s), 0)
  assert.equal(take({ uid: 'u1' }, s), 0)
})

console.log(`visitor work: ${passed} passed`)
