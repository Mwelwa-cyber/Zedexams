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

export function offlineSaveSupported() {
  return typeof caches !== 'undefined' && typeof caches.open === 'function'
}

function keyFor(paperId, path) {
  return `${PREFIX}${encodeURIComponent(paperId)}/${encodeURIComponent(path)}`
}

function prefixFor(paperId) {
  return `${PREFIX}${encodeURIComponent(paperId)}/`
}

/** Save one file (a Blob) for a paper. */
export async function putPaperFile(paperId, path, blob) {
  if (!offlineSaveSupported() || !paperId || !path || !blob) return false
  const cache = await caches.open(CACHE_NAME)
  await cache.put(
    keyFor(paperId, path),
    new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream' } }),
  )
  return true
}

/**
 * An object URL for a saved file, or null when it was not saved. The caller
 * owns the URL; revoke it with URL.revokeObjectURL when finished with it.
 */
export async function getPaperFileUrl(paperId, path) {
  if (!offlineSaveSupported() || !paperId || !path) return null
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(keyFor(paperId, path))
    if (!hit) return null
    return URL.createObjectURL(await hit.blob())
  } catch {
    return null
  }
}

/** Whether anything is saved for this paper. */
export async function isPaperSavedOffline(paperId) {
  if (!offlineSaveSupported() || !paperId) return false
  try {
    const cache = await caches.open(CACHE_NAME)
    const prefix = prefixFor(paperId)
    const keys = await cache.keys()
    return keys.some((req) => new URL(req.url).pathname.startsWith(prefix))
  } catch {
    return false
  }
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
