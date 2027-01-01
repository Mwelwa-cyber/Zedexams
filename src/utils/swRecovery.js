/**
 * src/utils/swRecovery.js
 *
 * Recovery for the "stale lazy chunk after a Firebase Hosting deploy" failure.
 *
 * Every route in App.jsx is `React.lazy(() => import('…'))`, so each page ships
 * as a content-hashed chunk (e.g. `Login-I0CPmIMJ.js`). After a deploy the old
 * hashes 404. `index.html` is served `no-cache` (see firebase.json), so a plain
 * reload would normally pull a fresh shell with the new hashes — EXCEPT the PWA
 * service worker precaches `index.html` and keeps serving the stale shell that
 * points at the dead chunks. So `window.location.reload()` alone loops straight
 * back into the same failed import (observed in production: 28 chunk-load
 * failures across 5 users reaching the error boundary, May 2026).
 *
 * The only reliable recovery for THAT case is to evict the service-worker
 * shell before reloading: clear Cache Storage and unregister the SW, then
 * reload so the browser fetches the live `index.html` (new chunks).
 *
 * But it is no longer the common case, and it is expensive. The SW is
 * `autoUpdate` + skipWaiting + clientsClaim (vite.config.js), so by the time a
 * page hits a dead chunk the NEW worker has usually already taken over — the
 * page is simply an old tab that has not reloaded yet (a phone tab that was in
 * the background when the update landed, or a user who tapped "Later"). A plain
 * reload fixes that: the new worker serves the new shell. Purging instead
 * unregisters that new worker and throws away its precache (~7 MB, ~580
 * files), so the next load re-downloads ALL of it, one file at a time, while
 * the user is trying to log in — minutes of a frozen-feeling site on a slow
 * Zambian mobile line. So recovery is a ladder (planChunkRecovery):
 *   1. first chunk failure          → plain reload (cheap, usually enough);
 *   2. it fails again within window → purge the SW + caches, then reload;
 *   3. it fails again after that    → stop, show the recovery card (no loop).
 *
 * Two limits on step 2 (2026-12): it never deletes what a learner saved for
 * offline (SAVED_CONTENT_CACHES), and it does nothing unless our site answers.
 *
 * Pure, dependency-injectable functions so the behaviour can be unit-tested
 * without a browser (see scripts/test-sw-recovery.mjs).
 */

/**
 * True for the family of errors a browser throws when a lazily-imported ES
 * module / Webpack-style chunk can't be fetched. Covers Chrome/Edge, Firefox,
 * Safari, and the legacy Webpack `ChunkLoadError` shape.
 */
export function isChunkLoadError(err) {
  if (!err) return false
  if (err.name === 'ChunkLoadError') return true
  const msg = String(err.message || err)
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    // Safari, when the missing file is answered with a web page. The site did
    // that for every old file, so on an iPhone or iPad a new release showed
    // "We hit a snag" instead of loading the new version (2026-12).
    /is not a valid JavaScript MIME type/i.test(msg) ||
    /Loading chunk .* failed/i.test(msg) ||
    /Loading CSS chunk .* failed/i.test(msg) ||
    // Vite's own error when a lazy page's STYLESHEET is gone after a deploy
    // (the studios import lessonStudio.css etc.). Unrecognised, it left the
    // "Try again" card up until a manual reload, and Try again cannot help.
    /Unable to preload CSS/i.test(msg)
  )
}

/**
 * Caches holding what a learner SAVED to use without internet: note pictures,
 * note readings and past papers. A purge exists to drop an old copy of the app;
 * none of these hold app code, and the learner cannot get them back offline, so
 * a purge never touches them. Before this list, one lazy page that failed to
 * load wiped every saved picture on the phone (2026-12).
 *
 * A new cache that code writes a learner's saved files to must be added here
 * and in public/boot.js (which cannot import); test:sw-recovery checks both.
 */
export const SAVED_CONTENT_CACHES = Object.freeze([
  'note-diagrams',
  'zx-note-audio-v1',
  'zx-lesson-voices-v1',
  'zx-blop-voices-v1',
  'zedexams-papers-offline',
  'zx-app-files-v1',
  'zx-teacher-books-saved-v1',
])

/**
 * Drop every Cache Storage entry except the learner's saved content
 * ({@link SAVED_CONTENT_CACHES}) and unregister all service workers. Resolves
 * once both are done (or immediately in environments without the APIs). Never
 * rejects — each side is independently best-effort so a failure clearing caches
 * still lets us unregister the SW and vice-versa.
 *
 * Dependencies are injectable for testing; in the browser they default to the
 * global `caches` and `navigator.serviceWorker`.
 */
export async function purgeServiceWorkerCaches({ cacheStorage, serviceWorker } = {}) {
  const cacheApi =
    cacheStorage ?? (typeof caches !== 'undefined' ? caches : null)
  const sw =
    serviceWorker ??
    (typeof navigator !== 'undefined' ? navigator.serviceWorker : null)

  const tasks = []

  if (cacheApi && typeof cacheApi.keys === 'function') {
    tasks.push(
      cacheApi
        .keys()
        .then((keys) => Promise.all(
          keys.filter((key) => !SAVED_CONTENT_CACHES.includes(key)).map((key) => cacheApi.delete(key)),
        ))
        .catch(() => {}),
    )
  }

  if (sw && typeof sw.getRegistrations === 'function') {
    tasks.push(
      sw
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .catch(() => {}),
    )
  }

  await Promise.allSettled(tasks)
}

