import { keepAhead } from '../../../../shared/utils/appFileStore'

/**
 * Start downloading (and decoding) images before they are on screen.
 *
 * Fire-and-forget: a failure is silent because the question's own <img> will
 * try again and show its own fallback. Each URL is requested once per page
 * load, so calling this on every question change costs nothing after the first.
 * Holding the Image objects keeps the decoded bitmap alive for the next render.
 */
const requested = new Map()

export function preloadImages(urls) {
  if (typeof Image === 'undefined') return
  ;(Array.isArray(urls) ? urls : []).forEach((url) => {
    if (!url || requested.has(url)) return
    if (keepAhead(url)) { requested.set(url, null); return }
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    requested.set(url, img)
    // Bound the memory: a 60-question paper is a handful of distinct pages,
    // but never let this grow without limit across a long session.
    if (requested.size > 24) requested.delete(requested.keys().next().value)
  })
}
