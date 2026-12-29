#!/usr/bin/env node
/* global console, process, document, getComputedStyle */
/**
 * Layout test for the "Shall I remind you?" sheet (learnerHome AskAlertsSheet):
 * the REAL sheet, words, Blop and stylesheets, on phones and tablets, in light
 * and Night, on a device that keeps 48px at its bottom for its own buttons. It
 * checks that
 *   • nothing is cut off, and both answers are in sight without scrolling;
 *   • Blop and its greeting stand on the card, inside the screen, apart from
 *     each other, also while it waves;
 *   • a sheet at the bottom edge clears the device's buttons, and one in the
 *     middle has no gap where those buttons are not;
 *   • on a very short screen Blop makes way for the words.
 *
 * Needs a real Chromium, so it is NOT a `test:*` script. CI runs it in
 * "Build + mobile smoke". Locally: npm run smoke:reminder-sheet
 * Set REMINDER_SHEET_PICTURES=<folder> to keep pictures.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'
import puppeteer from 'puppeteer'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PICTURES = process.env.REMINDER_SHEET_PICTURES || ''
const DEVICE_BUTTONS = 48
const WAVING_MS = 1700
const DONE_MS = 60_000

const SCREENS = [
  { id: 'phone-320', width: 320, height: 640 },
  { id: 'phone-short', width: 360, height: 640, picture: true },
  { id: 'phone', width: 360, height: 780 },
  { id: 'phone-390', width: 390, height: 844, picture: true },
  { id: 'phone-430', width: 430, height: 932 },
  { id: 'small-tablet', width: 600, height: 960 },
  { id: 'tablet-768', width: 768, height: 1024 },
  { id: 'tablet', width: 1058, height: 1616, picture: true },
  { id: 'tablet-sideways', width: 1280, height: 752, picture: true },
  { id: 'tablet-7-sideways', width: 1024, height: 600, picture: true },
  { id: 'open-fold-sideways', width: 841, height: 673 },
  { id: 'phone-sideways', width: 800, height: 360, noBlop: true },
]

const ENTRY = `
import { createRoot } from 'react-dom/client'
import BottomSheet from './src/shared/components/BottomSheet'
import AskAlertsQuestion, { BLOP_SAYS_HELLO } from './src/features/learnerHome/components/AskAlertsQuestion'
import { alertLines } from './src/features/learnerHome/lib/askAlertsCore'
const noop = () => {}
const lines = alertLines({ grade: 7 })
createRoot(document.getElementById('root')).render(
  <BottomSheet look="learner" open onClose={noop} title="Shall I remind you?" topper={BLOP_SAYS_HELLO}>
    <AskAlertsQuestion lines={lines} onTurnOn={noop} onNotNow={noop} />
  </BottomSheet>)
`

async function bundle() {
  const { outputFiles } = await esbuild.build({
    stdin: { contents: ENTRY, resolveDir: ROOT, loader: 'jsx' },
    outfile: 'sheet.js',
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    loader: { '.js': 'jsx' },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    logLevel: 'error',
  })
  const text = (end) => outputFiles.find((f) => f.path.endsWith(end)).text
  return { js: text('.js'), css: text('.css') }
}

function styles(bundled) {
  const folder = join(ROOT, 'src/shared/styles')
  const read = (name) => readFileSync(join(folder, name), 'utf8')
  // Lexend inlined: a page given as text has no folder to load it from.
  const fonts = read('fonts.css').replace(/url\('([^')]+\.woff2)'\)/g, (_, file) =>
    `url(data:font/woff2;base64,${readFileSync(join(folder, file)).toString('base64')})`)
  return [fonts, read('learnerThemes.css'), read('learnerTheme.css'), bundled].join('\n')
    .replaceAll('env(safe-area-inset-bottom, 0px)', `${DEVICE_BUTTONS}px`)
}

/** Runs in the page: every movement held at one moment, counted from the start. */
function holdAt(ms) {
  for (const a of document.getAnimations()) {
    a.pause()
    a.currentTime = Math.min(ms, a.effect.getComputedTiming().endTime)
  }
}

/** Runs in the page. */
function measure() {
  const box = (el) => {
    if (!el || getComputedStyle(el).display === 'none') return null
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect()
    return width || height ? { left, right, top, bottom, width, height } : null
  }
  const one = (sel) => box(document.querySelector(sel))
  const body = document.querySelector('.lhx-popup-body')
  const painted = [...document.querySelectorAll('.blop-peek-feelers circle, .blop-peek-hand ellipse')].map(box).filter(Boolean)
  return {
    screen: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    scrolls: body.scrollHeight - body.clientHeight,
    panel: one('.lhx-popup'),
    title: one('.lhx-popup-title'),
    hello: one('.zs-ask-hello'),
    blop: painted.length ? {
      left: Math.min(...painted.map((b) => b.left)), right: Math.max(...painted.map((b) => b.right)),
      top: Math.min(...painted.map((b) => b.top)), bottom: Math.max(...painted.map((b) => b.bottom)),
    } : null,
    cards: [...document.querySelectorAll('.zs-ask-card')].map((el) => ({ ...box(el), spills: el.scrollWidth - el.clientWidth })),
    buttons: [...document.querySelectorAll('button')].map((el) => ({ name: el.getAttribute('aria-label') || el.textContent, ...box(el) })),
  }
}

