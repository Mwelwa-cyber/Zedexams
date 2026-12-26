// src/features/notes/lib/notePictures.js
//
// Saving a note for offline saves its pictures too.
//
// The offline copy of a note is its document: the words, and only the ADDRESS
// of each picture. The pictures themselves are kept by the service worker, in
// the `note-diagrams` cache, and only once they have been seen. So a note saved
// before it was read opened with gaps where its pictures should be. This
// fetches every picture of the note into that same cache.
//
// Only the committed note pictures (public/notes) are handled: that is the one
// cache rule they share.
//
// The Android app has no service worker and carries the pictures its build came
// with. A newer one is fetched from the site into the same cache, and NoteImage
// shows that copy when neither the build nor the site can.

import { SITE_ORIGIN, isNativePlatform } from '../../../utils/runtime'
import { isPhoneFull } from '../../../shared/utils/deviceSpace'
import { bundledNotePath } from './noteImageCore'
import { notePicturePaths } from './hubNote'

/** The service worker's cache for note pictures (vite.config.js). */
export const NOTE_PICTURE_CACHE = 'note-diagrams'
const AT_ONCE = 4

const isPicture = (res) => res.ok && /^image\//i.test(res.headers.get('content-type') || '')

/** Did this picture come with the installed app? A missing one is refused or answered with the app's page. */
async function inTheApp(path) {
  try { return isPicture(await fetch(path)) } catch { return false }
}

async function fromTheSite(path) {
  const url = `${SITE_ORIGIN}${path}`
  try {
    return await fetch(url)
  } catch (err) {
    // The site answers but does not let the app read the file: it loads with
    // internet as before, and the note can still be saved.
    await fetch(url, { mode: 'no-cors' }).catch(() => { throw err })
    return null
  }
}

async function keepPicture(cache, path) {
  if (await cache.match(path)) return
  const native = isNativePlatform()
  if (native && await inTheApp(path)) return
  const res = await (native ? fromTheSite(path) : fetch(path))
  // A picture the site does not have is missing online too: nothing to save.
  // (Hosting answers an unknown address with the app's own page, a 200.)
  if (!res || res.status === 404 || res.status === 410) return
  if (!res.ok) throw new Error(`picture ${res.status}`)
  if (!isPicture(res)) return
  // The worker stores what it fetches, but it may not be running this page yet.
  await cache.put(path, res)
}

/** The copy of a picture kept on this phone, as an address for an <img>, or null. The caller frees it. */
export async function keptNotePicture(path) {
  if (!path || typeof caches === 'undefined') return null
  try {
    const hit = await (await caches.open(NOTE_PICTURE_CACHE)).match(path)
    return hit ? URL.createObjectURL(await hit.blob()) : null
  } catch {
    return null
  }
}

/**
 * Fetch a note's pictures into the picture cache (in the app, only those its
 * build does not carry). `full`: the phone has no room for them.
 * @returns {Promise<{failed: number, total: number, full?: boolean}>} never rejects
 */
export async function saveNotePictures(blocks) {
  const paths = notePicturePaths(blocks)
    .map((url) => bundledNotePath(url, SITE_ORIGIN))
    .filter(Boolean)
  if (paths.length === 0 || typeof caches === 'undefined') {
    return { failed: 0, total: paths.length }
  }
  const queue = [...new Set(paths)]
  const total = queue.length
  let failed = 0
  let full = false
  try {
    const cache = await caches.open(NOTE_PICTURE_CACHE)
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, total) }, async () => {
      while (queue.length > 0) {
        try {
          await keepPicture(cache, queue.shift())
        } catch (err) {
          failed += 1
          full = full || isPhoneFull(err)
          // No room, or no connection: do not wait for every other picture too.
          if (full || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            failed += queue.length
            queue.length = 0
          }
        }
      }
    }))
  } catch {
    failed = total
  }
  return { failed, total, full }
}
