/**
 * noteAudioStore — the Listen recordings a learner has downloaded.
 *
 * A note's reading is part of the paid note (2026-12), so it is no longer
 * played from the public site. It lives in the locked Storage folder
 * `note-audio/` (storage.rules), which answers only a signed-in account with
 * an active plan or trial, or staff. The learner downloads it ONCE, here, and
 * the files are kept in the browser's Cache Storage so the reading plays
 * again without data — the reason the recordings were bundled in the app in
 * the first place (Zambian mobile data is slow and costs money).
 *
 * Why `getBlob` and not a download link: a Storage download URL carries a
 * token that works for anyone who has it, forever, so a copied link would
 * play for a learner who never paid. `getBlob` sends the learner's own
 * sign-in with the request, and the Storage rule decides.
 *
 * A copy on the device is not a key: the player asks the account's plan
 * before it plays (ReadAlong's `locked`), and a learner whose plan has ended
 * has the copy removed (`forgetReading`) the next time they open the note.
 *
 * Firebase is imported lazily: most notes are opened without Listen, and the
 * Storage SDK has no business in the reader's first paint.
 */

const CACHE_NAME = 'zx-note-audio-v1'
// Cache Storage keys must be http(s) requests; this host is never fetched.
const KEY_BASE = 'https://note-audio.zedexams.invalid/'

function keyFor(path) {
  return `${KEY_BASE}${path}`
}

function cacheApi() {
  return typeof caches !== 'undefined' && typeof caches.open === 'function' ? caches : null
}

function objectUrl(blob) {
  return URL.createObjectURL(blob)
}

/** Has this reading been downloaded? Resolves `{ audio, words }` object
 * URLs from the device's copy, or null. Never touches the network. */
export async function cachedReading(reading) {
  if (!reading?.audioPath || !reading?.wordsPath) return null
  const api = cacheApi()
  if (!api) return null
  try {
    const cache = await api.open(CACHE_NAME)
    const [a, w] = await Promise.all([cache.match(keyFor(reading.audioPath)), cache.match(keyFor(reading.wordsPath))])
    if (!a || !w) return null
    const [ab, wb] = await Promise.all([a.blob(), w.blob()])
    if (!ab.size || !wb.size) return null
    return { audio: objectUrl(ab), words: objectUrl(wb) }
  } catch {
    return null
  }
}

async function fetchBlob(path) {
  const [{ ref, getBlob }, { storage }] = await Promise.all([
    import('firebase/storage'),
    import('../../../firebase/config'),
  ])
  return getBlob(ref(storage, path))
}

/**
 * Downloads a reading from the locked Storage folder, keeps it on the device
 * when the browser allows, and resolves `{ audio, words }` object URLs.
 * Rejects when the account may not have it or the network fails.
 */
export async function downloadReading(reading) {
  if (!reading?.audioPath || !reading?.wordsPath) throw new Error('no recording')
  // Timings first: they are small, and a refusal (no plan) shows up here
  // before megabytes of audio are spent.
  const wb = await fetchBlob(reading.wordsPath)
  const ab = await fetchBlob(reading.audioPath)
  const api = cacheApi()
  if (api) {
    try {
      const cache = await api.open(CACHE_NAME)
      await Promise.all([
        cache.put(keyFor(reading.wordsPath), new Response(wb, { headers: { 'Content-Type': 'application/json' } })),
        cache.put(keyFor(reading.audioPath), new Response(ab, { headers: { 'Content-Type': 'audio/mpeg' } })),
      ])
    } catch {
      /* full or private storage: it still plays now, just not offline */
    }
  }
  return { audio: objectUrl(ab), words: objectUrl(wb) }
}

/** Removes a downloaded reading from the device (a plan that has ended). */
export async function forgetReading(reading) {
  if (!reading?.audioPath || !reading?.wordsPath) return
  const api = cacheApi()
  if (!api) return
  try {
    const cache = await api.open(CACHE_NAME)
    await Promise.all([cache.delete(keyFor(reading.audioPath)), cache.delete(keyFor(reading.wordsPath))])
  } catch {
    /* nothing kept */
  }
}
