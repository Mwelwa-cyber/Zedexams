#!/usr/bin/env node
/* global console, process, document, window, getComputedStyle, Event, MouseEvent */
/**
 * Layout test for the guided lessons (features/guidedLessons): everything a
 * child needs is on ONE screen, with nothing hiding below the edge.
 *
 * The owner, 2026-12, with a photo of a laptop: "There are some words which are
 * hiding underneath until you scroll down … if you don't know that there are
 * words here hiding, you cannot know where the answers are."
 *
 * The REAL page, player and lessons under the app's REAL built stylesheet and
 * its text sizes. Every step of every lesson, every fresh question asked at the
 * end, and the screens around them are opened, answered wrong, and answered
 * wrong again (the friends say most then). In each of those moments, at every
 * size, with the admin's preview bar and without, and with each text size:
 *   • nothing is outside the window, and neither the page nor the lesson scrolls;
 *   • no two parts touch, and no answer's words are cut off;
 *   • everything to press is 44px or more, and a picture is still big enough.
 * On a `big` screen everything is bigger too, and fills it: no half-empty tablet,
 * and no strip of another colour down its side (`side`: room the page body leaves).
 * On the smallest screens (`tight`) the middle may scroll. Then the answers must
 * still be in sight and a "More below" button must say that there is more.
 *
 * Stand-ins: who is signed in, the voices, and lessons of one step each.
 * Needs a real Chromium and a `dist/` build, so it is NOT a `test:*` script.
 * CI runs it in "Build + mobile smoke". Locally:
 *     npm run build && npm run smoke:guided-lessons
 * Set GUIDED_LESSONS_PICTURES=<folder> to keep pictures of the screens.
 */
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import postcss from 'postcss'
import puppeteer from 'puppeteer'
import textScale from './lib/textScale.mjs'
import { GUIDED_LESSONS } from '../src/features/guidedLessons/lib/catalogue.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const PICTURES = process.env.GUIDED_LESSONS_PICTURES || ''

// What the browser's own bars leave of each screen.
const SIZES = [
  { id: 'laptop', width: 1366, height: 600, bar: true, picture: true },
  { id: 'laptop', width: 1366, height: 600 },
  { id: 'laptop-low', width: 1280, height: 560, bar: true },
  { id: 'computer', width: 1920, height: 950, big: true },
  { id: 'phone-short', width: 360, height: 540, picture: true },
  { id: 'phone-short', width: 360, height: 540, bar: true, tight: true },
  { id: 'phone', width: 390, height: 700, picture: true },
  { id: 'phone', width: 390, height: 700, bar: true },
  { id: 'phone-app', width: 360, height: 740 },
  // The owner's own tablet, held upright, with a bar's room at its right side only.
  { id: 'tablet-tall', width: 1068, height: 1535, side: 16, big: true, picture: true },
  { id: 'tablet-tall', width: 1068, height: 1535, side: 16, big: true, bar: true },
  { id: 'tablet', width: 820, height: 1080, big: true, picture: true },
  { id: 'tablet', width: 820, height: 1080, bar: true },
  { id: 'tablet-sideways', width: 1180, height: 700 },
  { id: 'phone-small', width: 320, height: 470, tight: true },
  { id: 'phone-sideways', width: 740, height: 330, tight: true },
]
const TEXTS = ['', 'large', 'largest']
const CHECKS = TEXTS.flatMap((text) => SIZES.map((s) => ({ ...s, text })))
const PICTURED = [...SIZES.filter((s) => s.picture).map((s) => ({ ...s, text: '' })), { ...SIZES.find((s) => s.id === 'phone-short'), text: 'largest', picture: true }]
const nameOf = (s) => `${s.id}${s.bar ? '-admin' : ''}${s.text ? `-${s.text}` : ''}`

