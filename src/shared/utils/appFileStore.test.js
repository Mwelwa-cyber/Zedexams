/**
 * Node test for the Android app's own copies of papers and pictures.
 * Run: node src/shared/utils/appFileStore.test.js
 */
import assert from 'node:assert/strict'

const stores = new Map()
const abs = (key) => new URL(typeof key === 'string' ? key : key.url, 'https://localhost').href
globalThis.caches = {
  open: async (name) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const files = stores.get(name)
    return {
      put: async (key, res) => { files.set(abs(key), res) },
      match: async (key) => files.get(abs(key))?.clone(),
      keys: async () => [...files.keys()].map((url) => ({ url })),
      delete: async (key) => files.delete(abs(key)),
    }
  },
}
// The app's bridge, as Capacitor puts it on the page.
globalThis.window = globalThis
globalThis.androidBridge = {}

const store = await import('./appFileStore.js')
const PICTURE = 'https://firebasestorage.googleapis.com/v0/b/b/o/q.jpg?alt=media&token=1'
const blob = (bytes, type = 'image/jpeg') => new Blob([new Uint8Array(bytes)], { type })
const realNow = Date.now
let passed = 0
async function check(name, run) {
  stores.clear()
  Date.now = realNow
  await run()
  passed += 1
  console.log(`  ok  ${name}`)
}

await check('this is running as the app', () => { assert.equal(store.appKeepsFiles(), true) })

await check('keeps a file and gives it back with the address it came from', async () => {
  assert.equal(await store.keptFile('papers/a.pdf'), null)
  await store.keepFile('papers/a.pdf', blob(5, 'application/pdf'), PICTURE)
  const kept = await store.keptFile('papers/a.pdf')
  assert.equal(kept.blob.size, 5)
  assert.equal(kept.blob.type, 'application/pdf')
  assert.equal(kept.from, PICTURE)
  await store.dropKeptFile('papers/a.pdf')
  assert.equal(await store.keptFile('papers/a.pdf'), null)
})

await check('forgets a copy after 30 days', async () => {
  await store.keepFile('a', blob(1))
  Date.now = () => realNow() + 31 * 24 * 60 * 60 * 1000
  assert.equal(await store.keptFile('a'), null)
})

await check('the oldest leave first when there are too many', async () => {
  let now = realNow()
  Date.now = () => now
  for (let i = 0; i < store.MAX_FILES + 3; i += 1) { now += 1; await store.keepFile(`f${i}`, blob(1)) }
  assert.equal(await store.keptFile('f2'), null)
  assert.ok(await store.keptFile('f3'))
  assert.ok(await store.keptFile(`f${store.MAX_FILES + 2}`))
})

await check('the oldest leave first when they are too big together', async () => {
  let now = realNow()
  Date.now = () => now
  const each = store.MAX_FILE_BYTES
  for (const name of ['a', 'b', 'c', 'd']) { now += 1; await store.keepFile(name, blob(each)) }
  assert.equal(await store.keptFile('a'), null)
  assert.ok(await store.keptFile('b'))
  assert.equal(await store.keepFile('huge', blob(each + 1)), false)
})

await check('two files kept at the same moment both stay', async () => {
  await Promise.all([store.keepFile('a', blob(1)), store.keepFile('b', blob(1))])
  assert.ok(await store.keptFile('a'))
  assert.ok(await store.keptFile('b'))
})

await check('a phone with no room is not an error', async () => {
  const open = globalThis.caches.open
  globalThis.caches.open = async () => { throw new Error('QuotaExceededError') }
  assert.equal(await store.keepFile('a', blob(1)), false)
  assert.equal(await store.keptFile('a'), null)
  globalThis.caches.open = open
  assert.equal(await store.keepFile('a', blob(1)), true)
})

await check('gets our own pictures ready ahead, once, and leaves others alone', async () => {
  let asked = 0
  globalThis.fetch = async () => { asked += 1; return new Response(blob(3)) }
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 20) })
  assert.equal(store.keepAhead(PICTURE), true)
  await settle()
  assert.equal(store.keepAhead(PICTURE), true)
  await settle()
  assert.equal(asked, 1)
  assert.equal(store.keepAhead('/images/zed.webp'), false)
  assert.equal(store.isStorageFile('https://firebasestorage.googleapis.com.evil.com/a.png'), false)
})

console.log(`\n${passed} checks passed`)
