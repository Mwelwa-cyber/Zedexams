/**
 * The Android app's own copies of files it has already downloaded: past papers
 * and quiz pictures.
 *
 * The website has a service worker that keeps these for 30 days
 * (scripts/lib/swStorageCache.mjs). The app has none, and Firebase Storage
 * marks most files "ask again every time", so the app went back to the network
 * for a paper each time it was opened. On the website nothing here runs.
 *
 * This is not "Save offline". What a learner saves on purpose stays until they
 * remove it (features/papers/lib/paperOfflineStore.js); these copies are the
 * app's own, the oldest leave first, and losing one only means a download.
 */
import { isNativePlatform } from '../../utils/runtime.js'

const CACHE_NAME = 'zx-app-files-v1'
const PREFIX = '/__app-files/'
const KEPT_AT = 'X-Kept-At'
const SIZE = 'X-Size'
const FROM = 'X-From'

export const MAX_FILES = 200
export const MAX_BYTES = 60 * 1024 * 1024
/** One file bigger than this would push out everything else. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

const STORAGE_HOST = 'https://firebasestorage.googleapis.com/'

export function appKeepsFiles() {
  return isNativePlatform() && typeof caches !== 'undefined' && typeof caches.open === 'function'
}

/** Only our own uploaded files. Everything else is in the app or not ours to keep. */
export function isStorageFile(url) {
  return typeof url === 'string' && url.startsWith(STORAGE_HOST)
}

const keyFor = (name) => `${PREFIX}${encodeURIComponent(name)}`
const keptAt = (res) => Number(res?.headers.get(KEPT_AT)) || 0

/**
 * A kept file, or null.
 *
 * @param {string} name What it was kept as: its address, or a paper file's path.
 * @returns {Promise<{blob: Blob, from: string}|null>} `from`: the address it came from.
 */
export async function keptFile(name) {
  if (!name || !appKeepsFiles()) return null
  try {
    const hit = await (await caches.open(CACHE_NAME)).match(keyFor(name))
    if (!hit || Date.now() - keptAt(hit) > MAX_AGE_MS) return null
    return { blob: await hit.blob(), from: decodeURIComponent(hit.headers.get(FROM) || '') }
  } catch {
    return null
  }
}

export async function dropKeptFile(name) {
  if (!name || !appKeepsFiles()) return
  try { await (await caches.open(CACHE_NAME)).delete(keyFor(name)) } catch { /* it ages out */ }
}

// One write at a time, so two pictures arriving together count each other.
let writing = Promise.resolve()

/** Keep a file. Never throws: with no room, the next open downloads it again. */
export function keepFile(name, blob, from = name) {
  if (!name || !blob?.size || blob.size > MAX_FILE_BYTES || !appKeepsFiles()) return Promise.resolve(false)
  writing = writing.then(() => write(name, blob, from)).catch(() => false)
  return writing
}

async function write(name, blob, from) {
  const cache = await caches.open(CACHE_NAME)
  await makeRoom(cache, keyFor(name), blob.size)
  await cache.put(keyFor(name), new Response(blob, {
    headers: {
      'Content-Type': blob.type || 'application/octet-stream',
      [KEPT_AT]: String(Date.now()),
      [SIZE]: String(blob.size),
      [FROM]: encodeURIComponent(from),
    },
  }))
  return true
}

async function makeRoom(cache, key, size) {
  const kept = []
  for (const req of await cache.keys()) {
    const res = await cache.match(req)
    if (!res) continue
    kept.push({ req, key: new URL(req.url).pathname, at: keptAt(res), size: Number(res.headers.get(SIZE)) || 0 })
  }
  const others = kept.filter((file) => file.key !== key).sort((a, b) => a.at - b.at)
  let bytes = others.reduce((sum, file) => sum + file.size, size)
  let count = others.length + 1
  for (const file of others) {
    if (bytes <= MAX_BYTES && count <= MAX_FILES && Date.now() - file.at <= MAX_AGE_MS) break
    await cache.delete(file.req)
    bytes -= file.size
    count -= 1
  }
}

/** Download a file in a form that can be kept. */
export async function downloadFile(url, options = {}) {
  const res = await fetch(url, { mode: 'cors', ...options })
  if (!res.ok) throw new Error(`file ${res.status}`)
  return res.blob()
}

/**
 * Keep a picture that has just been shown. `force-cache`: the WebView still
 * holds what it drew a moment ago, so this normally costs no download.
 */
export async function keepShownPicture(url, name = url) {
  if (!appKeepsFiles() || !isStorageFile(url)) return false
  try {
    return await keepFile(name, await downloadFile(url, { cache: 'force-cache' }), url)
  } catch {
    return false
  }
}

/**
 * Get a picture ready before it is shown, in the app. False: not ours to keep,
 * so the caller warms the browser's own cache as it always has.
 */
export function keepAhead(url) {
  if (!appKeepsFiles() || !isStorageFile(url)) return false
  void keptFile(url)
    .then(async (kept) => { if (!kept) await keepFile(url, await downloadFile(url)) })
    .catch(() => { /* it loads when it is shown */ })
  return true
}
