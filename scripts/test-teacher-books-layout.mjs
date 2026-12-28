#!/usr/bin/env node
/* global console, process, document, window, localStorage */
/**
 * ZedExams' books in a real browser: do the pages turn under a finger, does
 * every screen fit, and does the lock hold when somebody pushes at it?
 *
 * The REAL pages (features/teacherBooks) talk to the REAL server code
 * (functions/teacherBooks/teacherBooksHandler.js), which runs in this process.
 * Stand-ins: who is signed in, the plan in the database, and the book. This
 * repository is public, so the book here is made up: numbered blank pages, and
 * invented names. No page, word or lesson name of a real book may be added.
 *
 * It checks, at phone, tablet and computer sizes, that
 *   • nothing is cut off or wider than the screen, and buttons are big enough;
 *   • a short, light slide turns the page, a nudge or an up-and-down one does not;
 *   • NOTHING leaves a page stuck halfway: a lost finger, a call coming in, a
 *     phone that skips the animation, many wild slides one after another;
 *   • an unpaid teacher is stopped after Unit 2 by the lock, at every door, and
 *     the browser is never sent (nor asks for) a page past it;
 *   • paying opens Unit 3 at once, and a plan that ends closes it again;
 *   • a workbook opens on its cover, which turns over to page 1;
 *   • a workbook reads, shows its answers and offers its files on every screen:
 *     none before the paper is chosen, and none a plan does not open.
 *
 * Needs a real Chromium and a `dist/` build, so it is NOT a `test:*` script.
 * CI runs it in "Build + mobile smoke". Locally:
 *     npm run build && npm run smoke:books
 * Set BOOKS_PICTURES=<folder> to keep pictures of the screens.
 */
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import puppeteer from 'puppeteer'

const require = createRequire(import.meta.url)
const { createTeacherBooksHandler } = require('../functions/teacherBooks/teacherBooksHandler.js')
const core = require('../functions/teacherBooks/teacherBooksCore.js')

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const PICTURES = process.env.BOOKS_PICTURES || ''
const HOME = '/teacher/notes-guides'

const SIZES = [
  { name: 'phone', width: 390, height: 844, touch: true, by: 1, turns: true },
  { name: 'phone-sideways', width: 844, height: 390, touch: true, by: 1, turns: true },
  { name: 'small-phone-with-bars', width: 320, height: 520, touch: true, by: 1 },
  { name: 'small-phone-sideways', width: 640, height: 300, touch: true, by: 1 },
  { name: 'tablet', width: 820, height: 1180, touch: true, by: 1 },
  { name: 'tablet-sideways', width: 1180, height: 820, touch: true, by: 2 },
  { name: 'computer', width: 1366, height: 768, touch: false, by: 2, turns: true },
  { name: 'computer-large', width: 1920, height: 1000, touch: false, by: 2 },
]

// ── A made-up book ──────────────────────────────────────────────────────
const [ENTRY] = core.BOOKS
const UNITS = 12
const LONG = 14
const PAGES = 4 + UNITS * LONG + 1
const FREE_TO = 4 + ENTRY.freeUnits * LONG
const COLOURS = ['#2E7D4F', '#C2432B', '#1B4F9C', '#7A4A9E']
const NAMES = ['Example words', 'A longer example name for a unit', 'Example', 'Another example of a name (Sample)']
const BOOK = {
  title: 'Example Learner’s Book for Teachers',
  pages: PAGES,
  topics: COLOURS.map((colour, i) => ({ n: i + 1, title: `Example topic ${i + 1}`, colour })),
  units: Array.from({ length: UNITS }, (_, i) => {
    const from = 5 + i * LONG
    return {
      n: i + 1, title: NAMES[i % NAMES.length], covers: '', topic: Math.floor(i / 3) + 1, from, to: from + LONG - 1,
      test: from + LONG - 4, answers: from + LONG - 2, notes: from + LONG - 1,
      headings: Array.from({ length: 4 }, (__, k) => [from + 1 + k * 2, `Example lesson ${k + 1}`]),
    }
  }),
}
const TEXT = Array.from({ length: PAGES }, (_, i) => `Example words for page ${i + 1}, with ${i % 2 ? 'odd' : 'even'} things and ${i + 1 > FREE_TO ? 'lockedword' : 'openword'} ≡ here.`)

// ── A made-up workbook that goes with it, and an early childhood one ────
const [WORK] = core.workbooksOf(ENTRY.id)
const EARLY = core.BOOKS.filter((b) => b.section === 'early-childhood')
const SETS = EARLY.filter((b) => b.id.endsWith('-worksheets'))
const WORK_PAGES = 26
const printSize = (folds, count) => ({
  folds, answers: `Example ${folds} answers.pdf`,
  books: Array.from({ length: count }, (_, i) => ({ n: i + 1, title: `Unit ${i + 1}, a longer example name`, from: i * 5 + 1, to: i * 5 + 5, sheets: i + 1, saveAs: `Example ${folds} ${i + 1}.pdf`, cover: i % 2 ? null : `Example ${folds} ${i + 1} cover.pdf` })),
})
const WORKBOOK = {
  title: 'Example Workbook with a Longer Name', short: 'Pre-Example and Sample Workbook', term: 1, edition: 'A4', pages: WORK_PAGES, numbered: 24, answers: true,
  shape: { ratio: 1.4142, foot: 0.93, trim: 0.05 },
  units: [
    { n: 1, title: 'Example words', from: 1, to: 12, headings: [[1, 'Work 1: example'], [5, 'Work 2: a longer example of a name']] },
    { n: 11, title: 'A longer example name for a unit', from: 13, to: 24, headings: [[13, 'Work 1: example']] },
    { n: 90, title: 'Notes for the teacher', plain: true, from: 25, to: 26, headings: [] },
  ],
  print: { a3: printSize('A4', 3), a4: printSize('A5', 5) },
}

