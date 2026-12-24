/**
 * Static prerendering of the public, indexable routes (SEO follow-up).
 *
 * ZedExams is a pure client-rendered SPA. Googlebot *can* render JS, but on
 * a young, low-authority domain the two-pass render queue is slow and
 * unreliable — which showed up in Search Console first as "Discovered –
 * currently not indexed" and then as "Duplicate without user-selected
 * canonical" across the marketing/content pages. This script boots the
 * already-built app in headless Chrome, lets React + react-helmet-async
 * paint each route, and snapshots the resulting HTML to disk so crawlers get
 * real content + the correct per-route <title>/<meta>/<link rel=canonical>
 * on the very first fetch, before any JS runs.
 *
 * The route list lives in scripts/prerenderRoutes.mjs (a puppeteer-free module
 * so the CI route test can import it). Anything advertised in sitemap.xml MUST
 * be in that list — otherwise the route falls back to the canonical-less SPA
 * shell and Google files it as a duplicate of the homepage.
 *
 * Design decisions (see also the PR description):
 *
 *  - It runs AFTER `vite build`, never as part of it. `npm run build` stays
 *    Chromium-free so Android/Capacitor builds and lint-only CI don't pull a
 *    browser. Only `deploy-hosting.yml` runs this step.
 *
 *  - We DO prerender "/" (the homepage) — into dist/index.html — so crawlers,
 *    social scrapers, and slow cold mobile loads get real content + the correct
 *    self-canonical on the first fetch instead of a blank SPA shell (real-user
 *    p75 FCP/LCP on "/" was several seconds). The old reason for skipping it was
 *    that dist/index.html doubled as the SPA fallback for every route without
 *    its own file, so baking canonical="/" into it poisoned those fallback
 *    routes. We break that coupling here: BEFORE prerendering "/", we copy the
 *    neutral, canonical-less shell to dist/app.html, and firebase.json's `**`
 *    fallback now points at /app.html. So fallback routes still get a neutral
 *    shell; only a literal request to "/" gets the homepage snapshot.
 *
 *  - Data-driven public pages (/games, /games/leaderboard, /status) ARE
 *    prerendered. They read live Firestore at runtime, which is refused
 *    here, so the snapshot holds the page's chrome with what the app itself
 *    carries (or, on /status, its waiting words), and the correct
 *    head/canonical. The live body re-renders on client boot and on
 *    Google's JS pass.
 *
 *  - /papers is saved WITH its papers, and every paper gets a page of its own
 *    (head only) and a line in sitemap-papers.xml, when the published list can
 *    be read with the deploy account. When it cannot, that part is skipped with
 *    a warning. See prerenderPapers.mjs.
 *
 *  - We keep createRoot (no switch to hydrateRoot). The client throws the
 *    snapshot away and re-renders on boot — a sub-frame flash we accept in
 *    exchange for zero hydration-mismatch risk across theme/auth/i18n state.
 *
 * Firebase Hosting serves dist/<route>/index.html for a request to /<route>
 * (directory index); firebase.json sets `trailingSlash: false` so the
 * no-slash sitemap URLs are served without a redirect.
 */

import { preview } from 'vite'
import puppeteer from 'puppeteer'
import { mkdirSync, writeFileSync, existsSync, copyFileSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRouteList } from './prerenderRoutes.mjs'
import { MIN_ROOT_TEXT, prerenderRouteWithRetry } from './prerenderRetry.mjs'
import { stripPreviewOrigin, mentionsPreviewOrigin } from './prerenderLocalLinks.mjs'
import {
  ANSWERED_ON_THIS_BROWSER, BLOCKED_WHILE_SAVING, LIVE_DATA, WAITS_FOR_LIVE_DATA, cleanSavedPage, loadsRecaptcha,
} from './prerenderCleanup.mjs'
import { paperPages, papersSeed, papersSitemap, usablePapers } from './prerenderPapers.mjs'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { pruneRuntimeStylesheets, shellFontsMedia, shellStylesheetHrefs } from './prerenderRuntimeCss.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
// PRERENDER_DIST: another build of the same tree, to try this out by hand.
const DIST = process.env.PRERENDER_DIST ? resolve(process.env.PRERENDER_DIST) : join(ROOT, 'dist')

// Per-route navigation/render timeout. The visible-text floor (MIN_ROOT_TEXT)
// and the attempt budget moved to prerenderRetry.mjs, next to the policy that
// enforces them, so the node test drives the same constants the deploy does.
const NAV_TIMEOUT_MS = 30_000

