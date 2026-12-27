#!/usr/bin/env node
/* global console, process, document, window */
/**
 * Zedphonics in a real browser: does every child's screen fit, and does a
 * finger work on it?
 *
 * The screens turn themselves a quarter on an upright phone and scale to the
 * room there is (src/features/zedphonics/lib/stageFitCore.js), so jsdom cannot
 * judge them. This draws the REAL pages, on every size below, and checks that
 *
 *   • nothing is cut off, in either direction, on any step of any lesson;
 *   • an upright phone is turned and a sideways one is not turned again;
 *   • a letter can be traced with a finger, from its number 1, and the mark
 *     never leaves the letter;
 *   • a word can be read with a finger: slid slowly, slid fast, and built by
 *     dragging, whichever way the phone is held;
 *   • the word's picture stays away until it has been read;
 *   • a finger catches a flying bird, and a miss costs a bar but no point;
 *   • a letter dragged over the boxes goes into the next one, and a picture
 *     that does not match costs nothing;
 *   • a swipe turns the everyday words, whichever way the phone is held.
 *
 * Why not the real route: /zedphonics is behind a sign-in. The pages, their CSS and the app's built stylesheet are the
 * real ones; only the signed-in account and the teacher's class, which would
 * come from the database, are stand-ins. The children's names are made up.
 *
 * Needs a real Chromium and a `dist/` build, so it is NOT a `test:*` script.
 * CI runs it in three parts, and "Build + mobile smoke" fails unless all three pass. Locally:
 *     npm run build && npm run smoke:zedphonics
 * Set ZEDPHONICS_PICTURES=<folder> to keep a picture of each screen.
 */
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import puppeteer from 'puppeteer'
import { spotAt, traceStrokes } from '../src/features/zedphonics/lib/traceCore.js'
import { TRACE_LETTERS } from '../src/features/zedphonics/lib/traceLetters.js'
import { BIRD_GROUPS } from '../src/features/zedphonics/lib/birds.js'
import { PICTURE_GAME } from '../src/features/zedphonics/lib/pictureGame.js'
import { WORD_GAME } from '../src/features/zedphonics/lib/wordGame.js'
import { EVERYDAY_GROUPS } from '../src/features/zedphonics/lib/everydayWords.js'
import { wideOf } from '../src/features/zedphonics/lib/slideCore.js'
import { GUIDE_PARTS } from '../src/features/zedphonics/lib/teacher/guideParts.js'
import { SOUND_CARDS } from '../src/features/zedphonics/lib/teacher/soundCards.js'
import { SHEET_FILES } from '../src/features/zedphonics/lib/worksheets/pictures.js'
import { picturesOn } from '../src/features/zedphonics/lib/worksheets/sheetDraw.js'
import { SHEET_TOPICS } from '../src/features/zedphonics/lib/worksheets/sheets.js'
import { STORIES, storySteps, withGap } from '../src/features/zedphonics/lib/stories.js'
import { questionsFor } from '../src/features/zedphonics/lib/quickCheck.js'
import { BLEND_LESSONS, LESSONS, MAGIC_LESSONS, OTHER_LESSONS, PART_LESSONS, R_LESSONS, STAGES, TEAM_LESSONS, TRIGRAPH_LESSONS, VOWEL_LESSONS, WORD_LESSONS, lessonSteps, soundAfter, wordParts } from '../src/features/zedphonics/lib/zedphonicsContent.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = join(ROOT, 'public')
const ASSETS = join(ROOT, 'dist/assets')
const PICTURES = process.env.ZEDPHONICS_PICTURES || ''
// ZEDPHONICS_SHARD=2/3 draws the second third of the windows. CI runs three machines side by side.
const [SHARD, SHARDS] = (process.env.ZEDPHONICS_SHARD || '1/1').split('/').map(Number)

const SIZES = [
  { name: 'phone-upright', width: 390, height: 844, touch: true, up: true },
  { name: 'phone-sideways', width: 844, height: 390, touch: true, up: false },
  { name: 'small-phone-with-bars', width: 360, height: 560, touch: true, up: true },
  { name: 'small-phone-sideways-with-bars', width: 640, height: 280, touch: true, up: false },
  { name: 'tablet-upright', width: 820, height: 1180, touch: true, up: true },
  { name: 'computer', width: 1366, height: 768, touch: false, up: false },
  { name: 'computer-large', width: 1920, height: 1000, touch: false, up: false },
]

const ENTRY = `
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ZedphonicsAlphabetPage, ZedphonicsBirdsPage, ZedphonicsCheckPage, ZedphonicsClassPage, ZedphonicsEverydayPage, ZedphonicsGuidePage, ZedphonicsHomePage, ZedphonicsLessonPage, ZedphonicsPicturesPage, ZedphonicsSoundsPage, ZedphonicsStoriesPage, ZedphonicsTeacherPage, ZedphonicsWordsPage, ZedphonicsWorksheetsPage } from './src/features/zedphonics/pages/Zedphonics.js'
createRoot(document.getElementById('root')).render(
  <BrowserRouter><Routes>
    <Route path="/zedphonics" element={<ZedphonicsHomePage />} />
    <Route path="/zedphonics/alphabet" element={<ZedphonicsAlphabetPage />} />
    <Route path="/zedphonics/birds" element={<ZedphonicsBirdsPage />} />
    <Route path="/zedphonics/pictures" element={<ZedphonicsPicturesPage />} />
    <Route path="/zedphonics/words" element={<ZedphonicsWordsPage />} />
    <Route path="/zedphonics/check/:stage" element={<ZedphonicsCheckPage />} />
    <Route path="/zedphonics/everyday" element={<ZedphonicsEverydayPage />} />
    <Route path="/zedphonics/stories" element={<ZedphonicsStoriesPage />} />
    <Route path="/zedphonics/teacher" element={<ZedphonicsTeacherPage />} />
    <Route path="/zedphonics/teacher/class" element={<ZedphonicsClassPage />} />
    <Route path="/zedphonics/teacher/guide" element={<ZedphonicsGuidePage />} />
    <Route path="/zedphonics/teacher/sounds" element={<ZedphonicsSoundsPage />} />
    <Route path="/zedphonics/worksheets" element={<ZedphonicsWorksheetsPage />} />
    <Route path="/zedphonics/lesson/:sound" element={<ZedphonicsLessonPage />} />
  </Routes></BrowserRouter>)
`

/** The class store (lib/class/classStore.js) with its class kept in the browser, for one page after another. */
const CLASS = `
import { afterCheck, afterLesson, placeOf } from './classCore'
const KEY = 'smoke-class'
const read = () => JSON.parse(localStorage.getItem(KEY))
const write = (learners) => localStorage.setItem(KEY, JSON.stringify({ ...read(), ...learners }))
const NAMES = ['Bwalya M.', 'Chanda N.', 'Kondwani B.', 'Nachimuthuwilakashishintulwe Mwansa-Tembo Banda', 'Thandiwe P.']
export const listClasses = async () => [{ id: 'blue', name: 'Grade 1 Blue', learners: read() }, { id: 'red', name: 'Grade 1 Red', learners: null }]
export const listChildren = async () => NAMES.map((name, i) => ({ id: 'c' + i, name }))
export const addClass = async () => write({})
export const saveChild = async (uid, classId, childId, place) => write({ [childId]: place })
const move = (childId, step) => { const next = step(placeOf(read()?.[childId])); if (next) write({ [childId]: next }) }
export const finishLesson = ({ childId }, sound) => move(childId, (place) => afterLesson(place, sound))
export const passCheck = ({ childId }, stage) => move(childId, (place) => afterCheck(place, stage))
export const anyLost = async () => false
`

