/**
 * Remove the prerender machine's own address from a snapshot.
 *
 * prerender.mjs snapshots each page from a Vite preview server on
 * http://127.0.0.1:<random port>. While the page boots, Vite's preload helper
 * adds <link rel="modulepreload"> and <link rel="stylesheet"> tags for the lazy
 * chunks it loads (the popup hosts, the focus timer, …), and the browser
 * reports their href as an ABSOLUTE URL on that preview server. The snapshot
 * used to keep them as they were, so every prerendered page shipped tags like
 *   <link rel="stylesheet" href="http://127.0.0.1:35539/assets/SurveySheet-….css">
 * A visitor's browser then tried to fetch them from its own machine: the
 * stylesheets are render-blocking until that fails, and PageSpeed counted them
 * among the "render-blocking requests" on the home page (Dec 2026).
 *
 * The fix, per tag:
 *   - modulepreload: dropped. It is only a download hint; Vite adds it again,
 *     with the right address, when the chunk is actually needed.
 *   - anything else (stylesheets): made root-relative ("/assets/…"), so a page
 *     whose prerendered markup needs a lazy chunk's CSS still gets it. Vite's
 *     preload helper looks for link[href="/assets/…"], so it won't add a twin.
 * Finally every other occurrence of the preview origin is made root-relative.
 *
 * Pure string work so it tests under plain node (test:prerender-local-links).
 *
 * @param {string} html     the snapshot
 * @param {string} origin   the preview server origin, e.g. http://127.0.0.1:35539
 * @returns {string}
 */
export function stripPreviewOrigin(html, origin) {
  if (!origin) return html
  const base = origin.replace(/\/+$/, '')
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const linkTag = new RegExp(`<link\\b[^>]*\\bhref=(["'])${escaped}(/[^"']*)\\1[^>]*>`, 'gi')
  let out = html.replace(linkTag, (tag) => {
    if (/\brel=(["'])modulepreload\1/i.test(tag)) return ''
    return tag.split(base + '/').join('/')
  })
  out = out.split(base + '/').join('/')
  out = out.split(base).join('/')
  return out
}

/**
 * Does the snapshot still mention the preview origin? prerender.mjs fails the
 * route if it does, so a new kind of leak can't ship silently.
 *
 * @param {string} html
 * @param {string} origin
 */
export function mentionsPreviewOrigin(html, origin) {
  if (!origin) return false
  return html.includes(origin.replace(/\/+$/, ''))
}
