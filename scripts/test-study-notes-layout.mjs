#!/usr/bin/env node
/* global console, process, document, window */
/**
 * Layout test for one subject's page under Study notes (/notes?subject=…).
 *
 * The REAL page (features/notes LearnerNotesList) under the app's REAL built
 * stylesheet, listing the Grade 7 notes the site ships with. Stand-ins: who is
 * signed in, their progress and what is saved on the device.
 *
 * At every width, in light and Night, it checks that
 *   • the page never scrolls sideways and no row's words are cut off;
 *   • every note of the term is listed once, under a topic heading wherever the
 *     subject screen's topics sit together;
 *   • a row's name, its mark and its Save button never touch, the marks stand
 *     in one column whether a note is saved or not, and Save is big enough.
 *
 * Needs a real Chromium and a `dist/` build, so it is NOT a `test:*` script.
 * CI runs it in "Build + mobile smoke". Locally:
 *     npm run build && npm run smoke:study-notes
 * Set STUDY_NOTES_PICTURES=<folder> to keep pictures of the screens.
 */
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import puppeteer from 'puppeteer'
import { hubNote } from '../src/features/notes/lib/hubNote.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const PICTURES = process.env.STUDY_NOTES_PICTURES || ''

const WIDTHS = [320, 360, 390, 412, 640, 820, 1024, 1100, 1366, 1600]
const PICTURED = { 390: 'phone', 820: 'tablet', 1366: 'computer' }
const THEMES = [{ id: 'light', body: '', html: '' }, { id: 'night', body: 'theme-midnight', html: 'night' }]
// `headings`: how many topic headings the term shows; 0 where its topics do not
// sit together, so each row says its own.
const SCREENS = [
  { id: 'science', subject: 'science', term: 1, notes: 5, headings: 3 },
  { id: 'english', subject: 'english', term: 1, notes: 8, headings: 0 },
  { id: 'maths', subject: 'mathematics', term: 1, notes: 8, headings: 2 },
  { id: 'social-studies', subject: 'social-studies', term: 1, notes: 5, headings: 1 },
  { id: 'technology', subject: 'technology', term: 2, notes: 10, headings: 2 },
]

// The list as the server keeps it: a note's facts, not its words.
const NOTES = JSON.parse(readFileSync(join(ROOT, 'src/features/notes/seed/grade7Seed.json'), 'utf8')).notes
  .map((n) => ({ ...n, id: n.seedKey, noteFormat: 'study' }))
  .map((n) => ({ n, facts: hubNote(n) }))
  .filter(({ facts }) => facts)
  .map(({ n, facts }) => ({
    id: n.id, seedKey: n.seedKey, title: n.title, subject: n.subject, noteFormat: 'study', reader: true,
    minutes: facts.minutes, reviseMinutes: facts.reviseMinutes, quizIds: facts.quizIds, pictures: facts.pictures, words: '',
  }))
const done = { status: 'completed', percent: 100 }
const part = (percent) => ({ status: 'in-progress', percent })
const PROGRESS = {
  g7sci_n_1_1: done, g7sci_n_2_1: part(13), g7sci_n_2_2: done, g7sci_n_3_1: part(33), g7sci_n_3_2: done,
  g7eng_n_1_1: done, g7eng_n_1_2: part(40), g7math_n_1_1: done, g7math_n_1_2: part(50),
}
const SAVED = ['g7sci_n_2_2', 'g7eng_n_1_1', 'g7math_n_1_3', 'g7sci_ss_1_2']

const ENTRY_POINT = `
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { LearnerNotesList } from './src/features/notes/pages/LearnerNotesList'
import { learnerPageWidth } from './src/features/learnerHome/lib/learnerPageWidth'
const wide = learnerPageWidth('/notes') === 'wide'
createRoot(document.getElementById('root')).render(
  <BrowserRouter><div className="lhx"><main className={wide ? 'lhx-page lhx-page-wide' : 'lhx-page'}>
    <Routes><Route path="/notes" element={<LearnerNotesList />} /></Routes>
  </main></div></BrowserRouter>)
`

// The front door also carries hooks that reach Firebase; these are its real
// modules that the page asks it for.
const FRONT_DOOR = `
export { default as SubjectNextUp } from './src/features/learnerHome/components/SubjectNextUp'
export { default as LearnerIcon, subjectIconName } from './src/features/learnerHome/components/LearnerIcon'
export { orderSubjectNotes, subjectIdOf, bestOpenTerm } from './src/features/learnerHome/lib/subjectProgressCore'
export { resolveActiveTerm, calendarTermInputs, subjectsTermFor } from './src/features/learnerHome/lib/learnerHomeCore'
export { subjectPictureUrl } from './src/features/learnerHome/lib/subjectPictures'
`
const STAND_INS = [
  [/contexts\/AuthContext$/, 'account', 'const me = { currentUser: { uid: "smoke" }, userProfile: { role: "learner", grade: 7 }, canAccessFullContent: true }; export const useAuth = () => me'],
  [/hooks\/useLearnerProfile$/, 'profile', 'const it = { profile: { grade: 7 } }; export const useLearnerProfile = () => it'],
  [/hooks\/useLearnerNotes$/, 'notes', 'const it = { allNotes: window.smoke.notes, loading: false, error: null, reload() {} }; export const useLearnerNotes = () => it'],
  [/hooks\/useNoteProgressMap$/, 'progress', 'const it = { progressById: window.smoke.progress }; export const useNoteProgressMap = () => it'],
  [/hooks\/useNoteQuizScores$/, 'scores', 'const it = new Map(); export const useNoteQuizScores = () => it'],
  [/hooks\/useDownloadedNotes$/, 'saved', 'const it = { downloadedIds: new Set(window.smoke.saved), refresh: async () => {} }; export const useDownloadedNotes = () => it'],
  [/lib\/saveNoteOffline$/, 'save', 'export const saveNoteOffline = async () => {}'],
  [/utils\/clientErrorReporting$/, 'errors', 'export const reportClientError = (err) => { throw err }'],
  [/utils\/runtime$/, 'runtime', 'export const isNativePlatform = () => false'],
  [/components\/SeoHelmet$/, 'head', 'export default () => null'],
  [/\/learnerHome$/, 'front-door', FRONT_DOOR],
  [/firebase\/config$/, 'firebase', 'throw new Error("the Study notes page reached Firebase: stand in for the module that did")'],
]