const ENTRY_POINT = `
import './src/shared/styles/learnerTextSize.css'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AdminPreviewBar } from './src/app/guards/AdminGradePreview'
import GuidedLessonPage from './src/features/guidedLessons/pages/GuidedLessonPage'
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <div id="bar"><AdminPreviewBar grade={7} onChange={() => {}} /></div>
    <Routes><Route path="/notes/lessons/:lessonId" element={<GuidedLessonPage />} /></Routes>
  </BrowserRouter>)
`
// "verbs~3" is the fourth step of the verbs lesson alone; "verbs~3~again" its fresh question.
const CATALOGUE = `
export * from './src/features/guidedLessons/lib/catalogue'
import { lessonById as real } from './src/features/guidedLessons/lib/catalogue'
export const lessonById = (id) => {
  const [name, n, again] = id.split('~')
  const lesson = real(name)
  if (n === undefined) return lesson
  return { ...lesson, id, load: () => lesson.load().then(([content, voices]) => {
    const step = content.default[n]
    window.smokeStep = again ? step.again : step
    return [{ default: [window.smokeStep] }, voices]
  }) }
}
`
const STAND_INS = [
  [/contexts\/AuthContext$/, 'account', 'const me = { currentUser: { uid: "smoke" }, canAccessFullContent: true }; export const useAuth = () => me'],
  [/services\/entitlements$/, 'entitlements', 'export const useActivity = () => {}'],
  [/\/studyTimetable$/, 'timetable', 'export const setOnceReminder = () => true'],
  [/utils\/clientErrorReporting$/, 'errors', 'export const reportClientError = (err) => { throw err }'],
  [/components\/SeoHelmet$/, 'head', 'export default () => null'],
  [/services\/friendVoices$/, 'voices', 'export const forgetVoices = () => {}; export const createVoices = () => ({ bring() {}, ready: () => Promise.resolve(), find: () => null, destroy() {} })'],
  [/lib\/catalogue$|^\.\/catalogue\.js$/, 'catalogue', CATALOGUE],
  [/firebase\/config$/, 'firebase', 'throw new Error("the lesson reached Firebase: stand in for the module that did")'],
]

async function bundle() {
  const out = await esbuild.build({
    stdin: { contents: ENTRY_POINT, resolveDir: ROOT, loader: 'jsx' },
    bundle: true, write: false, outdir: '/out', format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.js': 'jsx' },
    external: ['/zedexams-logo*', '/images*', '/assets*'],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'stand-ins',
      setup(b) {
        // The build's own step that lets the words grow (Settings > Text size).
        b.onLoad({ filter: /\.css$/ }, async ({ path }) => ({ loader: 'css', contents: (await postcss([textScale()]).process(readFileSync(path, 'utf8'), { from: path })).css }))
        b.onResolve({ filter: /Drawings\.json\?url$/ }, ({ path }) => ({ path: path.match(/(\w+)Drawings/)[1], namespace: 'address' }))
        b.onLoad({ filter: /./, namespace: 'address' }, ({ path }) => ({ contents: `export default "/${path}Drawings.json"` }))
        for (const [filter, path] of STAND_INS) b.onResolve({ filter }, ({ namespace }) => (namespace === 'stand-in' ? undefined : { path, namespace: 'stand-in' }))
        b.onLoad({ filter: /./, namespace: 'stand-in' }, ({ path }) => ({ contents: STAND_INS.find((s) => s[1] === path)[2], resolveDir: ROOT, loader: 'jsx' }))
      },
    }],
  })
  const of = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text
  return { js: of('.js'), css: of('.css') }
}

const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' }

function serve({ js, css }) {
  const app = readdirSync(join(DIST, 'assets')).filter((f) => /^index-.*\.css$/.test(f)).map((f) => readFileSync(join(DIST, 'assets', f), 'utf8')).join('\n')
  // The room a camera or a bar takes at one side, which a frame cannot be given.
  const sided = (text) => text.replace(/env\(safe-area-inset-right[^)]*\)/g, 'var(--smoke-side, 0px)')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/smoke.css"><style>.no-bar #bar { display: none }</style></head>