/** An admin, who has everything, or the free account a test names in the browser: 'learner' or 'teacher'. */
const AUTH = `
const role = localStorage.getItem('smoke-free')
const me = { currentUser: { uid: 'smoke' }, isAdmin: !role, isTeacher: role === 'teacher', userProfile: { role: role || 'admin' } }
export const useAuth = () => me
`

async function bundle() {
  const out = await esbuild.build({
    stdin: { contents: ENTRY, resolveDir: ROOT, loader: 'jsx' },
    bundle: true, write: false, outdir: '/out', format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.js': 'jsx', '.woff2': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'signed-in-account',
      setup(b) {
        b.onResolve({ filter: /contexts\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'stand-in' }))
        b.onResolve({ filter: /class\/classStore$/ }, () => ({ path: 'class', namespace: 'stand-in' }))
        b.onLoad({ filter: /^class$/, namespace: 'stand-in' }, () => ({ contents: CLASS, resolveDir: join(ROOT, 'src/features/zedphonics/lib/class') }))
        b.onLoad({ filter: /^auth$/, namespace: 'stand-in' }, () => ({ contents: AUTH }))
        // The way to pay talks to the database; here a lock only has to be drawn.
        b.onResolve({ filter: /services\/entitlements$/ }, () => ({ path: 'pay', namespace: 'stand-in' }))
        b.onLoad({ filter: /^pay$/, namespace: 'stand-in' }, () => ({ contents: 'export const useUnlockFlow = () => ({ requestUnlock: () => true })' }))
      },
    }],
  })
  const of = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text
  return { js: of('.js'), css: of('.css') }
}

const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' }

/** Serves the page at every /zedphonics path, and the public pictures. */
function serve({ js, css }) {
  const app = readdirSync(ASSETS).filter((f) => /^index-.*\.css$/.test(f)).map((f) => readFileSync(join(ASSETS, f), 'utf8')).join('\n')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/zph.css"></head>
<body><div id="root"></div><script src="/app.js"></script></body></html>`
  const made = { '/app.js': [js, 'text/javascript'], '/zph.css': [css, 'text/css'], '/app.css': [app, 'text/css'] }
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x')
    const [body, type] = made[pathname] || []
    if (body !== undefined) { res.writeHead(200, { 'content-type': type }); res.end(body); return }
    const file = join(PUBLIC, pathname)
    if (extname(pathname)) {
      const ok = file.startsWith(PUBLIC + sep) && existsSync(file)
      res.writeHead(ok ? 200 : 404, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
      res.end(ok ? readFileSync(file) : '')
      return
    }
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(html)
  })
  return new Promise((done) => { server.listen(0, '127.0.0.1', () => done(server)) })
}

/** Runs in the page: anything drawn outside the window, or spilling out of its own box. */
function cutOff() {
  const page = document.querySelector('.zph-page')
  // One stage opened on a computer scrolls inside its own place, if it has to.
  const scrolls = page.classList.contains('is-wide') && Boolean(document.querySelector('.zph-door-stage'))
  const W = window.innerWidth
  const H = window.innerHeight
  const out = []
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').join('.')} "${(el.getAttribute('aria-label') || el.textContent || '').slice(0, 30)}"`
  for (const el of document.querySelectorAll('.zph button, .zph a, .zph h1, .zph h2, .zph img, .zph svg, .zph .zph-reading, .zph [role="slider"], .zph .zph-note')) {
    const r = el.getBoundingClientRect()
    // A sentence is longer than its card on purpose: the line moves along inside it. Birds fly in and out of theirs,
    // and a door cuts off its own picture.
    if (!r.width || !r.height || el.closest('.zph-runner, .zph-read-line, .zph-flock, .zph-far-birds, .zph-scenery, .zph-door-pic, .zph-pal, .zph-door-land, .zph-way-sky')) continue
    if (r.left < -1 || r.right > W + 1 || (!scrolls && (r.top < -1 || r.bottom > H + 1))) out.push(`${name(el)} is cut off`)
  }
  for (const el of document.querySelectorAll('.zph button, .zph a, .zph .zph-chip, .zph .zph-title, .zph .zph-ask, .zph .zph-door-name')) {
    // A door's picture flies through it and a friend's legs swing out of its box, on purpose. The door's name is measured by itself.
    if (el.matches('.zph-door, .zph-pal')) continue
    if (el.closest('.zph-flock')) { if (el.querySelector('.zph-bird-says').offsetWidth > el.clientWidth) out.push(`${name(el)}: its letters are wider than the bird`); continue }
    if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth) out.push(`${name(el)} spills ${el.scrollWidth - el.clientWidth}px sideways`)
    if (el.scrollHeight > el.clientHeight + 6 && el.clientHeight && !el.querySelector('.zph-reading') && !el.classList.contains('zph-reading')) out.push(`${name(el)} spills ${el.scrollHeight - el.clientHeight}px down`)
  }
  for (const el of document.querySelectorAll('.zph-read.is-done')) if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) out.push('a sentence that was read does not fit its card')
  // A story's picture keeps its shape and is big enough to see; its page and its book hold all that is in them.
  for (const el of document.querySelectorAll('.zph-tale-pic')) {
    const [w, h] = [el.offsetWidth, el.offsetHeight]
    if (h < 60 || Math.abs(w / h - (el.matches('.is-scene') ? 1.6 : 1.72)) > 0.12) out.push(`a story's picture is ${w} by ${h}`)
  }
  for (const el of document.querySelectorAll('.zph-tale-page, .zph-story-book, .zph-tale-foot, .zph-look-top')) if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) out.push(`${name(el)} is too full: ${el.scrollWidth} by ${el.scrollHeight} in ${el.clientWidth} by ${el.clientHeight}`)
  for (const rail of document.querySelectorAll('.zph-rail')) {
    const kids = [...rail.children].map((k) => [k.offsetTop, k.offsetTop + k.offsetHeight])
    if (kids.length && (Math.min(...kids.map((k) => k[0])) < 0 || Math.max(...kids.map((k) => k[1])) > page.offsetHeight + 1)) out.push('a side column is taller than the screen')
  }
  // Nothing sits on top of anything else, and every button is big enough for a small finger.
  const parts = [...document.querySelectorAll('.zph button, .zph a, .zph h1, .zph h2, .zph .zph-where, .zph .zph-note, .zph .zph-bars, .zph .zph-far, .zph .zph-letter-pics, .zph .zph-letter-pair, .zph .zph-letter-line, .zph .zph-slot, .zph .zph-reveal, .zph .zph-cheer, .zph .zph-friends, .zph .zph-rule p, .zph .zph-magic, .zph .zph-ask, .zph .zph-shut p, .zph .zph-points, .zph .zph-dots, .zph .zph-end-card p, .zph .zph-done-sounds, .zph .zph-day, .zph .zph-day-line, .zph .zph-day-words, .zph .zph-marks, .zph .zph-card > .zph-day-stars, .zph .zph-day-back, .zph .zph-tip, .zph .zph-robot, .zph .zph-name, .zph .zph-tale-pic, .zph .zph-tale-lines, .zph .zph-tale-line > span, .zph .zph-star-bars, .zph .zph-story-book > b, .zph .zph-finish-line > span')]
    .filter((el) => !(el.matches('.zph-note') && !el.textContent) && !el.closest('.zph-read-line, .zph-flock')).map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width && r.height)
  parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => {
    if (a.el.contains(b.el) || b.el.contains(a.el)) return
    const over = Math.min(Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top))
    if (over > 3) out.push(`${name(a.el)} and ${name(b.el)} overlap by ${Math.round(over)}px`)
  }))
  for (const { el, r } of parts) if (el.matches('button, a') && Math.min(r.width, r.height) < Math.min(40, Math.min(W, H) / 10)) out.push(`${name(el)} is only ${Math.round(Math.min(r.width, r.height))}px`)
  for (const img of document.querySelectorAll('.zph img')) if (img.complete && !img.naturalWidth) out.push(`${img.getAttribute('src')} did not load`)
  return out
}