async function bundle() {
  const out = await esbuild.build({
    stdin: { contents: ENTRY_POINT, resolveDir: ROOT, loader: 'jsx' },
    bundle: true, write: false, outdir: '/out', format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.js': 'jsx' },
    // Pictures a stylesheet names by their address on the site.
    external: ['/zedexams-logo*', '/images*', '/assets*'],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'stand-ins',
      setup(b) {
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
  const html = (theme) => `<!doctype html><html lang="en"${theme.html ? ` data-theme="${theme.html}"` : ''}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/smoke.css"></head>
<body class="${theme.body}"><div id="root"></div>
<script>window.smoke = ${JSON.stringify({ notes: NOTES, progress: PROGRESS, saved: SAVED }).replace(/</g, '\\u003c')}</script>
<script src="/smoke.js"></script></body></html>`
  const made = { '/smoke.js': [js, 'text/javascript'], '/smoke.css': [css, 'text/css'], '/app.css': [app, 'text/css'] }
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

/** Runs in the page: what is wrong with it. */
function faults(expected) {
  const out = []
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth
  if (over > 1) out.push(`the page is ${over}px wider than the screen`)
  const rows = [...document.querySelectorAll('.lhx-note-groups .lhx-note-row')]
  if (rows.length !== expected.notes) out.push(`${rows.length} notes listed, not ${expected.notes}`)
  const headings = document.querySelectorAll('.lhx-note-groups .lhx-note-topic').length
  if (headings !== expected.headings) out.push(`${headings} topic headings, not ${expected.headings}`)
  if (!document.querySelector('.lhx-subj-next')) out.push('there is no Next up card')

  const marks = new Map() // a list's column → where its marks start
  for (const row of rows) {
    const name = row.querySelector('.lhx-topic-name')
    const words = row.querySelector('.lhx-note-row-text').getBoundingClientRect()
    const mark = row.querySelector('.lhx-topic-st').getBoundingClientRect()
    const save = row.querySelector('.lhx-note-dl, .lhx-note-offline-badge').getBoundingClientRect()
    const box = row.getBoundingClientRect()
    const who = `"${name.textContent.trim()}"`
    if (name.scrollWidth > name.clientWidth + 1) out.push(`${who} is cut off`)
    if (words.width < 100) out.push(`${who} has only ${Math.round(words.width)}px for its words`)
    if (words.right > mark.left) out.push(`${who} runs into its mark`)
    if (mark.right > save.left) out.push(`the mark of ${who} runs into Save`)
    if (save.right > box.right + 1) out.push(`Save sticks out of ${who}`)
    const button = row.querySelector('.lhx-note-dl')
    if (button && (save.width < 44 || save.height < 44)) out.push(`Save on ${who} is only ${Math.round(save.width)} by ${Math.round(save.height)}px`)
    const column = Math.round(box.left)
    if (!marks.has(column)) marks.set(column, mark.left)
    if (Math.abs(marks.get(column) - mark.left) > 1.5) out.push(`the mark of ${who} is out of line by ${Math.round(mark.left - marks.get(column))}px`)
  }
  return out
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
    for (const screen of SCREENS) {
      for (const theme of THEMES) {
        await page.goto(`${at}/notes?subject=${screen.subject}&term=${screen.term}&theme=${theme.id}`, { waitUntil: 'load' })
        await page.waitForSelector('.lhx-note-groups .lhx-note-row', { timeout: 15_000 })
        await page.evaluate(() => document.fonts.ready.then(() => true))
        for (const width of WIDTHS) {
          await page.setViewport({ width, height: 900, deviceScaleFactor: PICTURED[width] === 'phone' ? 2 : 1 })
          const found = await page.evaluate(faults, screen)
          checks += 1
          for (const fault of found) problems.push(`${screen.id}, ${theme.id}, ${width}px: ${fault}`)
          if (PICTURES && PICTURED[width]) {
            await page.screenshot({ path: join(PICTURES, `${screen.id}-${PICTURED[width]}-${theme.id}.png`), fullPage: true })
          }
        }
      }
    }
  } finally {
    await browser.close()
    server.close()
  }
  for (const problem of problems) console.error(`[study-notes] FAIL ${problem}`)
  if (problems.length) process.exitCode = 1
  else console.log(`[study-notes] ${checks} screens pass: ${SCREENS.length} subjects, ${WIDTHS.length} widths, light and Night`)
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
