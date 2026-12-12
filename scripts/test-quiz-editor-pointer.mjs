#!/usr/bin/env node
/* global console, process, document, window */
/**
 * Do the Quiz Editor's two drag surfaces work under a real pointer?
 *
 * ── Why this exists ───────────────────────────────────────────────────
 *
 * Two things an admin does with a mouse or a finger had only ever been
 * tested with synthetic events in jsdom:
 *
 *   • dragging a ring on a "tick on the paper" question (TickPagePreview,
 *     "Edit rings"), and
 *   • drawing / resizing the crop box and cutting the picture
 *     (ImageCropModal).
 *
 * jsdom has no layout (every getBoundingClientRect is zeros unless a test
 * fakes it), no pointer capture, no touch-to-pointer translation and no 2D
 * canvas — so "the ring lands where it was dropped" and "the PNG that comes
 * back is the region that was drawn" were claims, not measurements. This
 * drives a real Chromium: real mouse moves, real touches on a phone-sized
 * touch screen, and it reads the cropped PNG's pixels back.
 *
 * What it measures:
 *   rings — a mouse drag and a TOUCH drag each move the ring to the drop
 *           point (stored fraction AND where it is painted), write exactly
 *           once on release and nothing before it; arrow keys nudge; add and
 *           remove keep the options and the answer in step; outside Edit
 *           mode a tap still picks the answer.
 *           A ring reached with Tab stays on its letter — on the editor's
 *           card AND on the learner's own quiz card.
 *   crop  — the box opens centred with no recorded region and on the padded
 *           region with one; a box DRAWN over the red block and one RESIZED
 *           by a handle both come back as a PNG whose centre is red and whose
 *           reported region matches what is on screen.
 *
 * The components are the shipped ones under the app's real stylesheet
 * (Tailwind is run over src/index.css here — without it `absolute` is not a
 * rule and every ring would sit in normal flow).
 *
 * Needs a real Chromium, so — like smoke:spelling-ride — it is NOT a
 * `test:*` script. Locally:
 *     npm run smoke:quiz-editor
 * (set PUPPETEER_EXECUTABLE_PATH to reuse a system/Playwright Chromium.)
 */
import { build } from 'esbuild'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import puppeteer from 'puppeteer'
import { padAndClampBox } from '../src/utils/paperFigureAttachCore.js'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = join(ROOT, 'node_modules/.cache/quiz-editor-pointer')

const VIEWPORTS = [
  { id: 'desktop', width: 1280, height: 900, touch: false },
  { id: 'phone', width: 390, height: 844, touch: true },
]

// Mirrors scripts/quizEditorSmoke/entry.jsx.
const RED = { x: 0.5, y: 0.1, w: 0.4, h: 0.2 }
const START_ZONES = [{ x: 0.7, y: 0.4 }, { x: 0.7, y: 0.5 }, { x: 0.7, y: 0.6 }, { x: 0.7, y: 0.7 }]
// ImageCropModal's DEFAULT_CENTRED_RECT.
const CENTRED = { x: 0.15, y: 0.15, w: 0.7, h: 0.7 }

const failures = []
const notes = []
const check = (ok, message) => { if (!ok) failures.push(message) }
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance
const fmt = n => Number(n).toFixed(3)

