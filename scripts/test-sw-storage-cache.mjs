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
import { notePicturePaths } from '../src/features/notes/lib/hubNote.js'
import {
  OLD_STORAGE_CACHE, STORAGE_CACHE, firebaseStorageCaching, readableImagePlugin,
} from './lib/swStorageCache.mjs'
import { syllabiCaching } from './lib/swSyllabiCache.mjs'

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

// Note pictures: a whole grade saved for offline must fit in their cache, or
// the first notes saved lose their pictures to the later ones.
const room = Number(/cacheName: 'note-diagrams',\s*expiration: \{ maxEntries: (\d+)/.exec(vite)?.[1])
const savedTo = /NOTE_PICTURE_CACHE = '([^']+)'/.exec(readFileSync(new URL('../src/features/notes/lib/notePictures.js', import.meta.url), 'utf8'))?.[1]
const pictures = notePicturePaths(JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8')).notes).length
assert.equal(savedTo, 'note-diagrams', 'Save writes to the cache the worker reads')
assert.ok(pictures > 100 && room >= pictures, `room for ${room} note pictures, the Grade 7 notes have ${pictures}`)

// The syllabus files open offline once seen, and are fetched again behind the
// saved copy so a correction arrives.
assert.match(vite, /^\s*syllabiCaching,$/m, 'vite.config.js must use the syllabus rule')
assert.equal(syllabiCaching.handler, 'StaleWhileRevalidate')
const syllabusFile = (path, sameOrigin = true) => syllabiCaching.urlPattern({ url: new URL(path, 'https://zedexams.com'), sameOrigin })
assert.ok(syllabusFile('/syllabi/curriculum-data.json') && syllabusFile('/syllabi/curriculum-data-2013.json'))
assert.ok(!syllabusFile('/syllabi/english.pdf') && !syllabusFile('/teacher/syllabi') && !syllabusFile('/syllabi/x.json', false))

const dir = mkdtempSync(join(tmpdir(), 'sw-storage-'))
try {
  writeFileSync(join(dir, 'index.html'), '<p>x</p>')
  await generateSW({
    globDirectory: dir, swDest: join(dir, 'sw.js'), mode: 'development', sourcemap: false,
    inlineWorkboxRuntime: false, runtimeCaching: [firebaseStorageCaching, syllabiCaching],
  })
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8')
  assert.ok(sw.includes(STORAGE_CACHE), 'the rule reaches the worker')
  assert.match(sw, /StaleWhileRevalidate\(\{\s*"cacheName": "syllabi"/, 'the syllabus rule reaches the worker')
  assert.match(sw, /requestWillFetch:[\s\S]*mode: ['"]cors['"]/, 'the CORS step reaches the worker')
  assert.match(sw, /handlerDidError:/, 'the fallback reaches the worker')
  assert.match(sw, /ignoreVary"?: true/, 'the match options reach the worker')
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log('✓ the service worker stores only readable Storage pictures, and the syllabus files')
