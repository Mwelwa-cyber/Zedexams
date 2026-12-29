/**
 * paperOfflineStore — "Save offline" for past papers.
 *
 * Saving a paper does NOT hand the learner a file. It copies the paper's
 * page files (PDF, or the scanned page images) into this device's Cache
 * Storage, inside the app, so /papers/:id can open them with no connection.
 *
 * Why Cache Storage and not the IndexedDB offline store (src/offline): that
 * store holds small JSON payloads behind a sensitivity gate; a paper is
 * megabytes of binary. Cache Storage is built for exactly that and works in
 * browsers, the installed PWA and the Capacitor WebView alike.
 *
 * Keys are synthetic same-origin URLs, `/__offline-papers/{paperId}/{path}`.
 * They are never fetched from the network — the service worker only sees a
 * request if something requests that URL, and nothing does; we read with
 * `cache.match` directly.
 *
 * Every function degrades to "not saved" rather than throwing, so a browser
 * with no Cache Storage (or private mode) just means the viewer behaves as it
 * did before this existed.
 */

const CACHE_NAME = 'zedexams-papers-offline'
const PREFIX = '/__offline-papers/'
const TITLE_HEADER = 'X-Paper-Title'

export function offlineSaveSupported() {
  return typeof caches !== 'undefined' && typeof caches.open === 'function'
}

function keyFor(paperId, path) {
  return `${PREFIX}${encodeURIComponent(paperId)}/${encodeURIComponent(path)}`
}

function prefixFor(paperId) {
  return `${PREFIX}${encodeURIComponent(paperId)}/`
}

/** Save one file (a Blob) for a paper, and the paper's name with it. Throws when the phone is full. */
export async function putPaperFile(paperId, path, blob, { title = '' } = {}) {
  if (!offlineSaveSupported() || !paperId || !path || !blob) return false
  const cache = await caches.open(CACHE_NAME)
  await cache.put(
    keyFor(paperId, path),
    new Response(blob, {
      headers: {
        'Content-Type': blob.type || 'application/octet-stream',
        // Encoded: a header takes plain letters only.
        [TITLE_HEADER]: encodeURIComponent(title),
      },
    }),
  )
  return true
}

/** A saved file (a Blob), or null when it was not saved. */
export async function getPaperFile(paperId, path) {
  if (!offlineSaveSupported() || !paperId || !path) return null
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(keyFor(paperId, path))
    return hit ? await hit.blob() : null
  } catch {
    return null
  }
}

/** Put a good file in place of a saved one, keeping its name. Does nothing for a file that is not saved. */
export async function replacePaperFile(paperId, path, blob) {
  if (!offlineSaveSupported()) return
  try {
    const hit = await (await caches.open(CACHE_NAME)).match(keyFor(paperId, path))
    if (!hit) return
    await putPaperFile(paperId, path, blob, { title: decodeURIComponent(hit.headers?.get(TITLE_HEADER) || '') })
  } catch { /* tried again at the next open */ }
}

/** The ids of every paper on this device. Reads names only, never the files. */
export async function savedPaperIds() {
  if (!offlineSaveSupported()) return new Set()
  try {
    const cache = await caches.open(CACHE_NAME)
    return new Set((await cache.keys()).map(paperIdOf).filter(Boolean))
  } catch {
    return new Set()
  }
}

function paperIdOf(req) {
  const { pathname } = new URL(req.url)
  return pathname.startsWith(PREFIX) ? decodeURIComponent(pathname.slice(PREFIX.length).split('/')[0]) : null
}

/** Whether anything is saved for this paper. */
export async function isPaperSavedOffline(paperId) {
  return Boolean(paperId) && (await savedPaperIds()).has(paperId)
}

/** Every saved paper: `{ id, title, size }`. `title` is '' for one saved before names were kept. */
export async function listSavedPapers() {
  if (!offlineSaveSupported()) return []
  const found = new Map()
  try {
    const cache = await caches.open(CACHE_NAME)
    for (const req of await cache.keys()) {
      const id = paperIdOf(req)
      const hit = id && await cache.match(req)
      if (!hit) continue
      const paper = found.get(id) || { id, title: '', size: 0 }
      paper.title = paper.title || decodeURIComponent(hit.headers?.get(TITLE_HEADER) || '')
      paper.size += (await hit.blob()).size || 0
      found.set(id, paper)
    }
  } catch { /* what was found so far */ }
  return [...found.values()]
}

/** Remove everything saved for this paper. */
export async function removePaperOffline(paperId) {
  if (!offlineSaveSupported() || !paperId) return
  try {
    const cache = await caches.open(CACHE_NAME)
    const prefix = prefixFor(paperId)
    const keys = await cache.keys()
    await Promise.all(
      keys
        .filter((req) => new URL(req.url).pathname.startsWith(prefix))
        .map((req) => cache.delete(req)),
    )
  } catch { /* nothing more to do */ }
}

/** The file paths a source (pdf or images) is made of. */
export function sourcePaths(source) {
  if (!source) return []
  if (source.kind === 'pdf') return source.path ? [source.path] : []
  if (source.kind === 'images' && Array.isArray(source.assets)) {
    return source.assets.map((a) => a?.path).filter(Boolean)
  }
  return []
}
