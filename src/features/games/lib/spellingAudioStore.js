/**
 * Spelling word sounds, KEPT ON THE DEVICE.
 *
 * `spellingSpeech.js` warms a word by handing its pre-generated file to an
 * `<audio preload="auto">` element. That is a request, not a download: iOS
 * Safari ignores `preload` outright, and Android Chrome on Data Saver (common
 * on Zambian prepaid data) stops at the metadata. So on exactly the phones the
 * warming was written for, the "warmed" word was often still a cold Storage
 * round trip at the moment the child pressed — and nothing outlived the tab,
 * so every new visit paid for every word again.
 *
 * This module makes the warm real and lasting:
 *
 *   • The file's BYTES are fetched (`fetch`, CORS — the bucket's cors.json
 *     allows any origin to GET) and handed to the element as a `blob:` URL,
 *     which plays with no network at all.
 *   • The response is kept in Cache Storage under its full URL, so the next
 *     round — tomorrow, offline, after the tab was closed — finds it on the
 *     phone. The URL carries the `?v=` stamp `generateSpellingAudio` writes,
 *     so a re-voiced word is a NEW key and the old recording is never replayed.
 *
 * Cache Storage is used directly rather than through the service worker
 * because the Android app has NO service worker (Capacitor serves the bundle
 * itself; see src/main.jsx) and the website's SW only caches
 * firebasestorage.googleapis.com, not the storage.googleapis.com host the
 * spelling files are served from. One page-level store covers both.
 *
 * Only pre-generated FILES come through here. A live-synthesised word is
 * already a `blob:` URL from `utils/tts` and costs the learner one of their
 * sixty daily calls; storing it would be a cost decision, not a speed one.
 *
 * Everything here resolves '' / false rather than throwing. A store that
 * cannot be used (no Cache Storage, storage disabled, a refused fetch) just
 * means the word plays from its URL exactly as it did before.
 */

/** Bump the suffix to abandon every stored clip at once. */
export const AUDIO_CACHE = 'zedexams-spelling-audio-v1'

/**
 * The 879-word Grade 7 bank is ~15 KB a word, so the whole bank is ~13 MB.
 * The cap holds more than one grade's bank and still trims a phone that has
 * played its way through several.
 */
export const MAX_STORED = 1200

/** A single word is a few KB; anything this large is not a word clip. */
const MAX_CLIP_BYTES = 2 * 1024 * 1024

/** How long one download may take before the word falls back to its URL. */
const FETCH_TIMEOUT_MS = 15000

/**
 * After this many downloads fail in a row (a CORS refusal, a captive portal),
 * stop trying for the rest of the visit. Without it every word would pay for a
 * failed fetch BEFORE falling back to the URL — slower than not storing at all.
 */
const MAX_FAILURES_IN_A_ROW = 3

let failuresInARow = 0
let storeBroken = false
let trimmedThisVisit = false

function cacheApi() {
  try {
    if (typeof window === 'undefined') return null
    const api = window.caches
    return api && typeof api.open === 'function' ? api : null
  } catch {
    // Some browsers throw on ACCESS when storage is disabled for the origin.
    return null
  }
}

/** Can a word be fetched and kept on this device at all? */
export function audioStoreAvailable() {
  return !storeBroken
    && failuresInARow < MAX_FAILURES_IN_A_ROW
    && !!cacheApi()
    && typeof fetch === 'function'
    && typeof URL !== 'undefined'
    && typeof URL.createObjectURL === 'function'
}

async function openStore() {
  try {
    return await cacheApi().open(AUDIO_CACHE)
  } catch {
    storeBroken = true
    return null
  }
}

function looksLikeAudio(response) {
  const type = String(response.headers?.get?.('content-type') || '').toLowerCase()
  // Storage serves `audio/mpeg`; an object uploaded without a type comes back
  // as octet-stream and still plays. An HTML error page does not.
  return !type || type.startsWith('audio/') || type.startsWith('application/octet-stream')
}

async function blobUrlFrom(response) {
  const blob = await response.blob()
  if (!blob || !blob.size || blob.size > MAX_CLIP_BYTES) return ''
  return URL.createObjectURL(blob)
}

async function download(url) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null
  try {
    // No cookies, no credentials: the file is public, and asking for
    // credentials would make every cross-origin response need stricter CORS.
    return await fetch(url, { mode: 'cors', credentials: 'omit', signal: controller?.signal })
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Keep the store under its cap, oldest first. Once a visit is plenty. */
async function trim(store) {
  if (trimmedThisVisit) return
  trimmedThisVisit = true
  try {
    const keys = await store.keys()
    const extra = keys.length - MAX_STORED
    for (let i = 0; i < extra; i += 1) await store.delete(keys[i])
  } catch { /* a store we cannot trim still plays */ }
}

/**
 * A `blob:` URL for this file — from the device if it is already there,
 * otherwise downloaded and kept. Resolves '' when it cannot be had, and the
 * caller plays the plain URL instead.
 *
 * The caller owns the returned URL and must revoke it when it lets the clip
 * go (`spellingSpeech.js` does, on eviction).
 */
export async function storedAudioUrl(url) {
  const src = String(url || '').trim()
  if (!src || !audioStoreAvailable()) return ''
  const store = await openStore()
  if (!store) return ''

  try {
    const held = await store.match(src)
    if (held) {
      const local = await blobUrlFrom(held)
      if (local) return local
      // An empty or corrupt entry: forget it and download it again.
      try { await store.delete(src) } catch { /* gone already */ }
    }
  } catch { /* a failed read is a miss */ }

  let response
  try {
    response = await download(src)
  } catch {
    failuresInARow += 1
    return ''
  }
  // An opaque or failed response cannot be read or trusted; play the URL.
  if (!response || !response.ok || response.type === 'opaque' || !looksLikeAudio(response)) {
    failuresInARow += 1
    return ''
  }
  failuresInARow = 0

  try {
    await store.put(src, response.clone())
    trim(store)
  } catch {
    // Quota full, private mode: the word still plays from the bytes we have.
  }
  try {
    return await blobUrlFrom(response)
  } catch {
    return ''
  }
}

/**
 * Forget a stored file that would not play — a truncated download, a decode
 * failure — so the next round downloads it fresh instead of failing again.
 */
export async function forgetStoredAudio(url) {
  const src = String(url || '').trim()
  if (!src || !cacheApi()) return
  try {
    const store = await openStore()
    if (store) await store.delete(src)
  } catch { /* nothing to forget */ }
}

/** Test seam: the module's per-visit counters. */
export function _resetAudioStoreForTests() {
  failuresInARow = 0
  storeBroken = false
  trimmedThisVisit = false
}