function check(m, screen) {
  const problems = []
  const say = (bad, words) => { if (bad) problems.push(words) }
  say(m.sideways > 1, `the page scrolls sideways by ${m.sideways}px`)
  say(m.buttons.length !== 3 || m.cards.length !== 3, `${m.buttons.length} buttons and ${m.cards.length} cards, expected 3 and 3`)
  for (const b of m.buttons) {
    say(Math.min(b.width, b.height) < 43.5, `"${b.name}" is ${Math.round(b.width)} by ${Math.round(b.height)}px to tap`)
    if (!screen.noBlop) say(b.top < m.panel.top || b.bottom > m.panel.bottom || b.bottom > m.screen.height, `"${b.name}" is out of sight`)
  }
  for (const c of m.cards) say(c.spills > 0 || c.left < m.panel.left || c.right > m.panel.right, 'a reminder is cut off')
  if (screen.noBlop) {
    say(m.blop || m.hello, 'Blop takes room on a very short screen')
    return problems
  }
  say(m.scrolls > 1, `the words scroll by ${m.scrolls}px`)
  if (!m.blop || !m.hello) return [...problems, 'Blop or its greeting is missing']
  say(m.blop.top < 0 || m.blop.left < 0 || m.hello.top < 0 || m.hello.right > m.screen.width, 'Blop or its greeting is cut off by the screen')
  say(m.blop.right > m.hello.left, `Blop's hand meets the greeting by ${Math.round(m.blop.right - m.hello.left)}px`)
  say(m.blop.bottom <= m.panel.top || m.blop.bottom > m.title.top + 12, 'Blop does not lean on the edge of the card')
  const under = m.panel.bottom - Math.max(...m.buttons.map((b) => b.bottom))
  if (m.panel.bottom >= m.screen.height - 1) say(under < DEVICE_BUTTONS, `only ${Math.round(under)}px over the device's own buttons`)
  else say(under > 24, `a gap of ${Math.round(under)}px under the buttons`)
  return problems
}

async function main() {
  const { js, css } = await bundle()
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#e6eaf0}body.theme-midnight{background:#1c1c1e}${styles(css)}</style></head><body><div id="root"></div></body></html>`
  if (PICTURES) mkdirSync(PICTURES, { recursive: true })
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })
  let failed = 0
  try {
    for (const night of [false, true]) {
      for (const screen of SCREENS) {
        const page = await browser.newPage()
        await page.setViewport({ width: screen.width, height: screen.height, deviceScaleFactor: screen.width < 700 ? 2 : 1 })
        await page.setContent(html, { waitUntil: 'load' })
        if (night) await page.evaluate(() => document.body.classList.add('theme-midnight'))
        await page.addScriptTag({ content: js })
        await page.waitForSelector('.zs-ask-card')
        await page.evaluate(() => document.fonts.ready.then(() => true))
        const name = `${screen.id}-${night ? 'night' : 'light'}`
        const problems = []
        let rest = ''
        for (const [moment, ms] of [['waving', WAVING_MS], ['resting', DONE_MS]]) {
          await page.evaluate(holdAt, ms)
          const m = await page.evaluate(measure)
          problems.push(...check(m, screen).map((p) => `${moment}: ${p}`))
          rest = `card ${Math.round(m.panel.width)} by ${Math.round(m.panel.height)}, ${Math.round(m.panel.top)} from the top${m.blop ? `, Blop ${Math.round(m.blop.top)}` : ''}`
          if (PICTURES && screen.picture) await page.screenshot({ path: join(PICTURES, `${name}-${moment}.png`) })
        }
        if (PICTURES && screen.id === 'phone-390' && !night) {
          for (const ms of [250, 450, 620, 800, 1250, 1500, 1900, 2100, 2600, 2940]) {
            await page.evaluate(holdAt, ms)
            await page.screenshot({ path: join(PICTURES, `move-${String(ms).padStart(4, '0')}.png`), clip: { x: 0, y: 100, width: 390, height: 260 } })
          }
        }
        await page.close()
        if (problems.length) {
          failed += 1
          console.error(`[reminder-sheet] ${name} FAIL\n  - ${problems.join('\n  - ')}`)
        } else console.log(`[reminder-sheet] ${name} ok · ${rest}`)
      }
    }
  } finally {
    await browser.close()
  }
  if (failed) process.exitCode = 1
  console.log(`[reminder-sheet] ${SCREENS.length * 2 - failed} of ${SCREENS.length * 2} screens pass`)
}

main().catch((err) => { console.error(err); process.exitCode = 1 })