const settle = (ms) => new Promise((done) => { setTimeout(done, ms) })

async function drag(page, size, from, to) {
  const steps = 14
  const at = (i) => [from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]
  const hand = size.touch
    ? { down: (p) => page.touchscreen.touchStart(...p), move: (p) => page.touchscreen.touchMove(...p), up: () => page.touchscreen.touchEnd() }
    : { down: async (p) => { await page.mouse.move(...p); await page.mouse.down() }, move: (p) => page.mouse.move(...p), up: () => page.mouse.up() }
  await hand.down(at(0))
  for (let i = 1; i <= steps; i += 1) await hand.move(at(i))
  await hand.up()
  await settle(60)
}

/** The two ends of the line under the word, as the child sees them: left, right. */
const lineEnds = (page, what) => page.evaluate((selector) => {
  const up = document.querySelector('.zph-window').dataset.turned === 'yes'
  const all = [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect())
  const a = all[0]
  const b = all.at(-1)
  const mid = (r) => (up ? r.left + r.width / 2 : r.top + r.height / 2)
  return up ? [[mid(a), a.top + 4], [mid(b), b.bottom - 1]] : [[a.left + 4, mid(a)], [b.right - 1, mid(b)]]
}, what)

/** Traces a letter with a finger, as a child would, and says what went wrong. */
async function trace(page, size, letter) {
  const shape = TRACE_LETTERS[letter]
  const strokes = traceStrokes(shape)
  const box = await page.evaluate(() => { const r = document.querySelector('.zph-trace svg').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } })
  const [vx, vy, vw, vh] = shape.view
  const one = size.up ? Math.min(box.h / vw, box.w / vh) : Math.min(box.w / vw, box.h / vh)
  // From the letter's own drawing to the screen, a quarter turned on an upright phone.
  const on = ({ x, y }) => {
    const [a, b] = [(x - vx - vw / 2) * one, (y - vy - vh / 2) * one]
    return size.up ? [box.x - b, box.y + a] : [box.x + a, box.y + b]
  }
  const hand = size.touch
    ? { down: (p) => page.touchscreen.touchStart(...p), move: (p) => page.touchscreen.touchMove(...p), up: () => page.touchscreen.touchEnd() }
    : { down: async (p) => { await page.mouse.move(...p); await page.mouse.down() }, move: (p) => page.mouse.move(...p), up: () => page.mouse.up() }
  const said = () => page.evaluate(() => ({ done: document.querySelector('.zph-trace svg').dataset.traced === 'yes', ink: document.querySelectorAll('[data-ink]').length }))
  const out = []
  // A finger that starts in the corner leaves nothing.
  await hand.down(on({ x: vx + 8, y: vy + 8 }))
  await hand.move(on({ x: vx + 30, y: vy + 30 }))
  await hand.up()
  if ((await said()).ink) out.push('a finger off the letter leaves a line')
  for (const s of strokes) {
    await hand.down(on(spotAt(s, 0)))
    for (let at = 0; at < s.length; at += 24) await hand.move(on(spotAt(s, at)))
    await hand.move(on(spotAt(s, s.length)))
    await hand.up()
  }
  await settle(60)
  if (!(await said()).done) out.push('a finger along the letter does not trace it')
  return out
}

/**
 * The lessons one size goes through: every letter, and a share of the word,
 * two-letter, blend, magic e, vowel team, r, three-letter, other-spelling and word-part lessons. Those differ only in their words, so each is read at
 * one size, and the ones with the widest words at every size.
 */
const lessonsFor = (size) => {
  const at = SIZES.indexOf(size)
  const share = [...WORD_LESSONS, ...TEAM_LESSONS, ...BLEND_LESSONS, ...MAGIC_LESSONS, ...VOWEL_LESSONS, ...R_LESSONS, ...TRIGRAPH_LESSONS, ...OTHER_LESSONS, ...PART_LESSONS].filter((l, i) => WIDEST.includes(l.sound) || i % SIZES.length === at)
  return [...LESSONS, ...share]
}
const GLIDE = 320
/** A door's page has come up, and the dots of a touch are gone. */
const DOOR = 900

/** Catches a bird that says `right`, or one that doesn't, with a finger, once one is well inside the sky. */
async function catchBird(page, size, right) {
  for (let tries = 0; tries < 300; tries += 1) {
    const spot = await page.evaluate((want) => {
      const sky = document.querySelector('.zph-sky').getBoundingClientRect()
      const ask = document.querySelector('[data-find]').dataset.find
      for (const el of document.querySelectorAll('.zph-bird:not(:disabled)')) {
        const r = el.getBoundingClientRect()
        if ((el.getAttribute('aria-label') === ask) === want && r.left > sky.left && r.right < sky.right && r.top > sky.top && r.bottom < sky.bottom) return [r.left + r.width / 2, r.top + r.height / 2]
      }
      return null
    }, right)
    if (spot) { await (size.touch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot)); return }
    await settle(100)
  }
  throw new Error(`no ${right ? 'right' : 'other'} bird came into the sky`)
}

