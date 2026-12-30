#!/usr/bin/env node
/* global console, process, document, window, getComputedStyle, navigator */
/**
 * Layout test for the Android app's first screen (features/marketing AppWelcome).
 *
 * The REAL page under the app's REAL built stylesheet, on small phones, open
 * folding phones and tablets, upright and sideways, in light and Night. It
 * checks that
 *   • everything is on one screen: nothing to scroll to, nothing cut off;
 *   • it stands in the middle, also when only one side of the screen has a bar
 *     or a camera (a side the page body leaves room for);
 *   • no two parts touch, and everything to press is 44px or more;
 *   • Blop is there on a tablet, an open folding phone and a phone held upright
 *     with the room for it, and nowhere else;
 *   • a phone held upright has the sizes it always had.
 *
 * Needs a real Chromium and a `dist/` build, so it is NOT a `test:*` script.
 * CI runs it in "Build + mobile smoke". Locally:
 *     npm run build && npm run smoke:app-welcome
 * Set APP_WELCOME_PICTURES=<folder> to keep pictures of the screens.
 */
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import puppeteer from 'puppeteer'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const DRAWINGS = 'src/shared/characters/blop/blopDrawings.json'
const PICTURES = process.env.APP_WELCOME_PICTURES || ''

const THEMES = [{ id: 'light', body: 'theme-oatmeal', html: '' }, { id: 'night', body: 'theme-midnight', html: 'night' }]
// `side`: the room the phone keeps for itself on the right only.
const SCREENS = [
  { id: 'phone-320', width: 320, height: 568 },
  { id: 'phone-short', width: 360, height: 640, picture: true },
  { id: 'phone-700', width: 360, height: 700, blop: true },
  { id: 'phone', width: 360, height: 740, blop: true, picture: true },
  { id: 'phone-390', width: 390, height: 844, blop: true },
  { id: 'phone-430', width: 430, height: 932, blop: true, picture: true },
  { id: 'small-tablet', width: 600, height: 960, blop: true },
  { id: 'open-fold-bars', width: 690, height: 757, blop: true },
  { id: 'open-fold', width: 690, height: 829, blop: true, picture: true },
  { id: 'tablet-800', width: 800, height: 1280, blop: true },
  { id: 'tablet', width: 1055, height: 1613, side: 16, blop: true, picture: true },
  { id: 'phone-sideways-640', width: 640, height: 336 },
  { id: 'phone-sideways', width: 800, height: 360, side: 32, picture: true },
  { id: 'open-fold-sideways', width: 841, height: 673, blop: true },
  { id: 'tablet-sideways-1280', width: 1280, height: 752, blop: true },
  { id: 'tablet-sideways', width: 1613, height: 1055, side: 16, blop: true, picture: true },
]

const ENTRY_POINT = `
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { DataSaverProvider } from './src/contexts/DataSaverContext'
import AppWelcome from './src/features/marketing/pages/AppWelcome'
createRoot(document.getElementById('root')).render(<DataSaverProvider><MemoryRouter><AppWelcome /></MemoryRouter></DataSaverProvider>)
`

async function bundle() {
  const out = await esbuild.build({
    stdin: { contents: ENTRY_POINT, resolveDir: ROOT, loader: 'jsx' },
    bundle: true, write: false, outdir: '/out', format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.js': 'jsx', '.woff2': 'dataurl' },
    external: ['/zedexams-logo*', '/images*', '/assets*'],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'drawings-by-address',
      setup(b) {
        b.onResolve({ filter: /blopDrawings\.json\?url$/ }, () => ({ path: 'drawings', namespace: 'address' }))
        b.onLoad({ filter: /./, namespace: 'address' }, () => ({ contents: 'export default "/blopDrawings.json"' }))
      },
    }],
  })
  const of = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text
  return { js: of('.js'), css: of('.css') }
}

const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }

function serve({ js, css }) {
  const app = readdirSync(join(DIST, 'assets')).filter((f) => /^index-.*\.css$/.test(f)).map((f) => readFileSync(join(DIST, 'assets', f), 'utf8')).join('\n')
  const html = (theme) => `<!doctype html><html lang="en"${theme.html ? ` data-theme="${theme.html}"` : ''}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/smoke.css"></head>
<body class="${theme.body}"><div id="root"></div><script src="/smoke.js"></script></body></html>`
  const made = {
    '/smoke.js': [js, 'text/javascript'], '/smoke.css': [css, 'text/css'], '/app.css': [app, 'text/css'],
    '/blopDrawings.json': [readFileSync(join(ROOT, DRAWINGS), 'utf8'), 'application/json'],
  }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    const [body, type] = made[url.pathname] || []
    if (body !== undefined) { res.writeHead(200, { 'content-type': type }); res.end(body); return }
    if (extname(url.pathname)) {
      const file = join(DIST, url.pathname)
      const ok = file.startsWith(DIST + sep) && existsSync(file)
      res.writeHead(ok ? 200 : 404, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
      res.end(ok ? readFileSync(file) : '')
      return
    }
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(html(THEMES.find((t) => t.id === url.searchParams.get('theme')) || THEMES[0]))
  })
  return new Promise((ready) => { server.listen(0, '127.0.0.1', () => ready(server)) })
}