// ── A made-up set of worksheets: 26 loose sheets under 7 topics ─────────
const TOPICS = [4, 5, 3, 4, 2, 5, 3]
const SHEETS = {
  title: 'Pre-Example and Sample Worksheets', short: 'Pre-Example and Sample Worksheets', forWhom: '3 to 4 years', term: 1, pages: WORK_PAGES, numbered: WORK_PAGES, answers: false,
  shape: { ratio: 1.4142, foot: 0.96, trim: 0.04 },
  units: TOPICS.map((count, i) => {
    const from = 1 + TOPICS.slice(0, i).reduce((a, b) => a + b, 0)
    return {
      n: i + 1, word: 'Topic', title: i % 2 ? 'Example' : 'A longer example of a topic', from, to: from + count - 1,
      headings: Array.from({ length: count }, (_, k) => [from + k, k % 2 ? 'Example' : 'Look at the example and draw a longer line']),
    }
  }),
  worksheets: { kids: Array.from({ length: WORK_PAGES }, (_, i) => i + 3), pages: 40, root: 41, size: 42, xref: 9 },
  print: { a4: { folds: null, answers: null, books: [{ n: 1, title: '', from: 1, to: WORK_PAGES, sheets: WORK_PAGES, saveAs: 'Example worksheets.pdf', cover: null }] } },
}

// ── The server: the real handler, with this process as its database ─────
const people = {
  unpaid: { role: 'teacher', plan: 'free' },
  trial: { role: 'teacher', plan: 'trial' },
  paid: { role: 'teacher', plan: 'pro' },
  best: { role: 'teacher', plan: 'max' },
  admin: { role: 'admin', plan: 'free' },
  learner: { role: 'learner', plan: 'pro' },
}
const clock = { ahead: 0 }
const files = new Map()
const sent = [] // every page asked for: { uid, page, status, whole }
const workSent = [] // the same for the workbook's pages, answers and files

const handler = createTeacherBooksHandler({
  applyCors: () => {},
  verifyIdToken: async (req) => (req.token ? { uid: req.token } : null),
  assertDecodedVerified: async () => {},
  softVerifyAppCheckHttp: async () => {},
  guardHttpRateLimit: async () => false,
  readRole: async (uid) => people[uid]?.role,
  readPlan: async (uid) => people[uid]?.plan,
  readSwitch: async () => true,
  readFile: async (path) => {
    if (!files.has(path)) throw Object.assign(new Error('No such file'), { code: 404 })
    return files.get(path)
  },
  now: () => Date.now() + clock.ahead,
})

async function books(req, res, url) {
  const query = Object.fromEntries(url.searchParams)
  const uid = (req.headers.authorization || '').replace(/^Bearer /, '')
  const out = {
    code: 200,
    set(k, v) { res.setHeader(k, v); return out },
    status(c) { out.code = c; return out },
    json(b) { res.setHeader('Content-Type', 'application/json'); return out.send(JSON.stringify(b)) },
    send(b) { res.statusCode = out.code; res.end(b); return out },
  }
  await handler({ method: req.method, query, token: uid }, out)
  if (query.page && query.book === ENTRY.id) sent.push({ uid, page: Number(query.page), status: out.code, plan: people[uid]?.plan })
  if (query.book === WORK.id && (query.page || query.file)) workSent.push({ uid, ...query, status: out.code, plan: people[uid]?.plan })
}

const ENTRY_POINT = `
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { paywall } from './src/engines/payment-engine/paywall'
import BooksShelf from './src/features/teacherBooks/components/BooksShelf'
import BookPage from './src/features/teacherBooks/pages/BookPage'
import BookReaderPage from './src/features/teacherBooks/pages/BookReaderPage'
import BookSearchPage from './src/features/teacherBooks/pages/BookSearchPage'
paywall.subscribe((state) => { window.askedToPay = state && state.reason })
const room = { padding: 'clamp(16px, 2.4vw, 32px)', maxWidth: 1320, minHeight: '100vh', background: 'var(--zt-surface)' }
const Shelf = () => <main style={room}><BooksShelf><p>Books and guides for your lessons are coming soon.</p></BooksShelf></main>
createRoot(document.getElementById('root')).render(
  <BrowserRouter><Routes>
    <Route path="${HOME}" element={<Shelf />} />
    <Route path="${HOME}/:bookId" element={<main style={room}><BookPage /></main>} />
    <Route path="${HOME}/:bookId/read" element={<BookReaderPage />} />
    <Route path="${HOME}/:bookId/find" element={<BookSearchPage />} />
    <Route path="*" element={<p>another page</p>} />
  </Routes></BrowserRouter>)
`

