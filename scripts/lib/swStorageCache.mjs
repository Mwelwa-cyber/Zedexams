/**
 * Runtime caching for Firebase Storage pictures and files (the service
 * worker's `firebaseStorageCaching` rule, wired in vite.config.js).
 *
 * Why it is more than a plain CacheFirst (2026-12): a plain <img> asks for the
 * picture in `no-cors` mode, so the worker gets an OPAQUE answer (status 0,
 * bytes unreadable). The rule used to cache those for 30 days. Any later code
 * that must READ the picture (Save offline on a scanned paper, a school badge
 * drawn with crossOrigin, the image editors) was then handed the opaque copy,
 * and the browser refused it every time. A 403 or 500 answer to an <img> is
 * status 0 too, so one bad moment kept a picture broken for a month.
 *
 * So: a picture asked for in `no-cors` mode is fetched as a CORS request
 * (Storage allows every origin, see cors.json) and only a real 200 is stored.
 * If that request fails, the original one is sent as it was and its answer is
 * shown but not cached.
 *
 * The plugin functions are written into the generated sw.js as SOURCE TEXT, so
 * each must stand alone: no imports, no names from this module.
 */

/** Entries here can be opaque. sw-reload-clients.js deletes it on activation. */
export const OLD_STORAGE_CACHE = 'firebase-storage'
export const STORAGE_CACHE = 'firebase-storage-v2'

// Pictures only: an <audio> asks for byte ranges, which a rebuilt request would
// drop. workbox puts these functions on ONE LINE, so they need their semicolons
// and can hold no `//` comment.
export const readableImagePlugin = {
  requestWillFetch: async ({ request }) => {
    if (request.mode !== 'no-cors' || request.destination !== 'image') return request;
    return new Request(request.url, { mode: 'cors', credentials: 'omit' });
  },
  handlerDidError: async ({ request }) => fetch(request),
}

export const firebaseStorageCaching = {
  urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
  handler: 'CacheFirst',
  options: {
    cacheName: STORAGE_CACHE,
    expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
    cacheableResponse: { statuses: [200] },
    // One stored copy answers every way of asking. Without this a `Vary: Origin`
    // header makes a CORS read miss the copy an <img> stored.
    matchOptions: { ignoreVary: true },
    plugins: [readableImagePlugin],
  },
}