/** Runs in the page: what is wrong with it, and where each part stands. */
function faults(screen) {
  const out = []
  const root = document.documentElement
  const wide = window.innerWidth
  const tall = window.innerHeight
  if (root.scrollWidth > wide + 1) out.push(`${root.scrollWidth - wide}px wider than the screen`)
  if (root.scrollHeight > tall + 1) out.push(`${root.scrollHeight - tall}px taller than the screen`)

  const boxOf = (el) => { const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { left, right, top, bottom, width, height } }
  const logo = [...document.querySelectorAll('.zx-welcome-top picture img')].find((img) => img.offsetWidth)
  const parts = { logo: boxOf(logo), words: boxOf(document.querySelector('.zx-welcome-top h1')) }
  for (const el of document.querySelectorAll('.lhx-btn-stack > *, .zx-welcome-more > *')) {
    const name = el.firstChild.textContent.trim()
    parts[name] = boxOf(el)
    if (parts[name].height < 43.5) out.push(`"${name}" is only ${Math.round(parts[name].height)}px tall`)
  }
  // The furthest Blop reaches in its box (see test-zstudy-home-layout.mjs).
  const box = boxOf(document.querySelector('.zx-welcome-blop .blop-friend'))
  if (box.width) {
    parts.Blop = {
      left: box.left + box.width * 0.09, right: box.left + box.width * 0.87,
      top: box.top + box.width * 0.05, bottom: box.top + box.width * 0.94, width: box.width, height: box.height,
    }
  }
  if (Boolean(parts.Blop) !== Boolean(screen.blop)) out.push(screen.blop ? 'Blop is missing' : 'Blop should not be here')
  if (parts.Blop && box.width < 130) out.push(`Blop has only ${Math.round(box.width)}px`)
  if (parts.Blop && Math.abs(box.width - box.height) > 1) out.push('Blop is not in a square')

  const names = Object.keys(parts)
  names.forEach((a, i) => {
    const p = parts[a]
    if (p.left < -0.5 || p.right > wide + 0.5 || p.top < -0.5 || p.bottom > tall + 0.5) out.push(`${a} is off the screen`)
    for (const b of names.slice(i + 1)) {
      const q = parts[b]
      if (p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5) out.push(`${a} and ${b} overlap`)
    }
  })
  const column = boxOf(document.querySelector('.zx-welcome-in'))
  const off = (column.left + column.right - wide) / 2
  if (Math.abs(off) > 1) out.push(`${Math.round(off)}px off the middle`)
  if (wide < 600) {
    const size = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize)
    if (Math.round(parts.logo.height) !== 112 || size('.zx-welcome-top h1') !== 17 || size('.lhx-btn') !== 16 || Math.round(parts['Create account'].height) !== 48) {
      out.push('a phone held upright no longer has its own sizes')
    }
  }
  const sizes = names.map((name) => `${name} ${['left', 'top', 'width', 'height'].map((k) => Math.round(parts[name][k])).join(',')}`).join(' · ')
  return { out, sizes }
}

async function main() {
  if (PICTURES) mkdirSync(PICTURES, { recursive: true })
  const server = await serve(await bundle())
  const at = `http://127.0.0.1:${server.address().port}`
  const browser = await puppeteer.launch({
    headless: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined, args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })
  const problems = []
  let checks = 0
  try {
    const page = await browser.newPage()
    page.on('pageerror', (err) => problems.push(`the page broke: ${err.message}`))
    // Blop stays away from the browser that takes the site's own first picture.
    await page.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }) })
    const phone = await page.createCDPSession()
    const open = async (screen, theme) => {
      await page.setViewport({ width: screen.width, height: screen.height, deviceScaleFactor: screen.width < 500 ? 2 : 1 })
      await phone.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left: 0, right: screen.side || 0 } })
      await page.goto(`${at}/?theme=${theme.id}`, { waitUntil: 'load' })
      await page.waitForSelector('.zx-welcome-more', { timeout: 15_000 })
      await page.evaluate(() => document.fonts.ready.then(() => true))
    }
    for (const screen of SCREENS) {
      for (const theme of THEMES) {
        await open(screen, theme)
        const { out: found, sizes } = await page.evaluate(faults, screen)
        checks += 1
        for (const fault of found) problems.push(`${screen.id}, ${theme.id}: ${fault}`)
        if (theme === THEMES[0]) console.log(`[app-welcome] ${screen.id} ${screen.width}x${screen.height} · ${sizes}`)
        if (!PICTURES || !screen.picture) continue
        if (screen.blop) {
          await page.waitForSelector('.blop-friend-stage svg', { timeout: 15_000 })
          await new Promise((done) => { setTimeout(done, 500) })
        }
        await page.screenshot({ path: join(PICTURES, `${screen.id}-${theme.id}.png`) })
      }
    }
    // Someone who asked for less movement gets the still picture, a sharp one.
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
    await open(SCREENS.find((s) => s.id === 'tablet'), THEMES[1])
    await page.waitForSelector('.blop-friend > img', { timeout: 15_000 })
    // Waited for by name: waiting for a quiet network here never ended in CI.
    const large = await page.waitForFunction(
      () => window.performance.getEntriesByType('resource').some((r) => r.name.endsWith('/blop-page-large.webp') && r.responseStatus === 200),
      { timeout: 10_000 },
    ).then(() => true, () => false)
    checks += 1
    if (!large) problems.push('still Blop: the large picture did not load')
    if (await page.$('.blop-friend-stage svg')) problems.push('still Blop: it moves')
    if (PICTURES) await page.screenshot({ path: join(PICTURES, 'tablet-still-night.png') })
  } catch (err) {
    problems.push(`stopped after ${checks} screens: ${err.message}`)
  } finally {
    await browser.close()
    server.close()
  }
  for (const problem of problems) console.error(`[app-welcome] FAIL ${problem}`)
  if (problems.length) process.exitCode = 1
  else console.log(`[app-welcome] ${checks} screens pass: ${SCREENS.length} sizes, light and Night, and the still Blop`)
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
