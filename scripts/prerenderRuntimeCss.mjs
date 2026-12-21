/**
 * Undo the render-blocking styles that the BOOT adds to a prerendered page.
 *
 * prerender.mjs snapshots each page after the app has booted in headless
 * Chrome, so the snapshot also keeps two things the browser changed while it
 * booted. On a visitor's phone both of them block the first paint, which is
 * what PageSpeed listed as "render-blocking requests" on the home page
 * (21 Dec 2026, est. savings 750 ms):
 *
 *  1. The Google Fonts stylesheet. The shell ships it as
 *     <link id="zed-fonts" media="print"> so it downloads without blocking
 *     paint, and /boot.js switches it to media="all" once it has loaded. The
 *     snapshot was taken after that switch, so every prerendered page shipped
 *     media="all": a render-blocking request to fonts.googleapis.com, the
 *     exact cost the shell's media="print" exists to avoid.
 *     restoreShellFontsMedia() puts the shell's own value back; boot.js
 *     promotes it again on the visitor's device as it always did.
 *
 *  2. Lazy chunks' stylesheets. While the page boots, Vite's preload helper
 *     adds <link rel="stylesheet"> for each lazy chunk it loads (the focus
 *     timer, the slot reminders, the survey sheet, the studio feedback prompt,
 *     the learner popup theme…). Those hosts render nothing for a signed-out
 *     visitor, yet each of their files was baked into the snapshot as one more
 *     render-blocking request. pruneRuntimeStylesheets() (run INSIDE the page,
 *     before the snapshot) drops a stylesheet the shell didn't ship when none
 *     of its rules matches anything in the page. A stylesheet that does style
 *     something in the prerendered markup is KEPT (prerenderLocalLinks.mjs
 *     keeps those links on purpose, so markup that needs a lazy chunk's CSS
 *     still gets it). When the chunk loads on the visitor's device, Vite's
 *     preload helper finds no link for its CSS and adds it, exactly as on any
 *     page that wasn't prerendered.
 *
 * Pure enough to test under plain node (test:prerender-runtime-css).
 */

/**
 * The media value the built shell gives #zed-fonts, or null if the shell has
 * no such link (nothing to restore then).
 *
 * @param {string} shellHtml  dist/index.html as Vite built it (dist/app.html)
 * @returns {string|null}
 */
export function shellFontsMedia(shellHtml) {
  const tag = String(shellHtml || '').match(/<link\b[^>]*\bid=(["'])zed-fonts\1[^>]*>/i)
  if (!tag) return null
  const media = tag[0].match(/\bmedia=(["'])([^"']*)\1/i)
  return media ? media[2] : null
}

/**
 * Root-relative stylesheet hrefs the built shell links itself (the entry CSS).
 * These are never pruned.
 *
 * @param {string} shellHtml
 * @returns {string[]}
 */
export function shellStylesheetHrefs(shellHtml) {
  const out = []
  const tags = String(shellHtml || '').match(/<link\b[^>]*>/gi) || []
  for (const tag of tags) {
    if (!/\brel=(["'])stylesheet\1/i.test(tag)) continue
    const href = tag.match(/\bhref=(["'])([^"']*)\1/i)
    if (href && href[2].startsWith('/')) out.push(href[2].split(/[?#]/)[0])
  }
  return out
}

/**
 * Runs in the page (puppeteer serialises it), so it must not use anything
 * from outside its own body.
 *
 * Restores #zed-fonts to the shell's media value and removes every
 * same-origin /assets/ stylesheet the shell didn't ship whose rules match no
 * element in the document. Conservative on purpose: a sheet whose rules can't
 * be read, or a selector that can't be tested, counts as USED and is kept.
 *
 * @param {{ shellHrefs: string[], fontsMedia: string|null }} opts
 * @returns {{ removed: string[], kept: string[], fontsMedia: string|null }}
 */
export function pruneRuntimeStylesheets(opts) {
  const shellHrefs = new Set((opts && opts.shellHrefs) || [])
  const fontsMedia = opts ? opts.fontsMedia : null
  const removed = []
  const kept = []

  if (fontsMedia) {
    const fonts = document.getElementById('zed-fonts')
    if (fonts) fonts.setAttribute('media', fontsMedia)
  }

  // A selector minus its pseudo-classes and pseudo-elements, so `.x:hover` and
  // `.x::before` are tested as `.x`. Dropping a :not(...) only widens the
  // match, which errs on the side of keeping the sheet.
  const probe = (selector) => selector
    .replace(/::?[a-zA-Z-]+\((?:[^()]|\([^()]*\))*\)/g, '')
    .replace(/::?[a-zA-Z-]+/g, '')
    .trim()

  // Split a selector list on its TOP-LEVEL commas only, so the commas inside
  // :is(a, b) or :-webkit-any(a, b) don't cut a selector in half.
  const splitList = (text) => {
    const parts = []
    let depth = 0
    let start = 0
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i]
      if (ch === '(') depth += 1
      else if (ch === ')') depth = Math.max(0, depth - 1)
      else if (ch === ',' && depth === 0) {
        parts.push(text.slice(start, i))
        start = i + 1
      }
    }
    parts.push(text.slice(start))
    return parts
  }

  const matchesSomething = (selectorText) => {
    for (const part of splitList(String(selectorText || ''))) {
      const p = probe(part)
      // `*`, `html`, `:root` and the like (or a selector that probes to
      // nothing) can't tell us the sheet is unused — treat as used.
      if (!p || /^(\*|html|body)$/i.test(p)) return true
      try {
        if (document.querySelector(p)) return true
      } catch {
        return true
      }
    }
    return false
  }

  const rulesUsed = (rules) => {
    for (const rule of Array.from(rules || [])) {
      if (rule.selectorText !== undefined) {
        if (matchesSomething(rule.selectorText)) return true
      } else if (rule.cssRules) {
        // @media / @supports / @layer: look inside.
        if (rulesUsed(rule.cssRules)) return true
      }
      // @keyframes, @font-face, @property: style nothing by themselves.
    }
    return false
  }

  for (const link of Array.from(document.querySelectorAll('link[rel="stylesheet"]'))) {
    let path
    try {
      const url = new URL(link.getAttribute('href') || '', location.href)
      if (url.origin !== location.origin) continue
      path = url.pathname
    } catch {
      continue
    }
    if (!path.startsWith('/assets/') || shellHrefs.has(path)) continue
    let rules = null
    try { rules = link.sheet && link.sheet.cssRules } catch { rules = null }
    if (!rules || rulesUsed(rules)) {
      kept.push(path)
      continue
    }
    link.remove()
    removed.push(path)
  }

  return { removed, kept, fontsMedia }
}