const ACCOUNT = `
import { useSyncExternalStore } from 'react'
const listeners = new Set()
const read = () => JSON.parse(localStorage.getItem('smoke-who') || '{"uid":"unpaid","role":"teacher","teacherPlan":"free"}')
const made = (who) => ({ currentUser: { uid: who.uid }, userProfile: who, isAdmin: who.role === 'admin' })
let me = made(read())
window.becomes = (who) => { localStorage.setItem('smoke-who', JSON.stringify(who)); me = made(who); listeners.forEach((fn) => fn()) }
export const useAuth = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, () => me)
export const whoIsIt = () => me.currentUser.uid
`
const STAND_INS = [
  [/contexts\/AuthContext$/, 'account', ACCOUNT],
  [/contexts\/PlatformSettingsContext$/, 'settings', 'const on = { settings: { featureFlags: { booksForTeachers: true } }, live: true }; export const usePlatformSettings = () => on'],
  [/firebase\/config$/, 'firebase', 'import { whoIsIt } from "smoke-account"; export const auth = { get currentUser() { return { getIdToken: async () => whoIsIt() } } }; export const getAppCheckToken = async () => ""'],
  [/components\/SeoHelmet$/, 'head', 'export default () => null'],
  // The upload that saveBlob makes on a phone's browser. A workbook's file must never go that way.
  [/stampedDownload\.js$/, 'upload', 'export const saveViaStampedUrl = async () => { window.wentToStorage = true; return false }'],
]

async function bundle() {
  const out = await esbuild.build({
    stdin: { contents: ENTRY_POINT, resolveDir: ROOT, loader: 'jsx' },
    bundle: true, write: false, outdir: '/out', format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.js': 'jsx' },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'stand-ins',
      setup(b) {
        b.onResolve({ filter: /^smoke-account$/ }, () => ({ path: 'account', namespace: 'stand-in' }))
        for (const [filter, path] of STAND_INS) b.onResolve({ filter }, () => ({ path, namespace: 'stand-in' }))
        b.onLoad({ filter: /./, namespace: 'stand-in' }, ({ path }) => ({ contents: STAND_INS.find((s) => s[1] === path)[2], resolveDir: ROOT, loader: 'jsx' }))
      },
    }],
  })
  const of = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text
  return { js: of('.js'), css: of('.css') }
}

const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }

function serve({ js, css }) {
  const app = readdirSync(join(DIST, 'assets')).filter((f) => /^index-.*\.css$/.test(f)).map((f) => readFileSync(join(DIST, 'assets', f), 'utf8')).join('\n')
  const html = `<!doctype html><html lang="en" data-theme="terracotta"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/smoke.css"></head>
<body><div id="root"></div><script src="/smoke.js"></script></body></html>`
  const made = { '/smoke.js': [js, 'text/javascript'], '/smoke.css': [css, 'text/css'], '/app.css': [app, 'text/css'] }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname === '/api/teacher/books') { books(req, res, url); return }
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
    res.end(html)
  })
  return new Promise((done) => { server.listen(0, '127.0.0.1', () => done(server)) })
}

