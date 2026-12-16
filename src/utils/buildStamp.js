/**
 * Which commit built the page that is running — read from index.html, NOT
 * from the JS bundle.
 *
 * ## Why the sha lives in the HTML
 *
 * It used to be inlined into the bundle as `import.meta.env.VITE_BUILD_SHA`
 * (by utils/buildId and utils/sentry). The sha changes on EVERY deploy, so the
 * chunks holding it got a new content hash on every deploy, and so did every
 * chunk that imports them, statically or through Vite's preload map — about
 * 320 of the ~730 hashed files, ~5 MB uncompressed, measured by diffing the
 * asset lists of consecutive Deploy Hosting runs (#3112 → #3113 → #3114 on
 * 2026-12-16; #3113 touched only functions/ and package.json and still renamed
 * 318 precached files).
 *
 * Every renamed file is a new precache URL, and Workbox installs a new
 * service worker by fetching new precache URLs ONE AT A TIME. So each deploy,
 * whatever it changed, made every open device re-download ~320 files in
 * sequence — a minute or two on a Zambian mobile line, with the connection
 * busy the whole time, which users saw as the site freezing after an update.
 *
 * index.html is revisioned on every deploy anyway (it is not content-hashed),
 * so carrying the sha there costs nothing extra: a deploy that changes no
 * frontend code now renames no JS at all.
 *
 * vite.config.js (buildStampMeta) writes the tag at build time from the same
 * VITE_BUILD_SHA the deploy workflows stamp. test:build-stamp-outside-bundle
 * fails if any module under src/ reads VITE_BUILD_SHA again.
 */

/** `<meta name="…">` that carries the build commit. */
export const BUILD_META_NAME = 'zedexams-build'

/** A commit sha as git prints it: 7–40 hex characters. */
const SHA_PATTERN = /^[0-9a-f]{7,40}$/i

/**
 * The full commit sha from the page's build meta tag, or '' when there is
 * none (local dev, tests, the smoke build, any page without a document).
 * Never throws: an unreadable stamp is a missing stamp, and the callers
 * already degrade a missing sha to the 'dev' placeholder.
 *
 * @param {{ querySelector?: Function } | null} [doc] injectable for tests
 * @returns {string}
 */
export function readBuildSha(doc = typeof document !== 'undefined' ? document : null) {
  try {
    const value = doc
      ?.querySelector?.(`meta[name="${BUILD_META_NAME}"]`)
      ?.getAttribute?.('content')
    const sha = typeof value === 'string' ? value.trim() : ''
    return SHA_PATTERN.test(sha) ? sha : ''
  } catch {
    return ''
  }
}
