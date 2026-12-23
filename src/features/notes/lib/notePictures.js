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
// cache rule they share. The Android app carries its own copy of them and has
// no service worker, so there is nothing to fetch there.

import { SITE_ORIGIN, isNativePlatform } from '../../../utils/runtime'
import { bundledNotePath } from './noteImageCore'
import { notePicturePaths } from './hubNote'

/** The service worker's cache for note pictures (vite.config.js). */
export const NOTE_PICTURE_CACHE = 'note-diagrams'
const AT_ONCE = 4

async function keepPicture(cache, path) {
  if (await cache.match(path)) return
  const res = await fetch(path)
  // A picture the site does not have is missing online too: nothing to save.
  // (Hosting answers an unknown address with the app's own page, a 200.)
  if (res.status === 404 || res.status === 410) return
  if (!res.ok) throw new Error(`picture ${res.status}`)
  if (!/^image\//i.test(res.headers.get('content-type') || '')) return
  // The worker stores what it fetches, but it may not be running this page yet.
  await cache.put(path, res)
}

/**
 * Fetch a note's pictures into the picture cache.
 * @returns {Promise<{failed: number, total: number}>} never rejects
 */
export async function saveNotePictures(blocks) {
  const paths = notePicturePaths(blocks)
    .map((url) => bundledNotePath(url, SITE_ORIGIN))
    .filter(Boolean)
  if (paths.length === 0 || isNativePlatform() || typeof caches === 'undefined') {
    return { failed: 0, total: paths.length }
  }
  const queue = [...new Set(paths)]
  const total = queue.length
  let failed = 0
  try {
    const cache = await caches.open(NOTE_PICTURE_CACHE)
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, total) }, async () => {
      while (queue.length > 0) {
        try {
          await keepPicture(cache, queue.shift())
        } catch {
          failed += 1
          // The connection has gone: do not wait for every other picture too.
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            failed += queue.length
            queue.length = 0
          }
        }
      }
    }))
  } catch {
    failed = total
  }
  return { failed, total }
}