/** Map a route to the dist file path Firebase serves as its directory index. */
function outputPathFor(route) {
  return join(DIST, route.replace(/^\//, ''), 'index.html')
}

const PAPERS_READ_MS = 20_000

/**
 * The published papers, or [] with a warning. Never throws: a failed read must
 * not stop a deploy. PRERENDER_PAPERS_FILE reads a saved list by hand instead.
 */
async function readPublishedPapers() {
  try {
    if (process.env.PRERENDER_PAPERS_FILE) {
      return usablePapers(JSON.parse(readFileSync(process.env.PRERENDER_PAPERS_FILE, 'utf8')))
    }
    if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) throw new Error('no deploy account here')
    const sdk = await loadAdminSdk()
    const app = sdk.initializeApp({ credential: sdk.applicationDefault(), projectId: 'examsprepzambia' }, 'prerender')
    let timer
    try {
      const snap = await Promise.race([
        sdk.getFirestore(app).doc('pastPapersIndex/published').get(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('no answer in time')), PAPERS_READ_MS) }),
      ])
      const papers = usablePapers(snap.data()?.papers)
      if (!papers.length) throw new Error('the list is empty')
      return papers
    } finally {
      clearTimeout(timer)
      await sdk.deleteApp(app).catch(() => {})
    }
  } catch (err) {
    console.warn(`::warning::[prerender] could not read the published papers (${err.message}). /papers is saved without them, and no paper gets its own page.`)
    return []
  }
}

