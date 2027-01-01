// Run: node src/utils/booksDoorCore.test.js
import assert from 'node:assert'
import { createBookDoor, FAR_FOR_MS, WAKE_AGAIN_MS } from './booksDoorCore.js'

const json = (status, body) => new Response(JSON.stringify(body), { status })
const NEAR = 'https://near.test/books'
const FAR = '/api/teacher/books'

function setUp(nearAnswer, farAnswer = () => json(200, { from: 'far' })) {
  const calls = []
  let t = 1000
  const door = createBookDoor({
    near: NEAR, far: FAR, now: () => t,
    fetch: async (url, init) => {
      calls.push([url, init])
      return url.startsWith(NEAR) ? nearAnswer() : farAnswer()
    },
  })
  return { door, calls, pass: (ms) => { t += ms }, urls: () => calls.map((c) => c[0]) }
}
let n = 0
async function test(name, fn) { await fn(); n += 1; console.log(`  ok  ${name}`) }

await test('asks the near door, with the sign-in, and only that one', async () => {
  const s = setUp(() => json(200, { from: 'near' }))
  const res = await s.door.ask('book=x&page=2', { headers: { Authorization: 'Bearer t' } })
  assert.equal((await res.json()).from, 'near')
  assert.deepEqual(s.urls(), [`${NEAR}?book=x&page=2`])
  assert.equal(s.calls[0][1].headers.Authorization, 'Bearer t')
})
await test('a refusal is the answer: a locked page is not asked for at the other door', async () => {
  const s = setUp(() => json(403, { reason: 'locked', error: 'This page comes with Pro.' }))
  const res = await s.door.ask('book=x&page=90', {})
  assert.equal(res.status, 403)
  assert.equal((await res.json()).reason, 'locked')
  assert.equal(s.calls.length, 1)
})
await test('no road to the near door: the far one answers, and is used for a while', async () => {
  const s = setUp(() => { throw new TypeError('Failed to fetch') })
  assert.equal((await (await s.door.ask('', {})).json()).from, 'far')
  await s.door.ask('book=x', {})
  assert.deepEqual(s.urls(), [`${NEAR}?`, `${FAR}?`, `${FAR}?book=x`])
  s.pass(FAR_FOR_MS)
  await s.door.ask('book=x', {})
  assert.equal(s.urls()[3], `${NEAR}?book=x`)
})
await test('no internet at all: the near door is asked first again as soon as it is back', async () => {
  let on = false
  const near = () => { if (!on) throw new TypeError('Failed to fetch'); return json(200, { from: 'near' }) }
  const s = setUp(near, () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(s.door.ask('', {}), TypeError)
  on = true
  assert.equal((await (await s.door.ask('', {})).json()).from, 'near')
})
await test('an error page with no reason also goes to the far door', async () => {
  const s = setUp(() => new Response('<html>503</html>', { status: 503 }))
  assert.equal((await (await s.door.ask('', {})).json()).from, 'far')
})
await test('a page the reader has let go of is not fetched again', async () => {
  const stop = new AbortController()
  const s = setUp(() => { stop.abort(); throw new DOMException('gone', 'AbortError') })
  await assert.rejects(s.door.ask('book=x&page=1', { signal: stop.signal }))
  assert.equal(s.calls.length, 1)
})
await test('wakes the near server once in a while, without the sign-in', async () => {
  const s = setUp(() => new Response(null, { status: 204 }))
  s.door.wake(); s.door.wake()
  assert.equal(s.calls.length, 1)
  assert.deepEqual(s.calls[0], [NEAR, { method: 'OPTIONS' }])
  s.pass(WAKE_AGAIN_MS)
  s.door.wake()
  assert.equal(s.calls.length, 2)
})
console.log(`booksDoorCore: ${n} passed`)
