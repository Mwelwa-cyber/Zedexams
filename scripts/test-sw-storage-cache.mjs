/**
 * The service worker never stores a Storage picture nobody can read.
 *
 * Generates a real worker from the shipped rule (workbox-build), because the
 * plugin functions travel into sw.js as source text: a name they borrow from
 * their module would be missing there and break every picture.
 *
 * Run: npm run test:sw-storage-cache
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generateSW } from 'workbox-build'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  OLD_STORAGE_CACHE, STORAGE_CACHE, firebaseStorageCaching, readableImagePlugin,
} from './lib/swStorageCache.mjs'

const URL_ = 'https://firebasestorage.googleapis.com/v0/b/x/o/page.jpg?alt=media&token=t'

assert.deepEqual(firebaseStorageCaching.options.cacheableResponse.statuses, [200],
  'status 0 is an unreadable copy, or an error nobody can see')
assert.match(URL_, firebaseStorageCaching.urlPattern)

const img = { url: URL_, mode: 'no-cors', destination: 'image' }
const sent = await readableImagePlugin.requestWillFetch({ request: img })
assert.equal(sent.mode, 'cors')
assert.equal(sent.url, URL_)
for (const request of [{ ...img, destination: 'audio' }, { ...img, mode: 'cors' }]) {
  assert.equal(await readableImagePlugin.requestWillFetch({ request }), request, 'everything else goes out as it was')
}

// The old cache, holding the unreadable copies, is a different one and is dropped.
assert.notEqual(STORAGE_CACHE, OLD_STORAGE_CACHE)
const reload = readFileSync(new URL('../public/sw-reload-clients.js', import.meta.url), 'utf8')
assert.ok(reload.includes(`caches.delete('${OLD_STORAGE_CACHE}')`), 'sw-reload-clients.js must delete the old cache')

const vite = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
assert.match(vite, /^\s*firebaseStorageCaching,$/m, 'vite.config.js must use the rule')

const dir = mkdtempSync(join(tmpdir(), 'sw-storage-'))
try {
  writeFileSync(join(dir, 'index.html'), '<p>x</p>')
  await generateSW({
    globDirectory: dir, swDest: join(dir, 'sw.js'), mode: 'development', sourcemap: false,
    inlineWorkboxRuntime: false, runtimeCaching: [firebaseStorageCaching],
  })
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8')
  assert.ok(sw.includes(STORAGE_CACHE), 'the rule reaches the worker')
  assert.match(sw, /requestWillFetch:[\s\S]*mode: ['"]cors['"]/, 'the CORS step reaches the worker')
  assert.match(sw, /handlerDidError:/, 'the fallback reaches the worker')
  assert.match(sw, /ignoreVary"?: true/, 'the match options reach the worker')
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log('✓ the service worker stores only readable Storage pictures')
