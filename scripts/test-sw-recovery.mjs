/**
 * scripts/test-sw-recovery.mjs
 *
 * Regression test for the stale-chunk login failure (PR: zedexams-login-issue).
 *
 * Production data showed `Failed to fetch dynamically imported module …
 * /assets/Login-*.js` reaching the error boundary 28× across 5 users: after a
 * deploy the old hashed chunks 404, and because the PWA service worker keeps
 * serving the stale precached index.html, a plain reload loops back into the
 * same failed import. The fix evicts the SW shell (clears Cache Storage +
 * unregisters the SW) BEFORE reloading.
 *
 * These tests pin:
 *   1. chunk-load errors are detected across browser message shapes,
 *   2. the purge clears every cache key and unregisters every SW,
 *   3. recovery always reloads — even if the purge hangs or rejects,
 *   4. recovery purges BEFORE it reloads,
 *   5. the recovery LADDER: a plain reload first (the new SW has usually
 *      already taken over, and purging would throw away its freshly
 *      downloaded ~14 MB precache and force the whole app to re-download),
 *      purge only if the failure comes straight back, then stop — no loop.
 *
 * Plain `node` script (no test runner) per repo convention; throws on failure.
 */

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import {
  SAVED_CONTENT_CACHES,
  siteIsReachable,
  purgeIfReachable,
  isChunkLoadError,
  purgeServiceWorkerCaches,
  recoverFromChunkError,
  planChunkRecovery,
  readChunkRecovery,
  handleChunkLoadFailure,
  CHUNK_RECOVERY_KEY,
  CHUNK_RECOVERY_WINDOW_MS,
  CHUNK_RELOAD,
  CHUNK_PURGE,
  CHUNK_GIVE_UP,
} from '../src/utils/swRecovery.js'

let passed = 0
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1
      console.log(`  ✓ ${name}`)
    })
    .catch((err) => {
      console.error(`  ✗ ${name}`)
      console.error(err)
      process.exit(1)
    })
}

await test('isChunkLoadError detects the production Vite/Chrome message', () => {
  assert.equal(
    isChunkLoadError(
      new TypeError(
        'Failed to fetch dynamically imported module: https://zedexams.com/assets/Login-I0CPmIMJ.js',
      ),
    ),
    true,
  )
})

await test('isChunkLoadError detects Firefox / Safari / Webpack variants', () => {
  assert.equal(isChunkLoadError(new Error('error loading dynamically imported module')), true)
  assert.equal(isChunkLoadError(new Error('Importing a module script failed.')), true)
  // Safari, when an old file is answered with the app's web page.
  assert.equal(isChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type.")), true)
  assert.equal(isChunkLoadError(new Error('Loading chunk 42 failed.')), true)
  assert.equal(isChunkLoadError(new Error('Loading CSS chunk 7 failed.')), true)
  // Vite's message when a lazy page's stylesheet 404s after a deploy.
  assert.equal(isChunkLoadError(new Error('Unable to preload CSS for /assets/LessonPlanStudio-Ab12Cd.css')), true)
  const named = new Error('boom')
  named.name = 'ChunkLoadError'
  assert.equal(isChunkLoadError(named), true)
})

await test('isChunkLoadError ignores unrelated and empty errors', () => {
  assert.equal(isChunkLoadError(new Error('Invalid quiz payload at passages.0')), false)
  assert.equal(isChunkLoadError(new TypeError('x is not a function')), false)
  assert.equal(isChunkLoadError(null), false)
  assert.equal(isChunkLoadError(undefined), false)
})

await test('purge clears every cache key and unregisters every SW', async () => {
  const deletedKeys = []
  const unregistered = []
  const cacheStorage = {
    keys: async () => ['workbox-precache-v1', 'google-fonts-css', 'firebase-storage'],
    delete: async (key) => {
      deletedKeys.push(key)
      return true
    },
  }
  const serviceWorker = {
    getRegistrations: async () => [
      { unregister: async () => unregistered.push('a') },
      { unregister: async () => unregistered.push('b') },
    ],
  }

  await purgeServiceWorkerCaches({ cacheStorage, serviceWorker })

  assert.deepEqual(deletedKeys.sort(), [
    'firebase-storage',
    'google-fonts-css',
    'workbox-precache-v1',
  ])
  assert.deepEqual(unregistered.sort(), ['a', 'b'])
})

await test('purge keeps what the learner saved for offline', async () => {
  const deleted = []
  await purgeServiceWorkerCaches({
    cacheStorage: {
      keys: async () => ['workbox-precache-v2', 'note-diagrams', 'zedexams-papers-offline', 'zx-note-audio-v1', 'app-assets'],
      delete: async (key) => { deleted.push(key); return true },
    },
    serviceWorker: { getRegistrations: async () => [] },
  })
  assert.deepEqual(deleted.sort(), ['app-assets', 'workbox-precache-v2'])
})

await test('every cache src/ writes saved files to is on the keep list', () => {
  const src = new URL('../src/', import.meta.url)
  const names = new Set()
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.jsx?$/.test(file) || /\.(spec|test)\./.test(file)) continue
    const text = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8')
    for (const [, ref] of text.matchAll(/(?:caches|api)\.open\(([^)]+)\)/g)) {
      const literal = /^['"](.+)['"]$/.exec(ref)?.[1]
        ?? new RegExp(`const ${ref} = '([^']+)'`).exec(text)?.[1]
      assert.ok(literal, `${file}: cannot tell which cache "${ref}" is`)
      names.add(literal)
    }
  }
  assert.deepEqual([...names].sort(), [...SAVED_CONTENT_CACHES].sort())
})