/** The birds game: every part's first turn at every size, and one part played to its end. */
async function playBirds(page, size, { open, look, press }) {
  const problems = []
  const begin = async (group, part) => {
    await page.evaluate((saved) => localStorage.setItem('zedexams:zedphonics:birds:smoke', JSON.stringify(saved)), { [group]: part })
    await open(`/zedphonics/birds?group=${group}`)
  }
  const said = () => page.evaluate(() => ({ points: Number(document.querySelector('.zph-points span').textContent), glowing: document.querySelectorAll('.is-glowing').length, birds: document.querySelectorAll('.zph-bird').length }))
  // Wherever its wave takes it, a bird keeps its letters inside the sky and off the letters of the others.
  const inTheAir = async (what) => {
    // The buttons keep to one thin strip, and the birds get the rest.
    const [wide, tall] = await page.evaluate(() => { const [sky, all] = ['.zph-sky', '.zph-page'].map((q) => document.querySelector(q)); return [sky.offsetWidth / all.offsetWidth, sky.offsetHeight / all.offsetHeight] })
    if (wide < 0.94 || tall < 0.76) problems.push(`${what}: the sky takes ${Math.round(wide * 100)}% of the width and ${Math.round(tall * 100)}% of the height`)
    for (const p of await page.evaluate(() => {
      const sky = document.querySelector('.zph-sky').getBoundingClientRect()
      const up = document.querySelector('.zph-window').dataset.turned === 'yes'
      const says = [...document.querySelectorAll('.zph-bird:not(:disabled) .zph-bird-says')].map((el) => ({ text: el.textContent, r: el.getBoundingClientRect() }))
      const out = says.filter(({ r }) => (up ? r.left < sky.left - 1 || r.right > sky.right + 1 : r.top < sky.top - 1 || r.bottom > sky.bottom + 1)).map(({ text }) => `${text} leaves the sky at its top or bottom`)
      says.forEach((a, i) => says.slice(i + 1).forEach((b) => {
        if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 3 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 3) out.push(`${a.text} covers ${b.text}`)
      }))
      const beating = new Set(document.getAnimations().map((a) => a.animationName))
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const name of ['zph-cross', 'zph-climb', 'zph-tilt', 'zph-beat']) if (!beating.has(name)) out.push(`no ${name}: the birds are stiff`)
      return out
    })) problems.push(`${what}: ${p}`)
  }
  await open('/zedphonics/birds')
  await look('birds')
  for (const { n, parts } of BIRD_GROUPS) {
    for (const part of parts.keys()) {
      await begin(n, part)
      await look(`birds-${n}-${part + 1}`)
      for (let i = 0; i < 3; i += 1) { await inTheAir(`birds-${n}-${part + 1}`); await settle(150) }
    }
  }
  // Someone who has turned motion off gets the same birds, holding still, all of them in the sky.
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await begin(4, 5)
  await look('birds-still')
  await inTheAir('birds-still')
  const still = await page.evaluate(() => { const sky = document.querySelector('.zph-sky').getBoundingClientRect(); return [...document.querySelectorAll('.zph-bird-says')].filter((el) => { const r = el.getBoundingClientRect(); return r.left >= sky.left && r.right <= sky.right && r.top >= sky.top && r.bottom <= sky.bottom }).length })
  if (still !== 12) problems.push(`birds: with motion off ${still} of 12 can be seen`)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }])

  // The smallest screen plays the part with the longest letters and hints, the others the shortest part.
  const [group, part] = size.name === 'small-phone-with-bars' ? [9, 3] : [3, BIRD_GROUPS[2].parts.length - 1]
  await begin(group, part)
  await settle(1400)
  // A bird sings when it is tapped, and only then. The notes are counted as the browser starts them.
  await page.evaluate(() => {
    window.sung = 0
    const { start } = OscillatorNode.prototype
    OscillatorNode.prototype.start = function count(...at) { window.sung += 1; return start.apply(this, at) }
  })
  for (const right of [true, false, false]) {
    const before = await page.evaluate(() => window.sung)
    await catchBird(page, size, right)
    await settle(60)
    if ((await page.evaluate(() => window.sung)) <= before) problems.push(`birds: a ${right ? 'right' : 'wrong'} bird does not sing`)
  }
  const helped = await said()
  if (!(await page.evaluate(() => document.querySelector('.zph-lives')?.getAttribute('aria-label') === '5 of 7 bars left'))) problems.push('birds: two wrong taps do not cost two bars')
  if (helped.points !== 1 || helped.glowing !== 2) problems.push(`birds: one right and two wrong taps give ${helped.points} points and ${helped.glowing} glowing birds`)
  await look('birds-help')
  await catchBird(page, size, true)
  await catchBird(page, size, true)
  const turns = BIRD_GROUPS[group - 1].parts[part].length + 1
  for (let turn = 1; turn < turns; turn += 1) {
    await page.waitForFunction((label) => document.querySelector('.zph-bars')?.getAttribute('aria-label') === label, { timeout: 8000 }, `Turn ${turn + 1} of ${turns}`)
    const now = await said()
    if (now.points !== turn * 3) problems.push(`birds: ${now.points} points after ${turn} turns`)
    if (now.birds !== (turn === 1 ? 6 : 12)) problems.push(`birds: ${now.birds} birds in turn ${turn + 1}`)
    await look(`birds-turn-${turn + 1}`)
    await page.evaluate(() => { const ask = document.querySelector('[data-find]').dataset.find; document.querySelectorAll('.zph-bird').forEach((b) => { if (b.getAttribute('aria-label') === ask) b.click() }) })
  }
  await page.waitForSelector('.zph-end-card', { timeout: 8000 })
  await look('birds-end')
  // The end of a whole group leads on to the next one.
  if (group === 3) {
    await press('Go to group 4 st fl')
    await page.waitForSelector('.zph-sky')
    await look('birds-next-group')
  }
  return problems
}