/**
 * Can this device reach our site right now?
 *
 * `navigator.onLine` is only trusted when it says NO: it stays true on a phone
 * whose data bundle has run out. So the site itself is asked, for the one file
 * the service worker never answers from its own copy (its own script).
 */
export async function siteIsReachable({
  online = typeof navigator === 'undefined' || navigator.onLine !== false,
  request = typeof fetch === 'function' ? fetch : null,
  timeoutMs = 3000,
} = {}) {
  if (!online || !request) return false
  try {
    const res = await Promise.race([
      request('/sw.js', { method: 'HEAD', cache: 'no-store' }),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ])
    return Boolean(res?.ok)
  } catch {
    return false
  }
}

/**
 * Purge, but only when a fresh copy of the app can be fetched to replace what
 * is thrown away. With no internet the chunk failed for that reason, not
 * because the build is old, and unregistering the worker would leave the
 * learner with the browser's own "no internet" page in place of the app.
 */
export async function purgeIfReachable({ reachable = siteIsReachable, purge = purgeServiceWorkerCaches } = {}) {
  if (await reachable()) await purge()
}

/**
 * Recover from a chunk-load failure: purge the service-worker shell (when the
 * site can be reached), then hard reload so the next navigation pulls the live
 * `index.html` + new chunks.
 *
 * The purge is raced against a timeout so a hung `caches`/`unregister` call can
 * never strand the user on a broken page — we always reload. The reload still
 * fires even if the purge rejects.
 *
 * Dependencies injectable for testing.
 */
export async function recoverFromChunkError({ purge, reload, timeoutMs = 6000 } = {}) {
  const doPurge = purge ?? (() => purgeIfReachable())
  const doReload =
    reload ??
    (() => {
      if (typeof window !== 'undefined') window.location.reload()
    })

  await Promise.race([
    Promise.resolve()
      .then(doPurge)
      .catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ])

  doReload()
}

/**
 * sessionStorage key for the recovery ladder. Per-tab on purpose: a second tab
 * recovering on its own must not push this one straight to a purge.
 */
export const CHUNK_RECOVERY_KEY = 'zedexams:chunk-recovery'

/**
 * How long a recovery attempt counts as "recent". A repeat failure inside this
 * window means the previous step did not help, so we climb one rung. Generous
 * because the reload itself can take a long time on a slow mobile line, and a
 * failure that only comes back after the window is a NEW stale tab, which
 * deserves the cheap fix again.
 */
export const CHUNK_RECOVERY_WINDOW_MS = 2 * 60 * 1000

export const CHUNK_RELOAD = 'reload'
export const CHUNK_PURGE = 'purge'
export const CHUNK_GIVE_UP = 'give-up'

/**
 * Pure decision for a chunk-load failure.
 *
 * @param {{ now: number, previous?: { at: number, step: number } | null, windowMs?: number }} input
 * @returns {{ action: 'reload'|'purge'|'give-up', record: { at: number, step: number } | null }}
 *   `record` is what to store before acting (null for give-up: leave the stored
 *   attempt in place so the window still runs out from the last real attempt).
 */
export function planChunkRecovery({ now, previous = null, windowMs = CHUNK_RECOVERY_WINDOW_MS }) {
  const recent =
    previous &&
    Number.isFinite(previous.at) &&
    Number.isFinite(previous.step) &&
    now - previous.at >= 0 &&
    now - previous.at <= windowMs
  const lastStep = recent ? previous.step : 0
  if (lastStep <= 0) return { action: CHUNK_RELOAD, record: { at: now, step: 1 } }
  if (lastStep === 1) return { action: CHUNK_PURGE, record: { at: now, step: 2 } }
  return { action: CHUNK_GIVE_UP, record: null }
}

/** Read the stored attempt; anything unreadable counts as "no recent attempt". */
export function readChunkRecovery(storage) {
  try {
    const raw = storage?.getItem(CHUNK_RECOVERY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !Number.isFinite(parsed.at) || !Number.isFinite(parsed.step)) return null
    return { at: parsed.at, step: parsed.step }
  } catch {
    return null
  }
}

export function writeChunkRecovery(storage, record) {
  storage.setItem(CHUNK_RECOVERY_KEY, JSON.stringify(record))
}

/**
 * Run the ladder for one chunk-load failure. Returns the action taken.
 *
 * If the storage cannot be written (private mode quirks, quota) we cannot
 * remember the attempt, so we fall back to the old single behaviour — purge and
 * reload — rather than risk an unbounded loop of plain reloads.
 *
 * With no internet the ladder stops early, so the offline card shows. A plain
 * reload is still tried first when a service worker holds the app (an old tab
 * under a new worker is fixed by it, with or without internet).
 *
 * Dependencies injectable for testing.
 */
export function handleChunkLoadFailure({
  storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  now = Date.now(),
  reload = () => {
    if (typeof window !== 'undefined') window.location.reload()
  },
  recover = recoverFromChunkError,
  online = typeof navigator === 'undefined' || navigator.onLine !== false,
  controlled = typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller),
} = {}) {
  let plan
  try {
    plan = planChunkRecovery({ now, previous: readChunkRecovery(storage) })
    if (!online && (plan.action === CHUNK_PURGE || !controlled)) return CHUNK_GIVE_UP
    if (plan.record) writeChunkRecovery(storage, plan.record)
  } catch {
    if (!online) return CHUNK_GIVE_UP
    recover()
    return CHUNK_PURGE
  }
  if (plan.action === CHUNK_RELOAD) reload()
  else if (plan.action === CHUNK_PURGE) recover()
  return plan.action
}