await test('no stylesheet in src/ imports one from another site', () => {
  // One failed font request then fails the whole stylesheet, Vite refuses the
  // page, and the learner is sent down this ladder for nothing (/notes, 2026-12).
  const src = new URL('../src/', import.meta.url)
  const bad = readdirSync(src, { recursive: true })
    .filter((file) => file.endsWith('.css'))
    .filter((file) => {
      const css = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      return /@import\s+(?:url\(\s*)?['"]?(?:https?:)?\/\//i.test(css)
    })
  assert.deepEqual(bad, [], 'load the font with a <link> that fails soft (see features/notes/lib/notesFonts.js)')
})

await test('the start-up "Clear cache" button keeps the same caches, and does nothing offline', async () => {
  const boot = readFileSync(new URL('../public/boot.js', import.meta.url), 'utf8')
  const from = boot.indexOf('var SAVED_CONTENT_CACHES')
  const body = boot.slice(from, boot.indexOf('function showFallback'))
  assert.ok(from > 0 && body.includes('zedClearCacheReload'))
  const run = async (onLine) => {
    const deleted = []
    let reloads = 0
    let unregistered = 0
    const window = { caches: {} }
    const context = {
      window, Promise,
      location: { reload: () => { reloads += 1 } },
      navigator: {
        onLine,
        serviceWorker: { getRegistrations: async () => [{ unregister: async () => { unregistered += 1 } }] },
      },
      caches: {
        keys: async () => ['workbox-precache-v2', ...SAVED_CONTENT_CACHES],
        delete: async (key) => { deleted.push(key) },
      },
    }
    vm.runInNewContext(body, context)
    window.zedClearCacheReload()
    await new Promise((resolve) => setTimeout(resolve, 10))
    return { deleted, reloads, unregistered }
  }
  assert.deepEqual(await run(true), { deleted: ['workbox-precache-v2'], reloads: 1, unregistered: 1 })
  assert.deepEqual(await run(false), { deleted: [], reloads: 1, unregistered: 0 })
})

await test('siteIsReachable believes "offline", and otherwise asks the site', async () => {
  let asked = 0
  const answer = (res) => async () => { asked += 1; return res }
  assert.equal(await siteIsReachable({ online: false, request: answer({ ok: true }) }), false)
  assert.equal(asked, 0)
  assert.equal(await siteIsReachable({ online: true, request: answer({ ok: true }) }), true)
  assert.equal(await siteIsReachable({ online: true, request: answer({ ok: false }) }), false)
  // Data bundle finished: the phone still says it is online.
  assert.equal(await siteIsReachable({ online: true, request: async () => { throw new TypeError('Failed to fetch') } }), false)
  assert.equal(await siteIsReachable({ online: true, request: () => new Promise(() => {}), timeoutMs: 10 }), false)
})

await test('nothing is purged while the site cannot be reached', async () => {
  let purged = 0
  const purge = async () => { purged += 1 }
  await purgeIfReachable({ reachable: async () => false, purge })
  assert.equal(purged, 0)
  await purgeIfReachable({ reachable: async () => true, purge })
  assert.equal(purged, 1)
})

await test('purge is a no-op (and never throws) without the browser APIs', async () => {
  await purgeServiceWorkerCaches({}) // neither caches nor SW available
})

await test('purge survives a cache API that rejects', async () => {
  let unregistered = false
  await purgeServiceWorkerCaches({
    cacheStorage: { keys: async () => { throw new Error('quota') } },
    serviceWorker: {
      getRegistrations: async () => [{ unregister: async () => { unregistered = true } }],
    },
  })
  // SW unregister still ran despite the cache side blowing up.
  assert.equal(unregistered, true)
})

await test('recovery purges BEFORE it reloads', async () => {
  const order = []
  await recoverFromChunkError({
    purge: async () => { order.push('purge') },
    reload: () => { order.push('reload') },
  })
  assert.deepEqual(order, ['purge', 'reload'])
})

await test('recovery still reloads when the purge rejects', async () => {
  let reloaded = false
  await recoverFromChunkError({
    purge: async () => { throw new Error('unregister failed') },
    reload: () => { reloaded = true },
  })
  assert.equal(reloaded, true)
})

await test('recovery reloads even if the purge hangs forever (timeout wins)', async () => {
  let reloaded = false
  await recoverFromChunkError({
    purge: () => new Promise(() => {}), // never resolves
    reload: () => { reloaded = true },
    timeoutMs: 20,
  })
  assert.equal(reloaded, true)
})

function memStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)) },
    map,
  }
}