/** The picture game and Build the word: a round of every group at every size, played as a child would, with a miss in it. */
async function playWords(page, size, { open, look, press, has }) {
  const problems = []
  const bar = (n, of) => page.waitForFunction((label) => document.querySelector('.zph-bars')?.getAttribute('aria-label') === label, { timeout: 8000 }, `Word ${n} of ${of}`)
  const roomy = async (what) => {
    const [wide, tall] = await page.evaluate(() => { const [game, all] = ['.zph-match, .zph-word-game', '.zph-page'].map((q) => document.querySelector(q)); return [game.offsetWidth / all.offsetWidth, game.offsetHeight / all.offsetHeight] })
    if (wide < 0.94 || tall < 0.76) problems.push(`${what}: the game takes ${Math.round(wide * 100)}% of the width and ${Math.round(tall * 100)}% of the height`)
  }
  await open('/zedphonics/pictures')
  await look('pictures')
  for (const { n, items } of PICTURE_GAME.groups) {
    await open(`/zedphonics/pictures?group=${n}`)
    await look(`pictures-${n}`, 500)
    await roomy(`pictures-${n}`)
    // The rest of the round only where it can differ: the group with the longest words.
    if (n !== 9) continue
    const round = items.slice(0, 6)
    for (const [at, { text, opts }] of round.entries()) {
      await bar(at + 1, at > 1 ? 7 : 6)
      const said = await page.evaluate(() => document.querySelector('.zph-map').dataset.word)
      if (said !== text) problems.push(`pictures: ${said} where ${text} should be`)
      const tap = (name) => page.evaluate((file) => [...document.querySelectorAll('.zph-match-pics button')].find((b) => b.querySelector('img').src.endsWith(`/${file}.webp`)).click(), name)
      if (at === 0) {
        // A finger along the lines under the word lights each sound in turn.
        const [from, to] = await page.evaluate(() => { const all = [...document.querySelectorAll('.zph-map .zph-track')].map((el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }); return [all[0], all.at(-1)] })
        await page.evaluate(() => { window.litParts = new Set(); const row = document.querySelector('.zph-map .zph-row'); new MutationObserver(() => { const b = row.querySelector('.is-lit'); if (b) window.litParts.add([...row.querySelectorAll('button')].indexOf(b)) }).observe(row, { subtree: true, attributes: true }) })
        await drag(page, size, from, to)
        const [lit, all] = await page.evaluate(() => [window.litParts.size, document.querySelectorAll('.zph-map button').length])
        if (lit !== all) problems.push(`pictures: a finger along the word lights ${lit} of its ${all} sounds`)
        await settle(600)
      }
      if (at === 1) {
        await tap(opts[1])
        await look('pictures-near', 600)
        await tap(opts[2])
        await settle(60)
        if (!(await has('.zph-match-pics .is-lit'))) problems.push('pictures: two misses do not show the right one')
        await look('pictures-shown', 600)
      }
      await tap(opts[0])
      await settle(60)
      if (!(await has('.zph-match-pics .is-right'))) problems.push(`pictures: the picture of ${text} is not right`)
      if (at === 0) await look('pictures-right', 1000)
    }
  }
  await open('/zedphonics/words')
  await look('words')
  for (const group of WORD_GAME.groups) {
    const { n } = group
    await open(`/zedphonics/words?group=${n}`)
    await look(`words-${n}`)
    await roomy(`words-${n}`)
  }
  // The last group: ship, its first letter dragged into the box, the others tapped.
  const spot = (label) => page.evaluate((want) => { const r = document.querySelector(`[aria-label="${want}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, label)
  await press('Letter p')
  await look('words-near', 600)
  await drag(page, size, await spot('Letter sh'), await spot('Box 1, empty'))
  await page.waitForSelector('[aria-label="Box 1: sh"]', { timeout: 3000 }).catch(() => problems.push('words: a letter dragged over the box does not go in'))
  await press('Letter i')
  await look('words-two', 600)
  await press('Letter p')
  await look('words-sung', 700)
  await page.waitForSelector('.zph-word-built .zph-pic', { timeout: 5000 }).catch(() => problems.push('words: no picture after the word was built'))
  await look('words-built', 500)
  await bar(2, 4)
  return problems
}

/** The everyday words: every group met, one practised with a miss in it, and the game's own birds. */
async function practiseWords(page, size, { open, look, press }) {
  const problems = []
  // The groups before are known and one word was missed, so the group shows with every mark a card can wear.
  const begin = async (at, show = '') => {
    const stars = Object.fromEntries(EVERYDAY_GROUPS.slice(0, at).flat().map((w) => [w, 3]))
    await page.evaluate((saved) => localStorage.setItem('zedexams:zedphonics:everyday:smoke', JSON.stringify(saved)), { stars, missed: [EVERYDAY_GROUPS[at][0]], words: EVERYDAY_GROUPS[at], days: 12, last: 'before' })
    await open(`/zedphonics/everyday${show && `?show=${show}`}`)
  }
  const count = () => page.evaluate(() => [...document.querySelectorAll('.zph-where')].map((el) => el.textContent).find((t) => / of 5/.test(t)))
  // A group fits by its widest word, so the first and the widest ones are looked at card by card.
  const widest = [...EVERYDAY_GROUPS.keys()].sort((a, b) => Math.max(...EVERYDAY_GROUPS[b].map(wideOf)) - Math.max(...EVERYDAY_GROUPS[a].map(wideOf))).slice(0, 3)
  for (const at of EVERYDAY_GROUPS.keys()) {
    await begin(at)
    await look(`everyday-${at + 1}`)
    if (at && !widest.includes(at)) continue
    await press('One by one')
    for (let n = 1; n <= 5; n += 1) { await look(`everyday-${at + 1}-word-${n}`); await press('Next word') }
    if (at) continue
    const [x, y] = await page.evaluate(() => { const r = document.querySelector('.zph-flash').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
    await drag(page, size, size.up ? [x, y + 60] : [x + 60, y], size.up ? [x, y - 60] : [x - 60, y])
    if ((await count()) !== '2 of 5') problems.push(`everyday: a swipe shows ${await count()}`)
  }
  await open('/zedphonics/everyday')
  await press('See all the words')
  for (let n = 1; n <= EVERYDAY_GROUPS.length / 5; n += 1) { await look(`everyday-all-${n}`); await press('More groups') }
  for (const at of [0, ...widest]) { await begin(at, 'birds'); await look(`everyday-birds-${at + 1}`) }

  await begin(4, 'tap')
  await look('everyday-tap')
  const bar = (n, of) => page.waitForFunction((label) => document.querySelector('.zph-bars')?.getAttribute('aria-label') === label, { timeout: 6000 }, `Word ${n} of ${of}`)
  for (let n = 1; n <= 10; n += 1) {
    await bar(n, Math.min(10, 4 + n))
    await press('I don\u2019t know yet')
    if (n === 1) await look('everyday-tap-shown')
  }
  await page.waitForSelector('.zph-day-end', { timeout: 6000 })
  await look('everyday-end-back')
  // A good day: the last group again, with every word right and three stars each.
  await page.evaluate((words) => localStorage.setItem('zedexams:zedphonics:everyday:smoke', JSON.stringify({ stars: Object.fromEntries(words.map((w, i) => [w, i < words.length - 5 ? 3 : 2])), missed: [], words: words.slice(-5), days: 12, last: 'before' })), EVERYDAY_GROUPS.flat())
  await open('/zedphonics/everyday?show=tap')
  for (const [i, word] of EVERYDAY_GROUPS.at(-1).entries()) { await bar(i + 1, 5); await press(word) }
  await page.waitForSelector('.zph-day-end', { timeout: 6000 })
  await look('everyday-end')
  return problems
}

/** Each story from its cover to its end, read with a finger. */
async function readStoriesThrough(page, size, { open, look, press, has }) {
  const problems = []
  await open('/zedphonics/stories')
  await look('stories')
  for (const story of STORIES) {
    await open(`/zedphonics/stories?story=${story.id}`)
    for (const [n, step] of storySteps(story).entries()) {
      const what = `story-${story.id}-${n + 1}-${step.kind}`
      await look(what)
      if (step.kind === 'read') {
        if (await has('.zph-tale-pic')) problems.push(`${what}: a picture shows before the sentence is read`)
        await drag(page, size, ...(await lineEnds(page, '.zph-read')))
        if (!(await has('.zph-tale-line'))) problems.push(`${what}: a finger under the words does not read them`)
        if ((await has('.zph-tale-pic')) !== Boolean(story.pics[step.i])) problems.push(`${what}: not the picture of the sentence that was read`)
        await look(`${what}-read`)
      }
      if (step.kind === 'finish') {
        const { end } = withGap(step.text)
        await press(`The word ${story.ends[step.i].find((w) => w !== end)}`)
        await look(`${what}-near`)
        await press(`The word ${end}`)
        await look(`${what}-right`)
      }
      if (step.kind !== 'end') await press('Next')
    }
    await press('Finish')
  }
  await look('stories-read', DOOR)
  return problems
}

/** The teacher's pages: my class, the guide, a card for each sound and the worksheets. Upright, they scroll, nothing is wider than the window, and a sheet is a real file. */
async function lookAtTeacher(page, size, base) {
  const problems = []
  const wrong = () => page.evaluate(() => {
    const out = []
    const desk = document.querySelector('.zph-desk')
    if (desk.scrollWidth > desk.clientWidth) out.push(`the page is ${desk.scrollWidth - desk.clientWidth}px too wide`)
    for (const el of desk.querySelectorAll('button, a, img, h1, h2, h3, p, .zph-parts')) {
      const r = el.getBoundingClientRect()
      const name = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.getAttribute('alt') || el.textContent).slice(0, 40)}"`
      if (r.left < 0 || r.right > window.innerWidth + 1) out.push(`${name} is cut off`)
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth) out.push(`${name} spills sideways`)
      if (el.matches('button, a') && Math.min(r.width, r.height) < 44) out.push(`${name} is only ${Math.round(Math.min(r.width, r.height))}px`)
      if (el.matches('img:not(.zph-class-all img)') && (!el.naturalWidth || Math.abs(r.height / r.width - 1123 / 794) > 0.02)) out.push(`${name} is not a whole A4 page`)
    }
    return out
  })
  const look = async (what) => {
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = ok; i.onerror = ok })))]))
    for (const p of await wrong()) problems.push(`${what}: ${p}`)
    if (PICTURES) await page.screenshot({ path: join(PICTURES, `${size.name}--${what}.webp`), type: 'webp', quality: 80 })
  }
  const visit = async (path, what) => {
    await page.goto(`${base}/zedphonics/${path}`, { waitUntil: 'load', timeout: 30_000 })
    await page.waitForSelector('.zph-desk')
    await look(what)
  }
  await visit('teacher', 'teacher')
  // A teacher who has not paid: the free parts, and a lock on the ways into the rest.
  await page.evaluate(() => localStorage.setItem('smoke-free', 'teacher'))
  for (const [path, what] of [['teacher', 'all'], ['teacher/sounds', 'sounds'], ['teacher/sounds?card=bl', 'card']]) await visit(path, `free-teacher-${what}`)
  await page.evaluate(() => localStorage.removeItem('smoke-free'))
  // My class: nobody yet, a choice of classes, the children, and one child, whose lesson moves them on.
  await visit('teacher/class', 'class-none')
  await page.evaluate(() => [...document.querySelectorAll('.zph-desk button')].find((b) => b.textContent === 'Add from Class List').click())
  await look('class-which')
  await page.evaluate(() => localStorage.setItem('smoke-class', JSON.stringify({ c1: { sound: 'e_e', level: 5 }, c2: { sound: 'ough', level: 9 }, c3: { sound: 'thr', level: 4 } })))
  await visit('teacher/class', 'class')
  await visit('teacher/class?class=blue&child=c3', 'class-child')
  await page.goto(`${base}/zedphonics/lesson/s?for=child&class=blue&child=c0`, { waitUntil: 'load', timeout: 30_000 })
  const press = (label) => page.evaluate((want) => { const el = [...document.querySelectorAll('.zph button, .zph-desk a')].find((b) => b.textContent.trim() === want); el?.click(); return Boolean(el) }, label)
  await page.waitForSelector('.zph-page')
  while (await press('Next')) await settle(30)
  for (const p of await page.evaluate(cutOff)) problems.push(`class-lesson-done: ${p}`)
  if (!(await press('Back to teacher'))) problems.push('class: no way back from the lesson')
  await page.waitForSelector('.zph-class-do')
  if (!(await page.evaluate(() => document.querySelector('.zph-class-do .zph-class-sound b').textContent === 'a'))) problems.push('class: finishing s does not move the child on to a')
  for (const { id } of GUIDE_PARTS.filter((p) => !p.tryIt)) await visit(`teacher/guide?part=${id}`, `guide-${id}`)
  await visit('teacher/guide?part=break', 'guide-break')
  await page.click('.zph-guide-try .is-main')
  await look('guide-apart')
  // The list, a plain note, the two with a table and the longest one.
  for (const id of ['all', 'blending', 'rules', 'order', 'home-language']) await visit(`teacher/guide?note=${id}`, `note-${id}`)
  for (let n = 1; n <= 10; n += 1) await visit(`teacher/sounds?stage=${n}`, `sounds-${n}`)
  await visit('teacher/sounds?show=1&stage=2', 'sounds-show')
  // The cards share one page: the longest of each part shows whether it holds.
  const long = (f) => SOUND_CARDS.reduce((a, c) => (f(c).length > f(a).length ? c : a)).id
  for (const id of new Set([long((c) => c.say), long((c) => c.mouth), long((c) => c.slip), long((c) => c.game[1]), long((c) => c.words), long((c) => c.big), 's', 'join-1'])) await visit(`teacher/sounds?card=${id}`, `card-${id}`)
  // The computer sees every topic; the other sizes one of each kind of sheet.
  const kinds = (topic) => topic.sheets.map((s) => s.kind).join()
  for (const topic of SHEET_TOPICS.filter((t, i) => size.name === 'computer' || SHEET_TOPICS.findIndex((o) => kinds(o) === kinds(t)) === i)) {
    await visit(`worksheets?topic=${topic.id}`, `worksheets-${topic.id}`)
    // An outline that is a file must be in the sheet, not its stand-in.
    const shown = await page.$$eval('.zph-desk-look img', (all) => all.map((i) => new Set(decodeURIComponent(i.src).match(/data:image\/webp[^"]*/g)).size))
    topic.sheets.forEach((sheet, i) => {
      const want = picturesOn(sheet).filter((w) => SHEET_FILES.includes(w)).length
      if (shown[i] !== want) problems.push(`worksheets-${topic.id}: ${sheet.name} shows ${shown[i]} of its ${want} outlines`)
    })
  }
  await page.click('.zph-desk-look')
  await look('worksheets-large')
  if (size.name === 'phone-upright' || size.name === 'computer') {
    // Catch the file as it is made, whichever way the browser would then save it.
    await page.evaluate(() => {
      window.Blob = class extends window.Blob {
        constructor(parts, options) {
          super(parts, options)
          if (options?.type === 'application/pdf') this.arrayBuffer().then((b) => { window.savedSheet = { size: b.byteLength, start: String.fromCharCode(...new Uint8Array(b, 0, 5)) } })
        }
      }
    })
    await page.click('.zph-desk-large .is-main')
    const saved = await page.waitForFunction(() => window.savedSheet, { timeout: 20_000 }).then((h) => h.jsonValue()).catch(() => null)
    if (!saved || saved.start !== '%PDF-' || saved.size < 50_000) problems.push(`worksheets: Download made ${saved ? `a file of ${saved.size} bytes` : 'no file'}`)
    else console.log(`[zedphonics] ${size.name}: a worksheet is a PDF of ${Math.round(saved.size / 1024)} KB`)
  }
  return problems
}

const PHOTOS = ['phone-upright', 'computer']
const WIDEST = ['op', 'wh', 'mp', 'spr', 'squ', 'e_e', 'o_e-more', 'ee', 'aw', 'air', 'ough', 'rr', 'ch-chef', 'u-music', 'gu-penguin', 'nch', 'ey-they', 'ti-ci', 'sion', 'c-soft', 'g-soft', 'est', 'y-to-i', 'ment', 'dis', 'short-not'] // mop, which, lamp, sprung, squ itself, them and theme, smoke, three spellings and six words, launch, three spellings of three letters, doughnut, parrot, machine, music, penguin, branch, weight, patient, decision, and the rules of c and g

/**
 * One share of a size's screens: 'screens', 'teacher', or half of the lessons
 * (0 or 1). The shares run side by side, each in a window that shares nothing
 * with the others, because nearly all the time goes to the lessons.
 */
async function run(size, part, browser, base) {
  const problems = []
  const page = await browser.newPage()
  page.on('pageerror', (err) => problems.push(`error on the page: ${err.message}`))
  await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1, isMobile: size.touch, hasTouch: size.touch })
  // The lessons and the teacher's pages are laid out the same with motion turned off, and 21 windows that keep
  // redrawing a nudging arrow take the runner past its time limit. The front page, the games and the stories keep theirs.
  if (part !== 'screens') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  // A machine with no mouse plugged in, like a CI runner, may say it has none: a computer always has one here.
  if (!size.touch) {
    await page.evaluateOnNewDocument(() => {
      const real = window.matchMedia.bind(window)
      window.realMouse = real('(hover: hover) and (pointer: fine)').matches
      window.matchMedia = (query) => (query.includes('pointer: fine') ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} } : real(query))
    })
  }
  const press = (label) => page.evaluate((want) => {
    const el = [...document.querySelectorAll('.zph button, .zph a')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === want)
    if (!el) throw new Error(`no button "${want}"`)
    el.click()
  }, label)
  // `still`: how long the screen needs to come to rest. Only the slide line glides (.3s).
  const look = async (what, still = 80) => {
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = ok; i.onerror = ok })))]))
    await settle(still)
    const wrong = await page.evaluate(cutOff)
    for (const p of wrong) problems.push(`${what}: ${p}`)
    // A picture takes longer than the check itself: two sizes keep them all, the rest only what is wrong.
    if (PICTURES && (wrong.length || PHOTOS.includes(size.name) || what.startsWith('front'))) await page.screenshot({ path: join(PICTURES, `${size.name}--${what}.webp`), type: 'webp', quality: 80 })
  }
  const open = async (path) => { await page.goto(`${base}${path}`, { waitUntil: 'load', timeout: 30_000 }); await page.waitForSelector('.zph-page') }
  const has = (selector) => page.evaluate((s) => Boolean(document.querySelector(s)), selector)

  const readLessons = async (lessons) => {
    for (const lesson of lessons) {
      await open(`/zedphonics/lesson/${lesson.sound}`)
      const steps = lessonSteps(lesson)
      for (const [n, step] of steps.entries()) {
        const what = `lesson-${lesson.sound}-${String(n + 1).padStart(2, '0')}-${step.kind}${step.word ? `-${step.word.text}` : ''}`
        await look(what)
        if (step.kind === 'trace') {
          for (const p of await trace(page, size, lesson.sound)) problems.push(`${what}: ${p}`)
          await look(`${what}-traced`, GLIDE)
        }
        if (step.kind === 'say') {
          for (let n = 1; n <= 5; n += 1) await press(`Star ${n}`)
          await look(`${what}-said`)
        }
        if (step.kind === 'slow' || step.kind === 'fast') {
          if (step.kind === 'fast' && (await has('[data-reveal] .zph-pic'))) problems.push(`${what}: the picture shows before the word is read`)
          await drag(page, size, ...(await lineEnds(page, '[data-part]')))
          if (!(await has('.zph-line.is-done'))) problems.push(`${what}: a finger under the word does not read it`)
          if (step.kind === 'fast' && step.word.pic && !(await has('[data-reveal="open"] .zph-pic'))) problems.push(`${what}: no picture after reading`)
          await look(`${what}-read`, GLIDE)
        }
        if (step.kind === 'make') {
          for (const { text: letter } of wordParts(step.word)) {
            const move = await page.evaluate((c) => {
              const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }
              const tile = [...document.querySelectorAll('.zph-tile-space button')].find((b) => b.textContent === c)
              return [mid(tile), mid(document.querySelector('.zph-slot:not(.is-full)'))]
            }, letter)
            await drag(page, size, ...move)
          }
          if (!(await has('.zph-cheer'))) problems.push(`${what}: dragging the letters does not build the word`)
          await look(`${what}-built`, GLIDE)
        }
        if (step.kind === 'all') {
          if (await has('.zph-all .zph-pic')) problems.push(`${what}: a picture shows before its word is tapped`)
          for (const word of lesson.words) await press(`Read ${word.text}`)
          await look(`${what}-read`)
        }
        if (step.kind === 'read') {
          if (await has('.zph-read .zph-pic')) problems.push(`${what}: the picture shows before the sentence is read`)
          await drag(page, size, ...(await lineEnds(page, '.zph-read')))
          if (!(await has('.zph-read.is-done'))) problems.push(`${what}: a finger under the words does not read them`)
          await look(`${what}-read`)
        }
        if (step.kind !== 'done') await press('Next')
      }
      const after = soundAfter(lesson.sound)
      if (after) {
        await press(lesson.family || lesson.grows ? 'Next words' : lesson.team || lesson.magic || lesson.vowels ? 'Next sound' : lesson.blend ? 'Next blend' : 'Next letter')
        if (!(await page.waitForFunction((path) => window.location.pathname === path, { timeout: 5000 }, `/zedphonics/lesson/${after}`).catch(() => null))) problems.push(`lesson-${lesson.sound}: its last button does not open ${after}`)
      }
    }
  }

  if (part === 'teacher') {
    problems.push(...await lookAtTeacher(page, size, base))
    await page.close()
    return problems
  }
  if (part !== 'screens') {
    await readLessons(lessonsFor(size).filter((_, i) => i % 2 === part))
    await page.close()
    return problems
  }

  await open('/zedphonics')
  await look('front', DOOR)
  for (const words of ['Back to admin', 'ZedExams home']) {
    if (!(await page.evaluate((want) => [...document.querySelectorAll('.zph a')].some((a) => a.textContent.trim() === want && a.getBoundingClientRect().width), words))) problems.push(`front: no way out that says "${words}"`)
  }
  if (await page.evaluate(() => document.querySelectorAll('.zph-door').length !== 5)) problems.push('front: not five doors')
  // Every door opens by a tap, onto a page that fits.
  for (const [n, id] of ['learn', 'words', 'games', 'write', 'stories'].entries()) {
    await open('/zedphonics')
    const [x, y] = await page.evaluate((i) => { const r = document.querySelectorAll('.zph-door')[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, n)
    if (size.touch) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    if (!(await page.waitForSelector(id === 'words' ? '.zph-day-cards' : `.zph-doors.is-${id} .zph-door-side`, { timeout: 5000 }).catch(() => null))) { problems.push(`front: the door "${id}" does not open`); continue }
    await look(`door-${id}`, DOOR)
  }
  await open('/zedphonics?door=write')
  for (let group = 1; group <= 4; group += 1) { if (group > 1) await press('More letters'); await look(`door-write-${group}`, DOOR) }
  await press('More letters')
  await press('Write c')
  await settle(DOOR)
  for (const p of await trace(page, size, 'c')) problems.push(`door-write-c: ${p}`)
  await look('door-write-c-traced', DOOR)
  await open('/zedphonics?door=kinds')
  await look('door-kinds', DOOR)
  const wide = await has('.zph-page.is-wide')
  if (wide === size.touch) problems.push(wide ? 'a computer\u2019s layout on a touch screen' : 'not a computer\u2019s layout on a computer')
  if (!size.touch) console.log(`[zedphonics] ${size.name}: the browser itself ${(await page.evaluate(() => window.realMouse)) ? 'sees' : 'does not see'} a mouse`)
  const turned = await page.evaluate(() => document.querySelector('.zph-window').dataset.turned === 'yes')
  if (turned !== size.up) problems.push(turned ? 'turned when it should not be' : 'not turned on an upright screen')
  // Shut stages: what a child sees, then a teacher's or an admin's switch that opens them all.
  await open('/zedphonics/birds')
  await press('Group 9, Other spellings, not open yet')
  await look('birds-shut')
  await open('/zedphonics?stage=9')
  await look('front-shut')
  await press('Open every stage')
  await settle(60)
  if (await has('.zph-shut')) problems.push('front: the switch does not open a stage')
  if (size.touch) {
    await open('/zedphonics?stage=1')
    await look('front-letter-sounds')
    for (const group of [2, 3, 4]) { await press('The next group'); await look(`front-letter-sounds-${group}`) }
  }
  for (const stage of STAGES.filter((s) => s.groups && s.n > 1)) {
    await open(`/zedphonics?stage=${stage.n}`)
    for (const n of stage.groups.keys()) {
      if (n) await press('The next group')
      await look(`front-stage-${stage.n}-${n + 1}`)
    }
  }

  // An account that has not paid: the alphabet open, a lock on the rest.
  await page.evaluate(() => localStorage.setItem('smoke-free', 'learner'))
  await open('/zedphonics')
  if (await page.evaluate(() => document.querySelectorAll('.zph-door.is-locked').length !== 4)) problems.push('free: not four locked doors')
  await look('free-front', DOOR)
  await open('/zedphonics?door=learn')
  await look('free-learn', DOOR)
  await page.evaluate(() => localStorage.removeItem('smoke-free'))

  await open('/zedphonics/alphabet')
  await look('alphabet-a')
  // Nothing to slide here: a tap on the letter is its sound, and it is done. b has one sound, so no other one comes by itself.
  await press('Next')
  if (await has('.zph-letter [data-line]')) problems.push('alphabet: there is still a line to slide')
  const card = await page.evaluate(() => { const r = document.querySelector('.zph-letter-card').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
  if (size.touch) await page.touchscreen.tap(...card)
  else await page.mouse.click(...card)
  if (!(await page.waitForSelector('.zph-letter-card.is-done', { timeout: 2000 }).catch(() => null))) problems.push('alphabet: a tap on the letter does not finish its sound')
  await look('alphabet-b-done', GLIDE)
  await press('Again')
  await page.waitForSelector('.zph-big-say.is-mouth', { timeout: 4000 }).catch(() => problems.push('alphabet: the child gets no turn'))
  await look('alphabet-b-turn')
  await press('Quiet round')
  await look('alphabet-b-quiet')
  await press('Quiet round')
  await press('All letters')
  await look('alphabet-all')
  for (const letter of ['m', 'o', 'y', 'w']) {
    await press(letter === 'm' ? 'Capital M and small m' : `${letter.toUpperCase()}${letter}`).catch(async () => {
      await page.evaluate(() => [...document.querySelectorAll('.zph-letters button')][12].click())
    })
    await look(`alphabet-${letter}`)
    await press('All letters')
  }

  for (const p of await playBirds(page, size, { open, look, press })) problems.push(p)

  for (const p of await playWords(page, size, { open, look, press, has })) problems.push(p)

  for (const p of await practiseWords(page, size, { open, look, press })) problems.push(p)

  for (const p of await readStoriesThrough(page, size, { open, look, press, has })) problems.push(p)

  // The quick check: one with every question in it, passed; then a short one that isn't.
  await open('/zedphonics/check/10')
  for (const [n, q] of questionsFor(10).entries()) {
    await page.waitForFunction((label) => document.querySelector('.zph-bars')?.getAttribute('aria-label') === label, { timeout: 5000 }, `Question ${n + 1} of ${questionsFor(10).length}`)
    await look(`check-${n + 1}`)
    await page.evaluate((i) => document.querySelectorAll('.zph-check-picks button')[i].click(), q.opts.indexOf(q.right))
  }
  await page.waitForSelector('.zph-end-card', { timeout: 5000 })
  await look('check-passed')
  if (!(await page.evaluate(() => document.querySelector('.zph-end-card').textContent.includes('You know every stage')))) problems.push('check: right answers do not pass it')
  await page.evaluate(() => localStorage.removeItem('zedexams:zedphonics:passed:smoke'))
  await open('/zedphonics/check/2')
  for (let n = 0; n < questionsFor(2).length; n += 1) await press('I don\u2019t know yet')
  await look('check-practise')
  await press('Practise letter group 1')
  await page.waitForSelector('.zph-sounds')
  await page.evaluate((all) => localStorage.setItem('zedexams:zedphonics:done:smoke', JSON.stringify(all)), LESSONS.map((l) => l.sound))
  await open('/zedphonics?door=learn')
  await look('front-check-due', DOOR)
  await page.evaluate(() => localStorage.setItem('zedexams:zedphonics:passed:smoke', '10'))

  // The front page of a child who has done it all: every letter, and words with pictures.
  await page.evaluate((all) => localStorage.setItem('zedexams:zedphonics:done:smoke', JSON.stringify(all)), [...LESSONS.map((l) => l.sound), ...lessonsFor(size).map((l) => l.sound)])
  await open('/zedphonics?door=learn')
  await look('front-later', DOOR)
  await open('/zedphonics?door=kinds')
  await look('door-kinds-known', DOOR)
  await open('/zedphonics?stage=2')
  await look('front-words-later')
  // Today's lesson is the widest of all: squ.
  const done = [...LESSONS, ...WORD_LESSONS, ...TEAM_LESSONS, ...BLEND_LESSONS].map((l) => l.sound)
  await page.evaluate((all) => localStorage.setItem('zedexams:zedphonics:done:smoke', JSON.stringify(all)), done.slice(0, done.indexOf('squ')))
  await open('/zedphonics?door=learn')
  await look('front-squ', DOOR)
  if (!(await page.evaluate(() => document.querySelector('.zph-today-sound').textContent === 'squ'))) problems.push('front: squ is not today\u2019s blend')
  await page.close()
  return problems
}

async function main() {
  if (!existsSync(ASSETS)) throw new Error('no dist/ build: run `npm run build` first')
  if (PICTURES) mkdirSync(PICTURES, { recursive: true })
  const server = await serve(await bundle())
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })
  let failed = 0
  try {
    // Every size at once, and every share of it, each in a window of its own:
    // most of the time is spent waiting for a screen to settle, not drawing it.
    const base = `http://127.0.0.1:${server.address().port}`
    const windows = SIZES.flatMap((size) => ['screens', 'teacher', 0, 1].map((part) => ({ size, part }))).filter((_, i) => i % SHARDS === SHARD - 1)
    if (!windows.length) throw new Error(`ZEDPHONICS_SHARD=${process.env.ZEDPHONICS_SHARD} has nothing to draw`)
    const seen = await Promise.all(windows.map(async ({ size, part }) => {
      const own = await browser.createBrowserContext()
      try { return { size, found: await run(size, part, own, base) } } catch (err) { return { size, found: [`${typeof part === 'number' ? 'lessons' : part} stopped: ${err.message}`] } }
    }))
    const results = SIZES.filter((size) => seen.some((w) => w.size === size))
      .map((size) => ({ size, problems: [...new Set(seen.filter((w) => w.size === size).flatMap((w) => w.found))] }))
    for (const { size, problems } of results) {
      if (problems.length) failed += 1
      console[problems.length ? 'error' : 'log'](`[zedphonics] ${size.name} ${size.width}x${size.height} ${problems.length ? `FAIL\n  - ${problems.join('\n  - ')}` : 'ok'}`)
    }
  } finally {
    await browser.close()
    server.close()
  }
  if (failed) { console.error(`[zedphonics] ${failed} of ${SIZES.length} sizes failed`); process.exitCode = 1 }
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
