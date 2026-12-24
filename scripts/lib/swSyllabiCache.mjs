/**
 * Runtime caching for the two syllabus files (public/syllabi/*.json), wired in
 * vite.config.js. Checked by scripts/test-sw-storage-cache.mjs.
 *
 * They are 2.1 MB and 1.3 MB, and only teachers open them, so they are not in
 * the precache. The saved copy answers at once, so a teacher who has opened a
 * syllabus once can read it with no connection, and the worker fetches the
 * file again behind it, so a corrected syllabus shows on the next visit.
 */
export const syllabiCaching = {
  urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/syllabi\/[^/]+\.json$/.test(url.pathname),
  handler: 'StaleWhileRevalidate',
  options: {
    cacheName: 'syllabi',
    expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 120 },
    cacheableResponse: { statuses: [200] },
  },
}