await test('ladder: first chunk failure is a plain reload, not a purge', () => {
  const plan = planChunkRecovery({ now: 1000, previous: null })
  assert.equal(plan.action, CHUNK_RELOAD)
  assert.deepEqual(plan.record, { at: 1000, step: 1 })
})

await test('ladder: a repeat inside the window escalates to purge, then gives up', () => {
  const t0 = 1_000_000
  const p2 = planChunkRecovery({ now: t0 + 5_000, previous: { at: t0, step: 1 } })
  assert.equal(p2.action, CHUNK_PURGE)
  const p3 = planChunkRecovery({ now: t0 + 9_000, previous: p2.record })
  assert.equal(p3.action, CHUNK_GIVE_UP)
  assert.equal(p3.record, null)
})

await test('ladder: a failure after the window starts again with a plain reload', () => {
  const t0 = 1_000_000
  const plan = planChunkRecovery({
    now: t0 + CHUNK_RECOVERY_WINDOW_MS + 1,
    previous: { at: t0, step: 2 },
  })
  assert.equal(plan.action, CHUNK_RELOAD)
})

await test('ladder: a clock that went backwards counts as no recent attempt', () => {
  const plan = planChunkRecovery({ now: 1000, previous: { at: 50_000, step: 2 } })
  assert.equal(plan.action, CHUNK_RELOAD)
})

await test('readChunkRecovery tolerates junk', () => {
  assert.equal(readChunkRecovery(memStorage({ [CHUNK_RECOVERY_KEY]: 'not json' })), null)
  assert.equal(readChunkRecovery(memStorage({ [CHUNK_RECOVERY_KEY]: '{"at":"x"}' })), null)
  assert.equal(readChunkRecovery(null), null)
})

await test('handleChunkLoadFailure walks reload → purge → stop across page loads', () => {
  const storage = memStorage()
  const calls = []
  const deps = (now) => ({
    storage,
    now,
    reload: () => calls.push('reload'),
    recover: () => calls.push('purge'),
  })
  assert.equal(handleChunkLoadFailure(deps(10_000)), CHUNK_RELOAD)
  assert.equal(handleChunkLoadFailure(deps(20_000)), CHUNK_PURGE)
  assert.equal(handleChunkLoadFailure(deps(30_000)), CHUNK_GIVE_UP)
  assert.deepEqual(calls, ['reload', 'purge'])
})

await test('offline: one plain reload when a worker holds the app, then the offline card, never a purge', () => {
  const storage = memStorage()
  const calls = []
  const deps = (now, extra) => ({
    storage, now, online: false, controlled: true,
    reload: () => calls.push('reload'), recover: () => calls.push('purge'), ...extra,
  })
  assert.equal(handleChunkLoadFailure(deps(10_000)), CHUNK_RELOAD)
  assert.equal(handleChunkLoadFailure(deps(20_000)), CHUNK_GIVE_UP)
  assert.deepEqual(calls, ['reload'])
  // No worker: a reload would only show the browser's own offline page.
  assert.equal(handleChunkLoadFailure(deps(10_000, { storage: memStorage(), controlled: false })), CHUNK_GIVE_UP)
  assert.deepEqual(calls, ['reload'])
})

await test('handleChunkLoadFailure falls back to purge when storage is unusable', () => {
  const calls = []
  const storage = { getItem: () => null, setItem: () => { throw new Error('quota') } }
  const action = handleChunkLoadFailure({
    storage,
    now: 1,
    reload: () => calls.push('reload'),
    recover: () => calls.push('purge'),
  })
  assert.equal(action, CHUNK_PURGE)
  assert.deepEqual(calls, ['purge'])
})

console.log(`\nsw-recovery: ${passed} checks passed`)