<body class="theme-oatmeal"><div id="root"></div>
<script>localStorage.setItem('zedexams_sfx_muted', '1')</script><script src="/smoke.js"></script></body></html>`
  const made = { '/smoke.js': [js, 'text/javascript'], '/smoke.css': [sided(css), 'text/css'], '/app.css': [sided(app), 'text/css'], '/sizes': ['<!doctype html><body style="margin:0"><iframe id="screen" style="border:0;display:block"></iframe>', 'text/html'] }
  for (const who of ['blop', 'zing']) made[`/${who}Drawings.json`] = [readFileSync(join(ROOT, `src/shared/characters/${who}/${who}Drawings.json`), 'utf8'), 'application/json']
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
    res.end(html)
  })
  return new Promise((ready) => { server.listen(0, '127.0.0.1', () => ready(server)) })
}

/* ── In the page ─────────────────────────────────────────────────── */

/** Does one thing in the lesson: starts it, goes on, or answers wrong. */
async function act(what) {
  const $ = (s) => document.querySelector(`.gl ${s}`)
  const all = (s) => [...document.querySelectorAll(`.gl ${s}`)]
  const press = (el) => { if (!el) throw new Error(`nothing to press for "${what}"`); el.dispatchEvent(new MouseEvent('click', { bubbles: true })) }
  const on = () => press($('.gl-next'))
  const step = window.smokeStep
  if (what === 'go on') on()
  else if (what.startsWith('press ')) press($(what.slice(6)))
  else if (what === 'last') press($('.gl-verbs button:not(.is-seen)'))
  else if (what === 'choose') {
    const long = step.options.map((o, i) => [o.reply.length, i]).sort((a, b) => b[0] - a[0])[0][1]
    press(all('.gl-choice')[long])
  } else if (what === 'wrong') {
    const wrongOne = (s, right) => all(s).find((b) => !b.disabled && !right(b))
    if (['pick', 'part', 'gap'].includes(step.kind)) press(wrongOne('.gl-choice', (b) => step.options[b.dataset.i].right))
    else if (step.kind === 'word') press(wrongOne('.is-taps button', (b) => Number(b.dataset.i) === step.right))
    else if (step.kind === 'touch') press(wrongOne('.gl-hit', (b) => b.dataset.part === step.right))
    else if (step.kind === 'all') {
      const need = step.options.filter((o) => o.right).length
      const free = () => all('.gl-tile').filter((b) => !b.disabled && b.getAttribute('aria-pressed') !== 'true')
      const picked = all('.gl-tile[aria-pressed=true]')
      if (picked.length === need) press(picked[0])
      else if (picked.length) press(picked[0])
      while (all('.gl-tile[aria-pressed=true]').length < need) press(free().find((b) => !step.options[b.dataset.i].right) ?? free()[0])
      on()
    } else if (step.kind === 'order') {
      while (all('.is-bank .gl-tile:not(:disabled)').length) press(all('.is-bank .gl-tile:not(:disabled)').pop())
      on()
    } else if (step.kind === 'steps') {
      while (all('.gl-step:not(.is-put)').length) press(all('.gl-step:not(.is-put)').pop())
      on()
    } else if (step.kind === 'label') {
      const names = () => all('.is-names .gl-tile:not(:disabled)')
      const empty = () => all('.gl-box:not(.is-full)')
      while (names().length) { press(names()[0]); press(empty().pop()) }
      on()
    } else throw new Error(`no wrong answer for "${step.kind}"`)
  }
  // Held where it is while it is measured.
  await new Promise((r) => { setTimeout(r, 40) })
  const hold = $('.gl-flow:not([hidden]) .gl-hold')
  if (hold && !hold.classList.contains('is-paused')) press(hold)
}

/** What is wrong with this moment, at each of these sizes. */
async function measure(sizes) {
  const found = []
  const smallest = {}
  const near = 1.5
  const app = document.querySelector('.gl')
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  for (const size of sizes) {
    const name = `${size.id}${size.bar ? ', admin bar' : ''}${size.text ? `, ${size.text} words` : ''}`
    const say = (fault) => found.push([name, fault])
    if (size.text) document.documentElement.dataset.learnerText = size.text
    else delete document.documentElement.dataset.learnerText
    document.documentElement.classList.toggle('no-bar', !size.bar)
    document.documentElement.style.setProperty('--smoke-side', `${size.side ?? 0}px`)
    if (window.frameElement) {
      Object.assign(window.frameElement.style, { width: `${size.width}px`, height: `${size.height}px` })
      void window.frameElement.offsetHeight
      for (let i = 0; i < 20 && (window.innerWidth !== size.width || window.innerHeight !== size.height); i += 1) await new Promise((r) => { setTimeout(r, 10) })
    }
    window.dispatchEvent(new Event('resize'))
    // The smallest each picture gets, at each size.
    const note = (kind, { width, height }) => {
      const at = smallest[name] ??= {}
      if (!at[kind] || at[kind][1] > height) at[kind] = [Math.round(width), Math.round(height), app.dataset.grow === undefined ? app.dataset.fit.slice(-1) || '0' : `x${app.style.getPropertyValue('--g').slice(0, 4)}`]
    }
    const W = window.innerWidth
    const H = window.innerHeight
    if (W !== size.width || H !== size.height) { say(`the window is ${W} by ${H}`); continue }

    const page = document.scrollingElement
    if (page.scrollHeight > H + 1) say(`the page scrolls: ${page.scrollHeight - H}px are hidden`)
    if (page.scrollWidth > W + 1) say(`the page is ${page.scrollWidth - W}px too wide`)
    const ground = app.parentElement.getBoundingClientRect()
    if (ground.right < W - near || ground.left > near) say(`a strip of ${Math.round(Math.max(W - ground.right, ground.left))}px beside the lesson has another colour`)
    if (size.big) {
      const lowest = Math.max(...[...app.querySelectorAll('.gl-foot, main > *')].filter(shown).map((el) => el.getBoundingClientRect().bottom))
      // Without a row of buttons at the foot, the space is shared above and below.
      if (lowest < H * (app.querySelector('.gl-foot') ? 0.88 : 0.8)) say(`the lowest ${Math.round((1 - lowest / H) * 100)}% of the screen is empty`)
      const wide = app.getBoundingClientRect().width / W
      if (wide < (W > H ? 0.33 : 0.8)) say(`only ${Math.round(wide * 100)}% of the width is used`)
      if (app.dataset.grow === undefined) say('nothing is bigger here')
    }
    const main = app.querySelector('main')
    const long = main.scrollHeight - main.clientHeight > 1
    const more = app.querySelector('.gl-more')
    if (long && !size.tight) say(`${main.scrollHeight - main.clientHeight}px of the lesson are hidden`)
    if (long && main.scrollHeight - main.clientHeight > 12 && !(more && shown(more.firstChild))) say('more is hidden, and nothing says so')
    if (!long && more && !more.hidden) say('"More below" with nothing below')

    const what = (el) => (el.className?.baseVal ?? el.className ?? '') || el.tagName
    // Answers and the friend are in sight, even where the middle scrolls under a picture.
    const picture = app.querySelector('.gl-cam, .gl-whole, .gl-labels')
    const pinned = picture ? '.gl-choices, .is-names' : 'x-none'
    const seen = [...app.querySelectorAll(long ? `.gl-bar, .gl-guide, .gl-foot button, ${pinned}` : '.gl-bar, .gl-friend, .gl-bubble, .gl-pal, main > *, main button, .gl-foot, .gl-foot button, .gl-left')].filter(shown)
    for (const el of seen) {
      const r = el.getBoundingClientRect()
      if (r.top < -near || r.left < -near || r.bottom > H + near || r.right > W + near) say(`${what(el)} is outside the window (${Math.round(r.top)} to ${Math.round(r.bottom)} of ${H})`)
    }
    if (!long) {
      const blocks = [...app.querySelectorAll('.gl-bar, .gl-guide > *, main > :not(.gl-guide), .gl-foot > :not([hidden])')].filter(shown)
      for (let a = 0; a < blocks.length; a += 1) {
        for (let b = a + 1; b < blocks.length; b += 1) {
          const [p, q] = [blocks[a].getBoundingClientRect(), blocks[b].getBoundingClientRect()]
          if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > near && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > near && !blocks[a].contains(blocks[b])) say(`${what(blocks[a])} lies over ${what(blocks[b])}`)
        }
      }
    }
    for (const b of [...app.querySelectorAll('button')].filter(shown)) {
      const r = b.getBoundingClientRect()
      const words = b.textContent.trim() || b.getAttribute('aria-label')
      if (r.height < 43.5) say(`"${words}" is only ${Math.round(r.height)}px tall`)
      // The tallest letters of a font reach a little out of a close line, and are not cut.
      const reach = parseFloat(getComputedStyle(b).fontSize) * 0.2
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + reach) if (!b.querySelector('.gl-i')) say(`"${words}" is cut off (${b.scrollWidth} by ${b.scrollHeight} in ${b.clientWidth} by ${b.clientHeight})`)
    }
    if (picture) {
      const p = picture.getBoundingClientRect()
      const kind = picture.className
      note(kind, p)
      const enough = { 'gl-cam': 150, 'gl-whole': 230, 'gl-labels': 175 }[kind]
      if (!size.tight && p.height < enough) say(`the picture is only ${Math.round(p.height)}px tall`)
      const inside = [...picture.querySelectorAll('.gl-spot, .gl-tag, .gl-box')].filter(shown)
      for (const el of inside) {
        const r = el.getBoundingClientRect()
        const by = Math.max(p.left - r.left, p.top - r.top, r.right - p.right, r.bottom - p.bottom)
        if (by > near) say(`${what(el)} "${el.textContent}" sticks out of the picture by ${Math.round(by)}px`)
      }
      const boxes = inside.filter((el) => el.matches('.gl-box')).map((el) => el.getBoundingClientRect())
      boxes.forEach((p1, i) => boxes.slice(i + 1).forEach((q) => { if (Math.min(p1.right, q.right) > Math.max(p1.left, q.left) + near && Math.min(p1.bottom, q.bottom) > Math.max(p1.top, q.top) + near) say('two boxes touch') }))
    }
    const stage = app.querySelector('.is-stage .gl-friend')
    if (stage) {
      const box = stage.getBoundingClientRect()
      const tall = Math.round(box.height)
      note('stage', box)
      if (!size.tight && tall < 110) say(`Puff’s stage is only ${tall}px tall`)
    }
  }
  return { found, smallest }
}

/* ── The walk ────────────────────────────────────────────────────── */

const MOMENTS = { tell: [], guess: ['choose'], act: ['last', 'last', 'last', 'last', 'last'], show: ['go on'], tour: ['go on', 'go on'] }

async function plan() {
  const list = []
  for (const lesson of GUIDED_LESSONS) {
    const steps = (await lesson.load())[0].default
    steps.forEach((step, i) => {
      list.push({ id: `${lesson.id}~${i}`, kind: step.kind, moments: MOMENTS[step.kind] ?? ['wrong', 'wrong'] })
      if (step.again) list.push({ id: `${lesson.id}~${i}~again`, kind: step.again.kind, moments: ['wrong', 'wrong'] })
    })
    // The screens around the steps: every friend's hello, the stages, the way out, and the end.
    list.push({ id: lesson.id, kind: 'around', around: true, moments: ['press .gl-start', 'go on', 'go on', 'go on'] })
    const last = steps.findIndex((s) => s.kind === 'touch' || s.kind === 'pick')
    list.push({ id: `${lesson.id}~${last}`, kind: 'end', moments: ['press .gl-out', 'press .gl-stay', 'wrong', 'wrong', 'go on', 'press .gl-later', 'go on', 'press .gl-bye', 'press .gl-remind'] })
  }
  return list
}

async function main() {
  if (PICTURES) mkdirSync(PICTURES, { recursive: true })
  const server = await serve(await bundle())
  const at = `http://127.0.0.1:${server.address().port}`
  const browser = await puppeteer.launch({
    headless: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined, args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })
  const problems = new Map()
  const smallest = {}
  let checks = 0

  const newPage = async () => {
    // Each its own visitor: a lesson's place and the friends' hello are kept on the device.
    const page = await (await browser.createBrowserContext()).newPage()
    page.on('pageerror', (err) => problems.set(`the page broke: ${err.message}`, ['']))
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
    return page
  }
  /** Opens one step (or the first screen of all) and calls `each` at every moment of it. */
  const walk = async (where, stop, each) => {
    await where.evaluate((key, met) => { if (met) localStorage.setItem(key, '1'); else localStorage.removeItem(key) }, 'zedexams:guided-lessons:met:smoke', !stop.around)
    await where.goto(`${at}/notes/lessons/${stop.id}`, { waitUntil: 'load' })
    await where.waitForSelector('.gl .gl-start', { timeout: 15_000 })
    await where.evaluate(() => document.fonts.ready.then(() => true))
    if (!stop.around) await where.evaluate(act, 'press .gl-start')
    await each('start')
    for (const [i, what] of stop.moments.entries()) {
      await where.evaluate(act, what)
      await each(`${i + 1} ${what.replace('press .gl-', '')}`)
    }
  }

  try {
    const stops = await plan()
    const measured = async (part) => {
      const page = await newPage()
      await page.setViewport({ width: 1920, height: 1100 })
      await page.goto(`${at}/sizes`)
      const frame = await (await page.$('#screen')).contentFrame()
      await frame.goto(`${at}/notes/lessons/verbs`, { waitUntil: 'load' })
      for (const stop of part) {
        await walk(frame, stop, async (moment) => {
          const result = await frame.evaluate(measure, CHECKS)
          checks += CHECKS.length
          for (const [size, fault] of result.found) {
            const key = `${stop.id} (${stop.kind}), ${moment}: ${fault}`
            problems.set(key, [...(problems.get(key) ?? []), size])
          }
          for (const [size, kinds] of Object.entries(result.smallest)) {
            const at = smallest[size] ??= {}
            for (const [kind, box] of Object.entries(kinds)) if (!at[kind] || at[kind][1] > box[1]) at[kind] = box
          }
        })
      }
    }
    await Promise.all([0, 1, 2].map((n) => measured(stops.filter((_, i) => i % 3 === n))))

    if (PICTURES) {
      await Promise.all(PICTURED.map(async (size) => {
        const page = await newPage()
        await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1 })
        await page.goto(`${at}/notes/lessons/verbs`, { waitUntil: 'load' })
        for (const stop of stops) {
          await walk(page, stop, async (moment) => {
            await page.evaluate(measure, [size])
            await page.screenshot({ path: join(PICTURES, `${nameOf(size)}_${stop.id.replace(/~/g, '-')}_${stop.kind}_${moment.replace(/ /g, '-')}.png`) })
          })
        }
      }))
    }
  } finally {
    await browser.close()
    server.close()
  }
  for (const [problem, sizes] of problems) console.error(`[guided-lessons] FAIL ${problem}  [${sizes.join(' | ')}]`)
  for (const [size, kinds] of Object.entries(smallest)) console.log(`[guided-lessons] smallest pictures, ${size}: ${Object.entries(kinds).map(([k, [w, h, n]]) => `${k} ${w} by ${h} (size ${n})`).join(', ')}`)
  if (problems.size) process.exitCode = 1
  else console.log(`[guided-lessons] ${checks} screens pass: every step of ${GUIDED_LESSONS.length} lessons at ${SIZES.length} sizes and ${TEXTS.length} text sizes`)
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