/** Blank numbered pages, drawn by the browser itself. */
async function drawBook(page) {
  const draw = (jobs) => page.evaluate(async (list) => {
    const out = []
    for (const { w, h, words, paper, foot, ink } of list) {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const g = c.getContext('2d')
      g.fillStyle = paper; g.fillRect(0, 0, w, h)
      if (foot) { g.fillStyle = foot; g.fillRect(0, h * (1360 / 1421), w, h) }
      g.fillStyle = ink || foot ? ink || '#DCE3EC' : 'rgba(255,255,255,.8)'
      g.font = `700 ${h / 4}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(words, w / 2, h / 2)
      const blob = await new Promise((done) => { c.toBlob(done, 'image/webp', 0.8) })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let text = ''
      for (const b of bytes) text += String.fromCharCode(b)
      out.push(window.btoa(text))
    }
    return out
  }, jobs).then((list) => list.map((t) => Buffer.from(t, 'base64')))

  const pages = await draw(Array.from({ length: PAGES }, (_, i) => ({ w: 500, h: 710, words: String(i + 1), paper: i === 0 || i === PAGES - 1 ? '#1D91DC' : '#ffffff', foot: i === 0 || i === PAGES - 1 ? '' : '#1A4F9D' })))
  pages.forEach((bytes, i) => files.set(core.pagePath(ENTRY.folder, i + 1), bytes))
  const units = await draw(BOOK.units.map((u) => ({ w: 420, h: 234, words: String(u.n), paper: '#8FB3C9' })))
  units.forEach((bytes, i) => files.set(core.picturePath(ENTRY.folder, `unit-${i + 1}`, BOOK), bytes))
  const [cover] = await draw([{ w: 480, h: 681, words: 'Book', paper: '#1D91DC' }])
  files.set(core.picturePath(ENTRY.folder, 'cover', BOOK), cover)
  const work = await draw(Array.from({ length: WORK_PAGES * 2 }, (_, i) => ({ w: 500, h: 707, words: String((i % WORK_PAGES) + 1), paper: '#ffffff', ink: i < WORK_PAGES ? '#333333' : '#C8342B' })))
  for (let p = 1; p <= WORK_PAGES; p += 1) {
    files.set(core.pagePath(WORK.folder, p), work[p - 1])
    files.set(core.answersPath(WORK.folder, p), work[WORK_PAGES + p - 1])
  }
  for (const [entry, more] of [[WORK, {}], ...EARLY.map((entry) => [entry, { forWhom: '3 to 4 years', answers: false, cards: true }])]) {
    files.set(core.contentsPath(entry.folder), JSON.stringify(SETS.includes(entry) ? SHEETS : { ...WORKBOOK, ...more }))
    files.set(core.picturePath(entry.folder, 'cover', WORKBOOK), cover)
  }
  for (let p = 1; p <= WORK_PAGES; p += 1) files.set(core.pagePath(SETS[0].folder, p), work[p - 1])
  files.set(core.printPath(SETS[0].folder, 'a4-1'), Buffer.from('%PDF-1.4 example'))
  for (const paper of ['a3', 'a4']) {
    files.set(core.printPath(WORK.folder, `${paper}-answers`), Buffer.from('%PDF-1.4 example'))
    for (const b of WORKBOOK.print[paper].books) for (const end of ['', '-cover']) files.set(core.printPath(WORK.folder, `${paper}-${b.n}${end}`), Buffer.from('%PDF-1.4 example'))
  }
  files.set(core.contentsPath(ENTRY.folder), JSON.stringify(BOOK))
  files.set(core.textPath(ENTRY.folder), JSON.stringify(TEXT))
}

// ── What is asked of every screen (these run in the page) ───────────────
function faults() {
  const W = window.innerWidth
  const H = window.innerHeight
  const out = []
  const name = (el) => `${el.className} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}"`
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth
  if (over > 1) out.push(`the page is ${over}px wider than the screen`)
  for (const el of document.querySelectorAll('.tbk button, .tbk input, .tbk h1, .tbk h2, .tbk b, .tbk strong')) {
    if (el.closest('.tbk-sheet:not(.is-on), .tbk-flap') || !el.checkVisibility({ visibilityProperty: true })) continue
    const r = el.getBoundingClientRect()
    if (!r.width || el.closest('.tbk-topics')) continue
    if (r.left < -1 || r.right > W + 1) out.push(`${name(el)} is cut off at the side`)
    // A tick box is as big as the label around it: a tap anywhere on that ticks it.
    const tap = (el.matches('input') && el.closest('label')?.getBoundingClientRect()) || r
    if (el.matches('button, input') && tap.height < (el.closest('.tbk-lock-foot') ? 30 : 40)) out.push(`${name(el)} is only ${Math.round(tap.height)}px high`)
    if (el.matches('button') && el.scrollWidth > el.clientWidth + 2) out.push(`${name(el)} spills ${el.scrollWidth - el.clientWidth}px`)
  }
  const read = document.querySelector('.tbk-read')
  if (read && read.dataset.mode) {
    const pages = [...read.querySelectorAll('.is-on [data-page]')]
    for (const el of pages) {
      const r = el.getBoundingClientRect()
      const [body, foot] = [...el.querySelectorAll('i')].map((i) => i.getBoundingClientRect())
      if (r.left < -1 || r.right > W + 1) out.push(`page ${el.dataset.page} is wider than the screen`)
      if (read.dataset.mode !== 'scroll' && (r.top < -1 || r.bottom > H + 1)) out.push(`page ${el.dataset.page} is taller than the screen`)
      if (body.bottom > foot.top + 1.5) out.push(`page ${el.dataset.page}: its foot lies over its body`)
    }
    for (const bar of read.querySelectorAll('.tbk-bar')) {
      const r = bar.getBoundingClientRect()
      if (r.height > H * 0.36) out.push(`a bar takes ${Math.round(r.height)}px of ${H}`)
    }
    const card = read.querySelector('.is-on .tbk-lock-card')
    if (card && card.scrollWidth > card.clientWidth + 1) out.push('the lock is wider than its card')
  }
  return out
}

/** Where the reader stands, and anything left over from a turn. */
function stand() {
  const read = document.querySelector('.tbk-read')
  if (!read) return { page: 0, end: false, left: ['the book is closed'] }
  const on = read.querySelectorAll('.tbk-sheet.is-on')
  const left = []
  if (on.length !== 1) left.push(`${on.length} sheets are open`)
  if (read.querySelector('.tbk-flap, .tbk-fold')) left.push('a page hangs in the air')
  if (read.querySelector('.tbk-sheet.is-top, .tbk-sheet.is-under')) left.push('a sheet is still marked as turning')
  if ([...read.querySelectorAll('.tbk-sheet')].some((s) => s.style.clipPath || s.style.opacity)) left.push('a sheet is still cut')
  const first = on[0]?.querySelector('[data-page]')
  return {
    page: first ? Number(first.dataset.page) : 0,
    address: Number(new URLSearchParams(window.location.search).get('page')),
    lock: on[0]?.querySelector('.tbk-lock h2')?.textContent || '',
    end: Boolean(on[0]?.querySelector('.tbk-end')), left,
  }
}

const problems = []
let checks = 0
function check(where, ok, words) {
  checks += 1
  if (!ok) { problems.push(`${where}: ${words}`); console.error(`[books] FAIL ${where}: ${words}`) }
}
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const SETTLED = 750 // longer than the slowest turn

async function main() {
  if (PICTURES) mkdirSync(PICTURES, { recursive: true })
  const server = await serve(await bundle())
  const at = `http://127.0.0.1:${server.address().port}`
  const browser = await puppeteer.launch({
    headless: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined, args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })

  try {
    const artist = await browser.newPage()
    await drawBook(artist)
    await artist.close()

    for (const size of SIZES) {
      const page = await browser.newPage()
      page.on('pageerror', (err) => check(size.name, false, `the page broke: ${err.message}`))
      await page.setViewport({ width: size.width, height: size.height, isMobile: size.touch, hasTouch: size.touch, deviceScaleFactor: 1 })
      const cdp = await page.createCDPSession()

      const go = async (path) => {
        await page.goto(at + path, { waitUntil: 'load' })
        await page.waitForFunction(() => document.querySelector('.tbk') && !document.querySelector('.tbk-opening, .tbk-muted[aria-busy]'), { timeout: 15000 })
        await wait(400)
      }
      const as = (uid, plan = people[uid].plan) => page.evaluate((who) => { localStorage.setItem('smoke-who', JSON.stringify(who)); localStorage.setItem('zedexams:book-hint', '1') }, { uid, role: people[uid].role, teacherPlan: plan })
      const seen = () => page.evaluate(stand)
      const ready = () => page.waitForFunction(() => {
        const on = document.querySelector('.tbk-sheet.is-on')
        return on && ![...on.querySelectorAll('.tbk-wait')].length
      }, { timeout: 8000 }).catch(() => {})
      const fits = async (screen) => { for (const fault of await page.evaluate(faults)) check(`${size.name}, ${screen}`, false, fault); checks += 1 }
      const picture = async (name) => {
        if (!PICTURES) return
        await wait(500)
        await page.screenshot({ path: join(PICTURES, `${size.name}-${name}.png`) })
      }
      // One finger, or the mouse. `ending` is how the finger leaves: up, cancel, or lost.
      const finger = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) })
      const slide = async (points, ending = 'up', settle = SETTLED) => {
        const [first, ...rest] = points
        if (size.touch) await finger('touchStart', [first]); else { await page.mouse.move(...first); await page.mouse.down() }
        for (const [x, y, ms = 16] of rest) { await wait(ms); if (size.touch) await finger('touchMove', [[x, y]]); else await page.mouse.move(x, y) }
        if (ending === 'lost') await page.evaluate(() => window.dispatchEvent(new window.Event('blur')))
        if (size.touch) await finger(ending === 'cancel' ? 'touchCancel' : 'touchEnd', []); else await page.mouse.up()
        await wait(settle)
      }

      // ── The shelf and the units ──
      await page.goto(at + HOME, { waitUntil: 'load' })
      await as('unpaid')
      await page.evaluate((id) => localStorage.setItem(`zedexams:book-place:unpaid:${id}`, '21'), ENTRY.id)
      await go(HOME)
      await wait(400)
      await fits('shelf')
      check(size.name, await page.evaluate(() => /Units 1 and 2 are free to read/.test(document.body.textContent) && /Open page 21/.test(document.body.textContent)), 'the shelf shows the free units and the kept place')
      check(size.name, await page.evaluate((names) => { const all = [...document.querySelectorAll('.tbk-workbooks.is-own .tbk-wb-card b')].map((b) => b.textContent); return all.length === names.length && names.every((n, i) => all[i].startsWith(`${n}: `)) }, EARLY.map((e) => e.className)), 'the early childhood workbooks say which class each is for')
      await picture('1-shelf')
      await go(`${HOME}/${ENTRY.id}`)
      await fits('units')
      check(size.name, (await page.$$('.tbk-unit')).length === UNITS && (await page.$$('.tbk-unit.is-locked')).length === UNITS - ENTRY.freeUnits, 'every unit is listed, and all but the free ones are locked')
      await picture('2-units')

      // ── Reading, as an unpaid teacher ──
      const read = (n) => go(`${HOME}/${ENTRY.id}/read?page=${n}`)
      await read(20)
      await ready()
      await fits('reading')
      const start = await seen()
      check(size.name, start.page === (size.by === 2 ? 19 : 20) && !start.left.length, `opens on the page in the address, not ${JSON.stringify(start)}`)
      await picture('3-reading')
      if (['phone', 'computer'].includes(size.name)) {
        await wait(3600) // the bars slip away
        check(size.name, await page.evaluate(() => document.querySelector('.tbk-read').matches('.is-quiet')), 'the bars slip away while reading')
        await picture('3-reading-quiet')
        await page.keyboard.press('Tab')
        await wait(400)
      }
      await page.click('.tbk-parts button')
      await wait(400)
      await fits('contents')
      await picture('4-contents')
      await page.keyboard.press('Escape')
      await wait(200)
      check(size.name, !(await page.$('.tbk-panel')) && Boolean(await page.$('.tbk-read')), 'Escape closes the contents, not the book')

      const X = (f) => size.width * f
      const Y = (f) => size.height * f
      if (size.turns) {
        await read(20)
        await ready()
        const moves = async (words, points, want, ending) => {
          const before = await seen()
          await slide(points, ending)
          const after = await seen()
          check(size.name, after.page - before.page === want, `${words}: moved ${after.page - before.page} pages, not ${want}`)
          check(size.name, !after.left.length, `${words}: ${after.left.join(', ')}`)
          await ready()
        }
        const y = Y(0.5)
        const N = size.by
        await moves('a light slide of 30px', [[X(0.7), y], [X(0.7) - 15, y + 1, 30], [X(0.7) - 30, y + 2, 40]], N)
        await moves('a light slide back', [[X(0.4), y], [X(0.4) + 15, y + 1, 30], [X(0.4) + 30, y + 2, 40]], -N)
        await moves('a quick flick', [[X(0.7), y], [X(0.7) - 45, y + 4, 16]], N)
        await moves('a nudge of 12px', [[X(0.6), y], [X(0.6) - 12, y, 40]], 0)
        await moves('a changed mind', [[X(0.7), y], [X(0.7) - 60, y, 40], [X(0.7) - 120, y, 40], [X(0.7) - 85, y, 20], [X(0.7) - 30, y, 20]], 0)
        await moves('slow, held, let go', [[X(0.7), y], [X(0.7) - 20, y, 60], [X(0.7) - 40, y, 60], [X(0.7) - 41, y, 250]], N)
        await moves('up and down', [[X(0.5), Y(0.3)], [X(0.5) + 3, Y(0.4), 16], [X(0.5) + 6, Y(0.55), 16], [X(0.5), Y(0.7), 16]], 0)
        if (size.name !== 'phone-sideways') await moves('a slanted slide', [[X(0.7), y], [X(0.7) - 12, y + 12, 16], [X(0.7) - 40, y + 40, 16], [X(0.7) - 60, y + 55, 16]], N)
        if (size.touch) await moves('a slide the phone takes over', [[X(0.7), y], [X(0.7) - 20, y, 20], [X(0.7) - 40, y, 20]], N, 'cancel')

        // Three slides, each before the last page has landed.
        const before = await seen()
        for (let i = 0; i < 3; i += 1) await slide([[X(0.7), y], [X(0.7) - 40, y], [X(0.7) - 80, y]], 'up', 70)
        await wait(SETTLED)
        const after = await seen()
        check(size.name, after.page - before.page === 3 * N && !after.left.length, `three quick slides moved ${after.page - before.page}, ${after.left.join(', ')}`)

        // A finger that never comes up, then a call.
        await slide([[X(0.7), y], [X(0.7) - 60, y, 20]], 'lost')
        check(size.name, !(await seen()).left.length, `a lost finger: ${(await seen()).left.join(', ')}`)

        // The phone skips the animation.
        await page.evaluate(() => { window.realFrame = window.requestAnimationFrame; window.requestAnimationFrame = () => 0 })
        await slide([[X(0.4), y], [X(0.4) + 40, y, 20], [X(0.4) + 80, y, 20]], 'up', 1100)
        await page.evaluate(() => { window.requestAnimationFrame = window.realFrame })
        check(size.name, !(await seen()).left.length, `an animation that never runs: ${(await seen()).left.join(', ')}`)

        // Wild slides, one after another. The seed is fixed, so a failure repeats.
        let seed = 7
        const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
        for (let round = 0; round < 8; round += 1) {
          for (let i = 0; i < 8; i += 1) {
            let [x, yy] = [X(0.1 + 0.8 * chance()), Y(0.15 + 0.6 * chance())]
            const points = [[x, yy]]
            const way = chance() < 0.6 ? -1 : 1
            for (let k = Math.floor(chance() * 5); k > 0; k -= 1) {
              x = Math.min(size.width - 2, Math.max(2, x + way * chance() * 70)); yy += chance() * 24 - 12
              points.push([x, yy, Math.floor(chance() * 14)])
            }
            await slide(points, chance() < 0.85 ? 'up' : size.touch ? 'cancel' : 'lost', chance() * 60)
          }
          await wait(SETTLED)
          const now = await seen()
          check(size.name, !now.left.length, `after wild slides (${round}): ${now.left.join(', ')}`)
        }

        // Zoomed in, a slide moves about the page; zoomed out, it turns again.
        await read(20)
        await ready()
        await page.keyboard.press('+')
        await wait(100)
        check(size.name, Boolean(await page.$('.tbk-sheet.is-zoomed')), 'the plus key makes the page bigger')
        await page.keyboard.press('-')
        await wait(100)
        check(size.name, !(await page.$('.tbk-sheet.is-zoomed')), 'the minus key brings it back')
        await page.keyboard.press('ArrowRight')
        await wait(SETTLED)
        const keyed = await seen()
        check(size.name, keyed.page === 21 && keyed.address === keyed.page, `the arrow key turns the page and the address follows: ${JSON.stringify(keyed)}`)
      }

      // ── The lock ──
      await read(FREE_TO)
      await ready()
      for (let i = 0; i < 2; i += 1) { await page.keyboard.press('ArrowRight'); await wait(SETTLED) }
      const stopped = await seen()
      check(size.name, stopped.lock === `Unit ${ENTRY.freeUnits + 1} comes with Pro` && !stopped.left.length, `after the last free page comes the lock: ${JSON.stringify(stopped)}`)
      await fits('the lock')
      await picture('5-lock')
      await read(FREE_TO + 1)
      check(size.name, (await seen()).lock === `Unit ${ENTRY.freeUnits + 1} comes with Pro`, 'the address of a locked page opens the lock')
      await page.keyboard.press('ArrowRight')
      await wait(SETTLED)
      check(size.name, (await seen()).lock !== '' && !(await page.$('.tbk-sheet [data-page]')), 'nothing turns past the lock')

      // ── The search ──
      await go(`${HOME}/${ENTRY.id}/find?q=example`)
      await page.waitForSelector('.tbk-hit', { timeout: 8000 })
      await wait(300)
      await fits('search')
      const hits = await page.$$eval('.tbk-hit-page b', (all) => all.map((b) => Number(b.textContent)))
      check(size.name, hits.length > 0 && hits.every((n) => n <= FREE_TO), `the search lists only open pages, not ${hits.filter((n) => n > FREE_TO)}`)
      await picture('6-search')
      await go(`${HOME}/${ENTRY.id}/find?q=lockedword`)
      await wait(900)
      check(size.name, !(await page.$('.tbk-hit')) && await page.evaluate(() => /No page in Units 1 and 2 has/.test(document.body.textContent)), 'a word that stands only in locked units is not found, and nothing says where it is')

      // ── The workbook ──
      const work = `${HOME}/${WORK.id}`
      const labels = () => page.$$eval('.tbk button', (all) => all.map((b) => b.getAttribute('aria-label') || b.textContent))
      const downloads = async () => (await labels()).filter((t) => t.startsWith('Download'))
      await go(work)
      await fits('a workbook')
      await picture('7-workbook')
      for (const uid of ['unpaid', 'paid']) {
        await as(uid)
        for (const paper of ['paper', 'a4']) {
          await go(`${work}?print=${paper}`)
          await fits(`printing, ${uid}`)
          check(size.name, !(await downloads()).length && !(await page.$('.tbk-paper')) && await page.evaluate(() => /Printing comes with Max/.test(document.body.textContent)), `${uid}: told that printing comes with Max, before any paper, and offered no file`)
        }
      }
      await picture('7-printing-not-max')
      // It opens on its cover, also for a teacher whose kept page is in the notes at the end.
      await as('paid')
      await page.evaluate((id) => localStorage.setItem(`zedexams:book-place:paid:${id}`, '25'), WORK.id)
      await go(work)
      await page.evaluate(() => [...document.querySelectorAll('.tbk-btn')].find((b) => b.textContent === 'Open the workbook').click())
      await page.waitForSelector('.tbk-sheet.is-on', { timeout: 8000 })
      await ready()
      await wait(400)
      const front = () => page.evaluate(() => {
        const el = document.querySelector('.tbk-sheet.is-on [data-page="0"]')
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { drawn: /url/.test(el.querySelector('i').style.backgroundImage), left: r.left, right: r.right, W: window.innerWidth, said: document.querySelector('.tbk-count').textContent.trim(), off: document.querySelector('.tbk-parts button').getAttribute('aria-pressed') }
      })
      const shut = await front()
      check(size.name, shut && shut.drawn && /^Front cover/.test(shut.said) && !/of 24/.test(shut.said) && shut.off === 'true', `a workbook opens on its cover, with the answers off: ${JSON.stringify(shut)}`)
      check(size.name, shut && (size.by === 2 ? shut.left > shut.W / 2 - 2 : shut.left >= -1 && shut.right <= shut.W + 1), `the cover lies where a shut book lies: ${JSON.stringify(shut)}`)
      await fits('the cover of a workbook')
      await picture('8-workbook-cover')
      if (size.turns) await slide([[size.width * 0.7, size.height * 0.5], [size.width * 0.7 - 30, size.height * 0.5, 30], [size.width * 0.7 - 60, size.height * 0.5, 30]])
      else { await page.keyboard.press('ArrowRight'); await wait(SETTLED) }
      const turned = await seen()
      check(size.name, turned.page === 1 && turned.address === 1 && !turned.left.length, `the cover turns over to page 1: ${JSON.stringify(turned)}`)
      await page.keyboard.press('ArrowLeft')
      await wait(SETTLED)
      const back = await seen()
      check(size.name, Boolean(await front()) && !back.left.length, `and back to the cover: ${JSON.stringify(back)}`)
      await as('unpaid')
      await go(`${work}/read?page=5`)
      await ready()
      await page.keyboard.press('Tab')
      await fits('a workbook page')
      check(size.name, await page.evaluate(() => /Pages? 5/.test(document.querySelector('.tbk-count').textContent) && /of 24, A4 print/.test(document.querySelector('.tbk-count').textContent)), 'the reader says the printed number and which size it is')
      await picture('8-workbook-page')
      await page.evaluate(() => [...document.querySelectorAll('.tbk-parts button')].find((b) => /With answers/.test(b.textContent)).click())
      await wait(300)
      check(size.name, await page.evaluate(() => window.askedToPay) === 'book-locked', 'the answers ask for Pro')
      for (let i = 0; i < 2; i += 1) { await page.keyboard.press('ArrowRight'); await wait(SETTLED) }
      check(size.name, (await seen()).lock === 'The rest of the workbook comes with Pro', `after the sample comes the lock: ${JSON.stringify(await seen())}`)
      await fits('the lock of a workbook')
      await as('best')
      await go(`${work}?print=paper`)
      await fits('choosing the paper')
      check(size.name, !(await downloads()).length && (await page.$$('.tbk-paper')).length === 2, 'nothing can be downloaded before the paper is chosen')
      for (const paper of ['a3', 'a4']) {
        await go(`${work}?print=${paper}`)
        await fits(`printing on ${paper}`)
        const offered = await downloads()
        check(size.name, offered.length === (paper === 'a3' ? 6 : 9) && offered.every((t) => t.includes(paper.toUpperCase())), `everything offered is for ${paper}: ${offered.length}`)
      }
      await picture('9-printing')
      if (size.touch || size.name === 'computer') {
        await page.evaluate(() => document.querySelector('.tbk-print .tbk-btn.is-go').click())
        await page.waitForFunction(() => /^Saved/.test(document.querySelector('.tbk-print .tbk-btn.is-go').getAttribute('aria-label')), { timeout: 8000 }).catch(() => {})
        check(size.name, (await labels()).some((t) => t.startsWith('Saved')) && !(await page.evaluate(() => window.wentToStorage)), 'a file is fetched and saved, and not by way of Storage')
      }
      // ── The worksheets: looked at, ticked, and saved as one file ──
      const set = `${HOME}/${SETS[0].id}`
      const ticks = () => page.$$eval('.tbk-ws-row input', (all) => all.length)
      for (const uid of ['unpaid', 'paid']) {
        await as(uid)
        await go(set)
        await fits(`worksheets, ${uid}`)
        check(size.name, !(await ticks()) && !(await downloads()).length && (await page.$$('.tbk-ws-row')).length === (uid === 'paid' ? WORK_PAGES : 6), `${uid}: sees the sheets to look at, and none to print`)
      }
      await as('best')
      await go(set)
      check(size.name, (await ticks()) === WORK_PAGES && !(await page.$('.tbk-ws-bar')), 'every sheet can be ticked, and nothing is offered before one is')
      await page.evaluate(() => { [...document.querySelectorAll('.tbk-ws-row input')].slice(1, 4).forEach((box) => box.click()) })
      await wait(300)
      await fits('worksheets, ticked')
      const bar = await page.evaluate(() => { const r = document.querySelector('.tbk-ws-bar').getBoundingClientRect(); return { said: document.querySelector('.tbk-ws-bar b').textContent, top: r.top, bottom: r.bottom, H: window.innerHeight } })
      check(size.name, bar.said === '3 sheets' && bar.top >= 0 && bar.bottom <= bar.H + 1, `the bar with the ticked sheets is on the screen: ${JSON.stringify(bar)}`)
      await picture('10-worksheets')
      await page.evaluate(() => document.querySelector('.tbk-ws-bar .is-go').click())
      await page.waitForFunction(() => /Saved on your device/.test(document.querySelector('.tbk-ws-bar').textContent), { timeout: 8000 }).catch(() => {})
      check(size.name, await page.evaluate(() => /Saved on your device/.test(document.querySelector('.tbk-ws-bar').textContent) && !window.wentToStorage), 'the ticked sheets are saved, and not by way of Storage')
      await page.evaluate(() => document.querySelectorAll('.tbk-ws-row button')[4].click())
      await page.waitForSelector('.tbk-sheet.is-on', { timeout: 8000 })
      await ready()
      const looked = await seen()
      check(size.name, looked.page === 5 && !looked.left.length && await page.evaluate(() => /^Sheets? 5/.test(document.querySelector('.tbk-count').textContent)), `a tap on a name opens that sheet: ${JSON.stringify(looked)}`)
      await fits('a worksheet')
      await picture('10-worksheet')

      await go(`${work}/read?page=20`)
      await ready()
      await page.evaluate(() => [...document.querySelectorAll('.tbk-parts button')].find((b) => /With answers/.test(b.textContent)).click())
      await wait(500)
      await ready()
      const answered = await seen()
      check(size.name, answered.page === (size.by === 2 ? 19 : 20) && !answered.left.length && workSent.some((s) => s.uid === 'best' && s.answers === '1' && Number(s.page) === 20 && s.status === 200), `the answers come on the same page: ${JSON.stringify(answered)}`)
      await fits('the answers')
      await picture('9-answers')
      await as('unpaid')

      if (size.name === 'phone') {
        // A trial opens no more than nothing paid; a learner opens nothing.
        await as('trial')
        await read(FREE_TO + 3)
        check('trial teacher', (await seen()).lock !== '', 'a teacher on the free trial meets the lock')
        await as('learner')
        await page.goto(`${at}${HOME}/${ENTRY.id}/read?page=5`, { waitUntil: 'load' })
        await page.waitForSelector('.tbk-missing', { timeout: 8000 })
        check('learner', !(await page.$('.tbk-page')), 'a learner sees no page')

        // Paying opens the unit that was waited for, without a reload.
        await as('unpaid')
        await read(FREE_TO)
        await ready()
        await page.keyboard.press('ArrowRight')
        await wait(SETTLED)
        await page.click('.is-on .tbk-pay')
        check('paying', await page.evaluate(() => window.askedToPay) === 'book-locked', 'the button asks for the payment screen')
        people.unpaid.plan = 'pro'
        await page.evaluate(() => window.becomes({ uid: 'unpaid', role: 'teacher', teacherPlan: 'pro' }))
        await wait(1200)
        await ready()
        const opened = await seen()
        check('paying', opened.page === FREE_TO + 1 && !opened.left.length, `the locked unit opens at once: ${JSON.stringify(opened)}`)

        // The plan ends while a locked unit is open: the next page is refused, and the lock comes.
        people.unpaid.plan = 'free'
        clock.ahead += 61000
        await page.evaluate(() => document.querySelector('.tbk-parts button:nth-child(2)').click())
        await page.waitForSelector('.is-on .tbk-lock', { timeout: 15000 }).catch(() => {})
        check('plan ended', (await seen()).lock !== '', 'a plan that ends closes the book again')
      }

      // ── Paid: the last unit opens, to the back cover ──
      await as('paid')
      await read(PAGES)
      await ready()
      const last = await seen()
      check(size.name, last.page > PAGES - size.by && last.page <= PAGES, `a paid teacher reads the last page: ${JSON.stringify(last)}`)
      await fits('back cover')
      await page.close()
    }

    // ── What left the server, in the whole run ──
    const wrong = sent.filter((s) => s.status === 200 && s.page > FREE_TO && people[s.uid].role !== 'admin' && !['pro', 'max'].includes(s.plan))
    check('server', !wrong.length, `locked pages were sent: ${JSON.stringify(wrong.slice(0, 5))}`)
    const asked = sent.filter((s) => s.status === 403)
    check('server', asked.length <= 4, `the browser asked for ${asked.length} locked pages (only the plan that ended may)`)
    check('server', sent.some((s) => s.status === 200 && s.page > FREE_TO), 'a paid teacher was sent pages past the lock')
    const loose = workSent.filter((s) => s.uid !== 'best' && (s.answers || s.file || Number(s.page) > 6))
    check('server', !loose.length, `the browser asked for workbook pages, answers or files that are not open: ${JSON.stringify(loose.slice(0, 5))}`)
  } finally {
    await browser.close()
    server.close()
  }

  if (problems.length) {
    console.error(`[books] ${problems.length} of ${checks} checks failed`)
    process.exitCode = 1
  } else console.log(`[books] all ${checks} checks pass at ${SIZES.length} sizes`)
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