async function buildBundle() {
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  const outfile = join(OUT, 'entry.js')
  await build({
    entryPoints: [join(__dirname, 'quizEditorSmoke/entry.jsx')],
    bundle: true, jsx: 'automatic', format: 'iife', outfile,
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  })
  const source = readFileSync(join(ROOT, 'src/index.css'), 'utf8')
  const { css } = await postcss([tailwindcss(join(ROOT, 'tailwind.config.js'))])
    .process(source, { from: join(ROOT, 'src/index.css') })
  // Without these two rules the rings and the crop box are not positioned at
  // all, and every measurement below would be of the wrong layout.
  if (!/\.absolute\s*\{/.test(css) || !/\.pointer-events-none\s*\{/.test(css)) {
    throw new Error('the app stylesheet did not build — Tailwind utilities are missing')
  }
  // The learner's card is styled by its own sheet, loaded after the app's as
  // it is in the app.
  const learnerCss = readFileSync(join(ROOT, 'src/features/papers/quiz/paperQuiz.css'), 'utf8')
  return { js: readFileSync(outfile, 'utf8'), css: `${css}\n${learnerCss}` }
}

function html({ js, css }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>quiz editor pointer</title>
<style>${css}</style><style>html,body{margin:0}</style>
</head><body><div id="root"></div><script>${js}</script></body></html>`
}

async function mount(p, kind, options) {
  await p.evaluate((k, o) => window.__mount(k, o), kind, options ?? {})
  await p.waitForFunction('window.__ready === true', { timeout: 20000 })
  // The page picture is a data URL; wait until it has a real size.
  await p.waitForFunction(() => {
    const img = document.querySelector('img')
    return img && img.complete && img.naturalWidth > 0 && img.getBoundingClientRect().height > 50
  }, { timeout: 20000 })
}

function clickButton(p, name) {
  return p.evaluate((label) => {
    const button = [...document.querySelectorAll('button')].find((b) => {
      const text = (b.getAttribute('aria-label') || b.textContent || '').trim()
      return text === label
    })
    if (!button) return false
    button.scrollIntoView({ block: 'center' })
    button.click()
    return true
  }, name)
}

/**
 * Rects of several elements, read in ONE pass.
 *
 * `scrollTo` is brought into view first and nothing scrolls afterwards — two
 * rects read either side of a scroll describe two different pages, and a
 * pointer aimed with one of them lands on the wrong ring.
 */
const boxes = (p, selectors, scrollTo) => p.evaluate((sels, first) => {
  if (first) document.querySelector(first)?.scrollIntoView({ block: 'center', inline: 'center' })
  return sels.map((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, w: r.width, h: r.height }
  })
}, selectors, scrollTo ?? null)

/** Client point for a page fraction inside `rect`. */
const at = (rect, fx, fy) => ({ x: rect.x + rect.w * fx, y: rect.y + rect.h * fy })
const centreOf = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** One drag, by mouse or by finger, pausing before release for `midway`. */
async function drag(p, touch, from, to, midway, within) {
  const { width, height } = p.viewport()
  const bounds = within ?? { x: 0, y: 0, w: width, h: height }
  for (const point of [from, to]) {
    const inside = point.x >= Math.max(0, bounds.x) && point.y >= Math.max(0, bounds.y)
      && point.x <= Math.min(width, bounds.x + bounds.w) && point.y <= Math.min(height, bounds.y + bounds.h)
    // A point that is scrolled out of view would press whatever is there
    // instead — that is the harness aiming badly, not the app misbehaving.
    if (!inside) throw new Error(`harness: a drag point (${point.x.toFixed(0)}, ${point.y.toFixed(0)}) is not on screen`)
  }
  if (touch) {
    await p.touchscreen.touchStart(from.x, from.y)
    for (let i = 1; i <= 8; i += 1) {
      await p.touchscreen.touchMove(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8)
    }
    if (midway) await midway()
    await p.touchscreen.touchEnd()
  } else {
    await p.mouse.move(from.x, from.y)
    await p.mouse.down()
    await p.mouse.move(to.x, to.y, { steps: 8 })
    if (midway) await midway()
    await p.mouse.up()
  }
  await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
}

/**
 * Reaching a ring with the KEYBOARD must not move it.
 *
 * The app's global focus rule gives every keyboard-focused button
 * `position: relative`, which out-ranks a single class such as `.absolute`.
 * A ring that loses `position: absolute` drops into the page flow: it leaves
 * its printed letter, the page grows under it, and the next tap lands on a
 * page that has just jumped back. Arrow-key nudging is done from exactly this
 * state, so it is not a corner case.
 */
async function focusKeepsRingsPut(p, label, ringSelector, frameSelector) {
  const read = () => boxes(p, [frameSelector, ...['A', 'B', 'C', 'D'].map(ringSelector)])
  // Measured against the page frame, not the screen: focusing may scroll.
  const relative = ([frame, ...rings]) => (frame && rings.every(Boolean)
    ? [{ x: 0, y: 0, w: frame.w, h: frame.h }, ...rings.map(r => ({ x: r.x - frame.x, y: r.y - frame.y, w: r.w, h: r.h }))]
    : null)
  const before = relative(await read())
  // Tab to the second ring — real key presses, so :focus-visible applies.
  let reached = false
  for (let i = 0; i < 40 && !reached; i += 1) {
    await p.keyboard.press('Tab')
    reached = await p.evaluate(sel => document.activeElement?.matches(sel) && document.activeElement.matches(':focus-visible'), ringSelector('B'))
  }
  check(reached, `${label}: Tab never reached ring B`)
  const after = relative(await read())
  check(Boolean(before && after), `${label}: the rings could not be measured`)
  const names = ['the page', 'ring A', 'ring B', 'ring C', 'ring D']
  const show = r => `${r.x.toFixed(0)},${r.y.toFixed(0)} ${r.w.toFixed(0)}×${r.h.toFixed(0)}`
  if (before && after) {
    before.forEach((was, i) => {
      const now = after[i]
      check(['x', 'y', 'w', 'h'].every(k => near(was[k], now[k], 0.5)), `${label}: focusing ring B with the keyboard moved ${names[i]} (${show(was)} → ${show(now)})`)
    })
  }
  await p.evaluate(() => document.activeElement?.blur())
}

async function learnerCase(p, vp) {
  const label = `${vp.id} · learner`
  await mount(p, 'learner')
  await p.waitForFunction(() => !document.querySelector('.pq-tick-page.is-loading'), { timeout: 10000 })
  const zone = letter => `.pq-tick-zone[aria-label="Option ${letter}"]`
  await focusKeepsRingsPut(p, label, zone, '.pq-tick-page')
  // …and Enter on the focused ring chooses it.
  await p.focus(zone('C'))
  await p.keyboard.press('Enter')
  check((await p.evaluate(() => window.__chosen)) === 2, `${label}: Enter on ring C did not choose it`)
}

const PAGE_BOX = 'section[aria-label="Tick on the paper question"] img'
const ring = letter => `button[aria-label^="Move ring ${letter}"]`
const tick = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__tick)))
const patches = p => p.evaluate(() => window.__patches)

async function ringsCase(p, vp) {
  const label = `${vp.id} · rings`
  await mount(p, 'tick')
  const PAGE_FRAME = 'section[aria-label="Tick on the paper question"] .overflow-hidden'
  await focusKeepsRingsPut(p, `${label} (picking)`, letter => `button[aria-label^="Option ${letter}"]`, PAGE_FRAME)
  check(await clickButton(p, 'Edit rings'), `${label}: no "Edit rings" button`)
  await p.waitForSelector(ring('A'), { timeout: 5000 })
  await focusKeepsRingsPut(p, `${label} (editing)`, ring, PAGE_FRAME)

  // ── Drag ring A to (25%, 30%) of the page ──────────────────────────
  // Positions are read AFTER the scroll each `box` call performs, and both
  // boxes are read back-to-back so they describe one scroll position.
  const [ringBefore, pageBefore] = await boxes(p, [ring('A'), PAGE_BOX], PAGE_BOX)
  const target = { x: 0.25, y: 0.3 }
  let duringDrag = null
  await drag(p, vp.touch, centreOf(ringBefore), at(pageBefore, target.x, target.y), async () => {
    duringDrag = await patches(p)
  })
  check(duringDrag === 0, `${label}: ${duringDrag} write(s) happened DURING the drag — it must write once, on release`)
  const afterDrag = await tick(p)
  const writes = await patches(p)
  check(writes === 1, `${label}: a drag wrote ${writes} times, expected exactly 1`)
  const moved = afterDrag.tickPage.zones[0]
  check(
    near(moved.x, target.x, 0.012) && near(moved.y, target.y, 0.012),
    `${label}: ring A was dropped at (${target.x}, ${target.y}) but stored (${fmt(moved.x)}, ${fmt(moved.y)})`,
  )
  check(
    JSON.stringify(afterDrag.tickPage.zones.slice(1)) === JSON.stringify(START_ZONES.slice(1)),
    `${label}: dragging ring A moved another ring`,
  )
  // …and it is PAINTED there, not only stored there.
  const [pageAfter, ringAfter] = await boxes(p, [PAGE_BOX, ring('A')])
  const painted = centreOf(ringAfter)
  const wanted = at(pageAfter, moved.x, moved.y)
  check(
    near(painted.x, wanted.x, 1.5) && near(painted.y, wanted.y, 1.5),
    `${label}: ring A is drawn ${fmt(painted.x - wanted.x)}px / ${fmt(painted.y - wanted.y)}px away from where it is stored`,
  )
  notes.push(`${label.padEnd(18)} drag → stored (${fmt(moved.x)}, ${fmt(moved.y)})  ring ${ringAfter.w.toFixed(0)}px  page ${pageAfter.w.toFixed(0)}×${pageAfter.h.toFixed(0)}`)

  // ── Arrow key nudges the focused ring one step ─────────────────────
  await p.focus(ring('B'))
  await p.keyboard.press('ArrowRight')
  const nudged = (await tick(p)).tickPage.zones[1]
  check(near(nudged.x, 0.705, 0.0001) && nudged.y === 0.5, `${label}: ArrowRight moved ring B to (${nudged.x}, ${nudged.y}), expected (0.705, 0.5)`)

  // ── Add, then remove the first: options and answer stay in step ────
  check(await clickButton(p, '+ Add ring'), `${label}: no "+ Add ring" button`)
  const added = await tick(p)
  check(added.tickPage.zones.length === 5 && added.options.join('') === 'ABCDE', `${label}: adding a ring gave ${added.tickPage.zones.length} rings and options ${added.options.join('')}`)
  check(added.correctAnswer === 1, `${label}: adding a ring moved the answer to ${added.correctAnswer}`)
  const answerSpot = added.tickPage.zones[added.correctAnswer]
  check(await clickButton(p, 'Remove A'), `${label}: no "Remove A" button`)
  const removed = await tick(p)
  check(removed.tickPage.zones.length === 4 && removed.options.join('') === 'ABCD', `${label}: removing a ring gave ${removed.tickPage.zones.length} rings and options ${removed.options.join('')}`)
  check(
    JSON.stringify(removed.tickPage.zones[removed.correctAnswer]) === JSON.stringify(answerSpot),
    `${label}: after removing ring A the answer no longer sits on the same printed spot`,
  )

  // ── Out of Edit mode a tap picks the answer and moves nothing ──────
  check(await clickButton(p, 'Done'), `${label}: no "Done" button`)
  const before = await patches(p)
  await p.waitForSelector('button[aria-label^="Option D"]', { timeout: 5000 })
  const [optionDBox] = await boxes(p, ['button[aria-label^="Option D"]'], 'button[aria-label^="Option D"]')
  const optionD = centreOf(optionDBox)
  if (vp.touch) await p.touchscreen.tap(optionD.x, optionD.y)
  else await p.mouse.click(optionD.x, optionD.y)
  await p.waitForFunction(() => window.__picks === 1, { timeout: 5000 }).catch(() => {})
  const picked = await tick(p)
  check(picked.correctAnswer === 3, `${label}: tapping ring D outside Edit mode left the answer at ${picked.correctAnswer}`)
  check((await patches(p)) === before, `${label}: picking an answer rewrote the rings`)
}

const CROP_IMG = '[role="dialog"] img[alt="Crop source"]'
const CROP_BOX = '[role="dialog"] .cursor-move'

/**
 * The crop box as page fractions, plus the picture's rect, at one scroll
 * position. The picture sits in its own scroller (60% of the screen high), so
 * `showY` — a page fraction — is first brought to the middle of it: a point
 * that is scrolled out of that frame is not there to be pressed.
 */
async function cropRect(p, showY) {
  if (showY != null) {
    await p.evaluate((sel, fy) => {
      const img = document.querySelector(sel)
      const frame = img.closest('.overflow-auto')
      frame.scrollIntoView({ block: 'center' })
      frame.scrollTop = Math.max(0, img.offsetHeight * fy - frame.clientHeight / 2)
    }, CROP_IMG, showY)
  }
  const [img, sel, handle, frame] = await boxes(p, [CROP_IMG, CROP_BOX, `${CROP_BOX} [data-handle="se"]`, '[role="dialog"] .overflow-auto'])
  return {
    handle,
    frame,
    img,
    rect: { x: (sel.x - img.x) / img.w, y: (sel.y - img.y) / img.h, w: sel.w / img.w, h: sel.h / img.h },
  }
}

const sameRect = (a, b, tolerance) => ['x', 'y', 'w', 'h'].every(k => near(a[k], b[k], tolerance))
const showRect = r => `(${fmt(r.x)}, ${fmt(r.y)}, ${fmt(r.w)}, ${fmt(r.h)})`
const isRed = c => c && c[0] > 200 && c[1] < 60 && c[2] < 60

async function takeCrop(p, label) {
  const onScreen = (await cropRect(p)).rect
  check(await clickButton(p, 'Crop'), `${label}: no "Crop" button`)
  await p.waitForFunction(() => window.__crop !== null, { timeout: 20000 }).catch(() => {})
  const crop = await p.evaluate(() => window.__crop)
  check(Boolean(crop), `${label}: no cropped picture came back`)
  if (!crop) return
  check(crop.type === 'image/png' && crop.size > 0, `${label}: the crop is ${crop.type}, ${crop.size} bytes`)
  check(isRed(crop.centre), `${label}: the centre of the cropped picture is rgb(${crop.centre.join(',')}) — not the red block that was selected`)
  check(sameRect(crop.rect, onScreen, 0.01), `${label}: the region reported ${showRect(crop.rect)} is not the box on screen ${showRect(onScreen)}`)
  const wanted = (crop.rect.w * 800) / (crop.rect.h * 1100)
  check(near(crop.width / crop.height, wanted, wanted * 0.03), `${label}: the picture is ${crop.width}×${crop.height}, not the shape of the box`)
  notes.push(`${label.padEnd(18)} ${showRect(crop.rect)} → ${crop.width}×${crop.height} png, centre rgb(${crop.centre.join(',')})`)
}

async function cropCase(p, vp) {
  const label = `${vp.id} · crop`

  // ── Where the box starts ───────────────────────────────────────────
  await mount(p, 'crop')
  const centred = (await cropRect(p)).rect
  check(sameRect(centred, CENTRED, 0.01), `${label}: with no recorded region the box opened at ${showRect(centred)}, expected the centred default`)

  await mount(p, 'crop', { initialBox: RED })
  const padded = padAndClampBox(RED)
  const recorded = (await cropRect(p)).rect
  check(sameRect(recorded, padded, 0.01), `${label}: with a recorded region the box opened at ${showRect(recorded)}, expected ${showRect(padded)}`)
  await takeCrop(p, `${label} recorded`)

  // ── DRAW a new box over the red block ──────────────────────────────
  // Opens on the blue block (bottom left), so the red block is empty space.
  await mount(p, 'crop', { initialBox: { x: 0.1, y: 0.6, w: 0.3, h: 0.25 } })
  let view = await cropRect(p, RED.y + RED.h / 2)
  const inset = { x: RED.x + 0.03, y: RED.y + 0.03, w: RED.w - 0.06, h: RED.h - 0.06 }
  await drag(p, vp.touch, at(view.img, inset.x, inset.y), at(view.img, inset.x + inset.w, inset.y + inset.h), null, view.frame)
  const drawn = (await cropRect(p)).rect
  check(sameRect(drawn, inset, 0.015), `${label}: a box drawn at ${showRect(inset)} landed at ${showRect(drawn)}`)
  await takeCrop(p, `${label} drawn`)

  // ── RESIZE by the bottom-right handle, from a box inside the red block ──
  await mount(p, 'crop', { initialBox: { x: 0.6, y: 0.15, w: 0.1, h: 0.05 } })
  view = await cropRect(p, RED.y + RED.h / 2)
  const handle = centreOf(view.handle)
  const corner = { x: RED.x + RED.w - 0.03, y: RED.y + RED.h - 0.03 }
  const startBox = view.rect
  await drag(p, vp.touch, handle, at(view.img, corner.x, corner.y), null, view.frame)
  const resized = (await cropRect(p)).rect
  check(
    near(resized.x, startBox.x, 0.01) && near(resized.y, startBox.y, 0.01)
      && near(resized.x + resized.w, corner.x, 0.015) && near(resized.y + resized.h, corner.y, 0.015),
    `${label}: dragging the corner handle to (${fmt(corner.x)}, ${fmt(corner.y)}) gave ${showRect(resized)} from ${showRect(startBox)}`,
  )
  await takeCrop(p, `${label} resized`)
}

const bundle = await buildBundle()
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  const page = html(bundle)
  writeFileSync(join(OUT, 'harness.html'), page)
  for (const vp of VIEWPORTS) {
    const p = await browser.newPage()
    await p.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1, hasTouch: vp.touch, isMobile: vp.touch })
    await p.setRequestInterception(true)
    p.on('request', req => (req.url().startsWith('data:') || req.url() === 'about:blank' ? req.continue() : req.abort()))
    await p.setContent(page, { waitUntil: 'load' })
    await p.waitForFunction('window.__harnessLoaded === true', { timeout: 20000 })

    await ringsCase(p, vp)
    await p.screenshot({ path: join(OUT, `rings-${vp.id}.png`) })
    await learnerCase(p, vp)
    await cropCase(p, vp)

    const errors = await p.evaluate(() => window.__errors)
    check(errors.length === 0, `${vp.id}: the page threw: ${errors.join(' | ')}`)
    await p.close()
  }
} finally {
  await browser.close()
}

console.log('quiz editor pointer')
for (const n of notes) console.log('  ' + n)
if (failures.length) {
  console.error('\n✗ ' + failures.length + ' failure(s):')
  for (const f of failures) console.error('  ✗ ' + f)
  process.exit(1)
}
console.log(`\n✓ rings and crop box follow a real mouse and a real finger at ${VIEWPORTS.length} viewports`)
console.log(`  output: ${OUT}`)