async function launchBrowser() {
  return puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      // Headless/backgrounded pages get their timers and requestAnimationFrame
      // heavily throttled. react-helmet-async flushes head tags (title,
      // canonical, og:*) on an rAF tick, so throttling can delay the canonical
      // landing in <head> past our settle window — which surfaced as an
      // intermittent `canonical "null"` failure on the smallest route
      // (/grade-12's tiny "coming soon" page hit the content gate before the
      // head flush). Keep the renderer foregrounded so the flush is prompt.
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  })
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) {
    console.error('[prerender] dist/index.html not found — run `npm run build` first.')
    process.exit(1)
  }

  // The canonical-less SPA shell is dist/app.html. `vite build` writes it
  // (appShellCopy in vite.config.js) so the service worker can precache it, and
  // it must stay that exact file: on a second run index.html is already the
  // homepage snapshot. The copy here covers a dist/ built without it, BEFORE
  // we prerender "/" over dist/index.html below. Firebase Hosting's `**` fallback
  // now points at /app.html (see firebase.json), so every route without its own
  // prerendered file gets this neutral shell — never the homepage's content or
  // its canonical="/" (which is exactly the duplicate-canonical poisoning we
  // avoided by NOT prerendering "/" before). The homepage itself is served from
  // dist/index.html, which "/" overwrites with a real snapshot in the loop.
  if (!existsSync(join(DIST, 'app.html'))) {
    copyFileSync(join(DIST, 'index.html'), join(DIST, 'app.html'))
    console.log('[prerender] saved neutral SPA shell → dist/app.html (Hosting ** fallback)')
  }

  // What the built shell itself ships, so the snapshots can be put back to it:
  // the Google Fonts link's non-blocking media value, and the stylesheets the
  // shell links (never pruned). See prerenderRuntimeCss.mjs.
  const shellHtml = readFileSync(join(DIST, 'app.html'), 'utf8')
  const runtimeCssOpts = {
    shellHrefs: shellStylesheetHrefs(shellHtml),
    fontsMedia: shellFontsMedia(shellHtml),
  }

  // "/" is prerendered LAST, on purpose. The Vite preview server serves
  // dist/index.html as the live SPA fallback for every route it renders, so if we
  // overwrote it with the homepage snapshot (which carries a baked canonical="/")
  // up front, every subsequent route would read that canonical off the served
  // <head> and fail its gate. Rendering "/" last keeps the neutral shell live
  // until the very end. Anonymous "/" renders <Marketing/> with
  // <SeoHelmet path="/">, so it satisfies the same content + canonical gates;
  // outputPathFor('/') resolves to dist/index.html.
  const routes = [...buildRouteList(), '/']
  console.log(`[prerender] ${routes.length} route(s):`, routes.join(', '))

  const papers = await readPublishedPapers()
  const seededAt = Date.now()

  const server = await preview({
    root: ROOT,
    build: { outDir: DIST },
    preview: { port: 0, strictPort: false, host: '127.0.0.1' },
  })
  const base = server.resolvedUrls.local[0].replace(/\/$/, '')
  console.log(`[prerender] preview server at ${base}`)

  let browser = await launchBrowser()

  // One page per attempt: renderRoute opens its own page and closes it in a
  // finally, so a retry always starts clean instead of reusing the page that
  // stalled. WHEN to retry — and the SEO gates a snapshot must clear before it
  // is written — live in prerenderRetry.mjs, which is puppeteer-free so
  // scripts/test-prerender-retry.mjs can drive the real deploy-blocking policy
  // without launching Chromium.
  const renderRoute = async (route) => {
    if (!browser.connected) {
      browser = await launchBrowser()
    }
    const page = await browser.newPage()
    try {
      await page.setRequestInterception(true)
      page.on('request', (req) => {
        const url = req.url()
        const live = LIVE_DATA.test(url)
        if (live && WAITS_FOR_LIVE_DATA.includes(route)) return
        const done = live || BLOCKED_WHILE_SAVING.test(url) ? req.abort() : req.continue()
        done.catch(() => {}) // the page may already be closed
      })
      await page.evaluateOnNewDocument((answered, list) => {
        for (const [key, value] of Object.entries(answered)) localStorage.setItem(key, value)
        if (list) sessionStorage.setItem('zx_published_papers_v1', list)
      }, ANSWERED_ON_THIS_BROWSER, papers.length ? JSON.stringify({ at: seededAt, papers }) : null)
      await page.goto(`${base}${route}`, {
        waitUntil: 'domcontentloaded',
        timeout: NAV_TIMEOUT_MS,
      })
      // Wait until React has painted real content into #root AND
      // react-helmet-async has flushed the per-route canonical into <head>.
      // We avoid networkidle because dummy/real Firestore keeps a long-poll
      // open that never goes idle. Gating on the canonical (not just text
      // length) is what makes this reliable: every prerendered route renders
      // a <SeoHelmet path="…">, so a present canonical is the precise signal
      // that the head has been written. Waiting on text alone let the tiny
      // "coming soon" route snapshot a default-shell head (correct-looking
      // title from index.html, but a null canonical) before Helmet's rAF
      // flush ran — an intermittent build break.
      await page.waitForFunction(
        (min) => {
          const root = document.getElementById('root')
          const hasText = !!root && (root.innerText || '').trim().length >= min
          const canonical = document.querySelector('link[rel="canonical"]')
          return hasText && !!canonical?.getAttribute('href')
        },
        { timeout: NAV_TIMEOUT_MS },
        MIN_ROOT_TEXT,
      )
      // Give a page that is still drawing its grey boxes a moment to fill them.
      if (!WAITS_FOR_LIVE_DATA.includes(route)) {
        await page.waitForFunction(() => !document.querySelector('#root [aria-busy="true"], #root [class*="skel"]'), { timeout: 6000 }).catch(() => {})
      }
      // Small settle so the remaining react-helmet-async tags (description,
      // og:*, twitter:*) have flushed alongside the canonical we waited on.
      await new Promise((r) => setTimeout(r, 250))

      // Undo what the boot changed that would block a visitor's first paint:
      // boot.js's media="all" on the Google Fonts link, and the stylesheets of
      // lazy chunks that style nothing on this page. See prerenderRuntimeCss.mjs.
      const pruned = await page.evaluate(pruneRuntimeStylesheets, runtimeCssOpts)
      if (pruned.removed.length) {
        console.log(`[prerender]   ${route}: dropped unused lazy CSS ${pruned.removed.join(', ')}`)
      }

      await page.evaluate(cleanSavedPage)

      const snapshot = await page.evaluate(() => {
        // The shell (index.html) ships generic, homepage-flavoured <meta>
        // tags (description, og:*, twitter:*). react-helmet-async appends
        // its own per-route versions to the END of <head> but cannot remove
        // the static ones it didn't author, so the head ends up with
        // duplicates — generic first, correct second. Crawlers read
        // top-down (and Google may pick the FIRST description), so for any
        // name/property that appears more than once we keep the LAST
        // occurrence (Helmet's per-route tag) and drop the earlier static
        // twin. We dedup by document order rather than a marker attribute
        // because react-helmet-async v3 no longer stamps data-rh. (The
        // canonical link has no static twin — that was removed from
        // index.html in the prior fix.)
        const metas = [...document.head.querySelectorAll('meta[name], meta[property]')]
        const keyOf = (m) =>
          m.getAttribute('name')
            ? `name:${m.getAttribute('name')}`
            : `prop:${m.getAttribute('property')}`
        const lastByKey = new Map()
        for (const m of metas) lastByKey.set(keyOf(m), m) // last write wins
        for (const m of metas) {
          if (lastByKey.get(keyOf(m)) !== m) m.remove()
        }

        // Deduplicate <title> elements. React 19's mountHoistable inserts
        // the per-route <title> BEFORE any existing static shell title via
        // head.insertBefore(newTitle, head.querySelector("head > title")),
        // leaving the static shell title as an orphaned second element.
        // Keep the FIRST (the per-route one); remove any later twins.
        // Logic mirrors scripts/prerenderHeadDedup.mjs dedupTitleTags().
        const titles = [...document.head.querySelectorAll('title')]
        if (titles.length > 1) {
          titles.slice(1).forEach((t) => t.remove())
        }

        const root = document.getElementById('root')
        const link = document.querySelector('link[rel="canonical"]')
        return {
          html: `<!DOCTYPE html>\n${document.documentElement.outerHTML}`,
          title: document.title || '',
          canonical: link ? link.getAttribute('href') : null,
          rootLen: (root?.innerText || '').trim().length,
        }
      })
      // Lazy chunks loaded during boot leave <link> tags whose href is this
      // preview server (http://127.0.0.1:<port>/assets/…). Shipped as-is, they
      // sent visitors' browsers to their own device for render-blocking CSS.
      // See prerenderLocalLinks.mjs.
      snapshot.html = stripPreviewOrigin(snapshot.html, base)
      if (mentionsPreviewOrigin(snapshot.html, base)) {
        throw new Error(`snapshot of ${route} still points at the prerender server (${base})`)
      }
      if (loadsRecaptcha(snapshot.html)) {
        throw new Error(`snapshot of ${route} still loads reCAPTCHA by itself`)
      }
      if (route === '/papers' && papers.length) {
        snapshot.html = snapshot.html.replace(/<\/body>/, () => `${papersSeed(papers, seededAt)}\n</body>`)
      }
      return snapshot
    } finally {
      await page.close().catch(() => {})
    }
  }

  const writeSnapshot = (route, { html, title }) => {
    const out = outputPathFor(route)
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, html, 'utf8')
    console.log(`[prerender] ✓ ${route} → ${out.replace(ROOT + '/', '')} (title: "${title}")`)
  }

  const failures = []
  try {
    for (const route of routes) {
      const failure = await prerenderRouteWithRetry(route, {
        renderRoute,
        onSuccess: writeSnapshot,
        // A dead browser needs a whole new browser; a stalled render only
        // needs a fresh page, which renderRoute already takes every attempt.
        relaunchBrowser: async () => {
          await browser.close().catch(() => {})
          browser = await launchBrowser()
        },
      })
      if (failure) failures.push(failure)
    }
  } finally {
    await browser.close()
    server.httpServer.close()
  }

  if (failures.length) {
    console.error(`\n[prerender] FAILED on ${failures.length} route(s):`)
    for (const f of failures) console.error(`  ✗ ${f}`)
    process.exit(1)
  }
  if (papers.length) {
    const pages = paperPages(shellHtml, papers)
    for (const [route, html] of Object.entries(pages)) {
      mkdirSync(dirname(outputPathFor(route)), { recursive: true })
      writeFileSync(outputPathFor(route), html, 'utf8')
    }
    writeFileSync(join(DIST, 'sitemap-papers.xml'), papersSitemap(papers), 'utf8')
    const robots = join(DIST, 'robots.txt')
    const line = 'Sitemap: https://zedexams.com/sitemap-papers.xml'
    const said = readFileSync(robots, 'utf8')
    if (!said.includes(line)) writeFileSync(robots, `${said.trimEnd()}\n${line}\n`, 'utf8')
    console.log(`[prerender] ✓ ${papers.length} papers: a page each (${Object.keys(pages).length} files) and sitemap-papers.xml`)
  }
  console.log(`\n[prerender] done — ${routes.length} route(s) prerendered.`)
}

main().catch((err) => {
  console.error('[prerender] fatal:', err)
  process.exit(1)
})
