#!/usr/bin/env node
/* global console, process, document, window */
/**
 * Layout regression test for the Z-Study Home (learner /dashboard, 2026-12).
 *
 * It replaced test-learner-explore-row.mjs when Explore left Home: Papers,
 * Notes and Games are the learner navigation's tabs, and the Z-Study mockup
 * gives Home no Explore row.
 *
 * The rules it guards, at every width from 320 to 1440:
 *
 *   • the page never scrolls sideways;
 *   • the four Study tools are ONE row of equal tiles on a phone or tablet,
 *     and a 2 × 2 grid in their own card on a computer (≥ 1100px);
 *   • on a computer, Today's plan and the Study tools sit side by side;
 *   • on a phone or tablet, "See all" stays on the plan's heading line, with
 *     how far along on one line of its own under it;
 *   • on a phone (< 640px), My subjects is a row to swipe — wider than the
 *     screen inside its own box — and from 640px it is a grid that fits;
 *   • Blop, the friend beside the greeting, stays inside the greeting card and
 *     off the greeting's words and the three numbers.
 *
 * Why a fixture and not the real route: /dashboard is behind ProtectedRoute +
 * LearnerOnlyRoute, and there is no unguarded learner twin of it. So the
 * fixture is deliberately NOT a copy of the thing under test where it counts:
 *
 *   • the stylesheets are the REAL src/shared/styles/learnerTheme.css and
 *     src/features/learnerHome/zStudyHome.css, linked from disk — the layout
 *     lives entirely in CSS, so the rules asserted are the shipped ones;
 *   • the tool labels are PARSED out of ZStudySections.jsx, so adding a fifth
 *     tool or renaming one is measured rather than missed. A parse failure is
 *     a hard error;
 *   • the DOM mirrors the real nesting (.lhx > .lhx-page.lhx-page-wide >
 *     .zs-home > …), because the page column's width and padding are what
 *     decide how much room each block gets.
 *
 * Needs a real Chromium, so — like test-mobile-smoke.mjs — it is NOT a
 * `test:*` script. It runs in the "Build + mobile smoke" CI job. Locally:
 *     npm run smoke:zstudy-home
 * (set PUPPETEER_EXECUTABLE_PATH to reuse a system/Playwright Chromium.)
 */
import puppeteer from 'puppeteer'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
// Lexend itself, so every width is measured in the font a learner gets.
const FONTS_CSS = join(ROOT, 'src/shared/styles/fonts.css')
const THEME_CSS = join(ROOT, 'src/shared/styles/learnerTheme.css')
const HOME_CSS = join(ROOT, 'src/features/learnerHome/zStudyHome.css')
const INDEX_CSS = join(ROOT, 'src/index.css')
const SECTIONS_PATH = join(ROOT, 'src/features/learnerHome/sections/ZStudySections.jsx')
const FIXTURE_PATH = join(ROOT, 'node_modules/.cache/zstudy-home-fixture.html')

const VIEWPORTS = [320, 360, 375, 390, 412, 640, 768, 834, 1024, 1100, 1280, 1440]
const COMPUTER = 1100
const PHONE_MAX = 639
const MAX_OVERFLOW_PX = 4
const MAX_WIDTH_SPREAD_PX = 1.5

/** The Study tools' labels, read from the component source. */
export function parseTools(src) {
  const block = src.match(/const TOOLS = \[([\s\S]*?)\n\]/)
  if (!block) throw new Error('could not find TOOLS in ZStudySections.jsx')
  const labels = [...block[1].matchAll(/label:\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
  if (labels.length === 0) throw new Error('TOOLS parsed to zero tools')
  return labels
}

/** Blop's own rules. index.css as a whole needs Tailwind, so only these are taken. */
export function friendCss(src) {
  const rules = src.match(/\.blop-friend[^{}]*\{[^}]*\}/g)
  if (!rules) throw new Error('could not find .blop-friend in index.css')
  return rules.join('\n')
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const SUBJECTS = ['Mathematics', 'English', 'Integrated Science', 'Social Studies', 'Technology Studies', 'Expressive Arts', 'Home Economics']

function buildFixture(tools, friend) {
  const toolButtons = tools.map((label) => `
          <button type="button" class="zs-tool lhx-press"><img alt="" width="44" height="44"><span class="zs-tool-label">${esc(label)}</span></button>`).join('')
  const planRows = ['Read a note', 'Take a quiz', 'Past papers'].map((t, i) => `
          <li class="zs-plan-row${i === 0 ? ' is-next' : ''}"><span class="zs-plan-mark"><span class="zs-plan-ring"></span></span>
            <span class="zs-plan-text"><span class="zs-plan-title">${t}</span><span class="zs-plan-detail">Any topic you are learning · 20&nbsp;min</span></span>
            <span class="zs-plan-why">No marks yet. Let’s get your first!</span>
            <button type="button" class="lhx-btn lhx-btn-sm ${i === 0 ? 'lhx-btn-primary' : 'lhx-btn-second'} zs-plan-start">Start</button></li>`).join('')
  const subjects = SUBJECTS.map((name) => `
          <div role="listitem" class="zs-subject-item"><button type="button" class="lhx-subject-row zs-subject lhx-press">
            <span class="lhx-subject-icon zs-subject-pic"></span>
            <span class="lhx-subject-main zs-subject-main"><span class="lhx-subject-name zs-subject-name">${esc(name)}</span>
            <span class="lhx-subject-meta zs-subject-meta">Term 1 · 4 of 8 topics done</span></span></button></div>`).join('')
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${new URL(`file://${FONTS_CSS}`).href}">
<link rel="stylesheet" href="${new URL(`file://${THEME_CSS}`).href}">
<link rel="stylesheet" href="${new URL(`file://${HOME_CSS}`).href}">
<style>body { margin: 0 } * { box-sizing: border-box }
${friend}</style>
</head><body>
<div class="lhx"><div class="lhx-page lhx-page-wide"><div class="zs-home">
  <section class="zs-card zs-greet"><div class="zs-greet-main"><h1 class="zs-greet-title"><span id="greeting-words">Good afternoon, Christabel</span></h1>
    <p class="zs-greet-line">Here is your plan for today.</p>
    <div class="zs-greet-chips"><button type="button" class="lhx-term-chip"><span class="lhx-term-chip-text">🎓 Grade 7 · Holiday · Term 1 in 13 days</span><span class="lhx-term-chip-caret">›</span></button>
    <button type="button" class="zs-exam-chip"><svg width="16" height="16"></svg><span class="zs-exam-lead">Grade 7 exams in about 300 days</span><span class="zs-exam-sub">· estimate, 26 Oct 2027</span></button></div>
    <span class="blop-friend is-here zs-greet-friend"></span></div>
    <dl class="zs-stats"><div class="zs-stat"><div class="zs-stat-body"><dt>Today’s goal</dt><dd>1/3</dd></div></div>
    <div class="zs-stat"><div class="zs-stat-body"><dt>Study streak</dt><dd>6 days</dd></div></div>
    <div class="zs-stat"><div class="zs-stat-body"><dt>This week</dt><dd>4/7 days</dd></div></div></dl></section>
  <section class="zs-continue"><span class="zs-continue-ic"></span><div class="zs-continue-main">
    <p class="zs-continue-kicker">Continue learning<span class="zs-continue-subject"> · Integrated Science</span></p><h2 class="zs-continue-title">2.3 Fractions: adding and subtracting mixed numbers</h2></div>
    <button type="button" class="zs-continue-btn"><span class="zs-continue-btn-text">Continue</span></button></section>
  <div class="zs-row">
    <section class="zs-card zs-plan"><div class="zs-card-head"><h2 class="zs-card-title">Today’s plan</h2>
      <span class="zs-plan-progress"><span class="zs-plan-pips"><i class="is-on"></i><i></i><i></i></span><span class="zs-plan-count">1 of 3 done · 45 min left</span></span><button type="button" class="zs-plan-toggle">See all 3</button></div>
      <ul class="zs-plan-list">${planRows}
      </ul></section>
    <section class="zs-card zs-tools"><h2 class="zs-card-title">Study tools</h2><div class="zs-tools-grid">${toolButtons}
    </div></section>
  </div>
  <section class="lhx-section zs-subjects-section"><div class="zs-subjects-head"><h2 class="zs-card-title">My subjects</h2></div>
    <div class="zs-subjects" role="list">${subjects}
    </div></section>
</div></div></div>
</body></html>
`
}

/** Runs in the page. */
function measure() {
  const box = (el) => el.getBoundingClientRect()
  const doc = document.documentElement
  const tools = [...document.querySelectorAll('.zs-tool')]
  const subjects = document.querySelector('.zs-subjects')
  return {
    viewportWidth: window.innerWidth,
    overflowPx: doc.scrollWidth - doc.clientWidth,
    toolCount: tools.length,
    toolRows: new Set(tools.map((t) => Math.round(box(t).top))).size,
    toolWidths: tools.map((t) => Math.round(box(t).width * 10) / 10),
    plan: (({ left, right, top }) => ({ left, right, top }))(box(document.querySelector('.zs-plan'))),
    toolsCard: (({ left, right, top }) => ({ left, right, top }))(box(document.querySelector('.zs-tools'))),
    ...(() => {
      const pick = ({ left, right, top, bottom, width }) => ({ left, right, top, bottom, width })
      const at = (sel) => pick(box(document.querySelector(sel)))
      return { greet: at('.zs-greet'), words: at('#greeting-words'), stats: at('.zs-stats'), friend: at('.zs-greet-friend') }
    })(),
    planHead: (() => {
      const [title, toggle, count, pips] = ['.zs-plan .zs-card-title', '.zs-plan-toggle', '.zs-plan-count', '.zs-plan-pips'].map((sel) => box(document.querySelector(sel)))
      return { titleTop: title.top, titleBottom: title.bottom, toggleTop: toggle.top, toggleBottom: toggle.bottom, countTop: count.top, countHeight: count.height, pipsHeight: pips.height }
    })(),
    subjectsScroll: subjects.scrollWidth - subjects.clientWidth,
  }
}

export function check(m, expectedTools) {
  const problems = []
  if (m.overflowPx > MAX_OVERFLOW_PX) problems.push(`page scrolls sideways by ${m.overflowPx}px`)
  if (m.toolCount !== expectedTools) problems.push(`${m.toolCount} tools rendered, expected ${expectedTools}`)
  const spread = Math.max(...m.toolWidths) - Math.min(...m.toolWidths)
  if (spread > MAX_WIDTH_SPREAD_PX) problems.push(`tool widths uneven by ${spread}px (${m.toolWidths.join(', ')})`)
  // The furthest Blop reaches in its box over its whole move, outline included
  // (measured on the drawings): 9% to 87% across, 5% to 94% down.
  const blop = {
    left: m.friend.left + m.friend.width * 0.09,
    right: m.friend.left + m.friend.width * 0.87,
    top: m.friend.top + m.friend.width * 0.05,
    bottom: m.friend.top + m.friend.width * 0.94,
  }
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  if (blop.left < m.greet.left || blop.right > m.greet.right || blop.top < m.greet.top || blop.bottom > m.greet.bottom) problems.push('Blop is not inside the greeting card')
  if (meets(blop, m.words)) problems.push('Blop covers the greeting')
  if (meets(blop, m.stats)) problems.push('Blop covers the three numbers')
  if (m.viewportWidth >= COMPUTER) {
    const expectedRows = Math.ceil(expectedTools / 2)
    if (m.toolRows !== expectedRows) problems.push(`tools in ${m.toolRows} rows, expected a 2-column grid (${expectedRows} rows)`)
    if (m.toolsCard.left < m.plan.right - 1) problems.push('Study tools are not beside Today’s plan')
    if (Math.abs(m.toolsCard.top - m.plan.top) > 1) problems.push('Study tools and Today’s plan do not start level')
  } else {
    if (m.toolRows !== 1) problems.push(`tools span ${m.toolRows} rows — they must be ONE row below ${COMPUTER}px`)
    const h = m.planHead
    if (h.toggleTop >= h.titleBottom || h.toggleBottom <= h.titleTop) problems.push('"See all" left the plan’s heading line')
    if (h.countTop < h.titleBottom) problems.push('the plan’s count should have a line of its own')
    if (h.countHeight > 26) problems.push('the plan’s count takes two lines')
    if (h.pipsHeight <= 0) problems.push('the plan’s marks are not drawn')
    if (m.toolsCard.top <= m.plan.top) problems.push('Study tools should sit under Today’s plan below the computer width')
  }
  if (m.viewportWidth <= PHONE_MAX && m.subjectsScroll <= 0) problems.push('My subjects should be a row to swipe on a phone')
  if (m.viewportWidth > PHONE_MAX && m.subjectsScroll > 1) problems.push(`My subjects grid overflows its box by ${m.subjectsScroll}px`)
  return problems
}

async function main() {
  const tools = parseTools(readFileSync(SECTIONS_PATH, 'utf8'))
  console.log(`[zstudy-home] ${tools.length} tools from ZStudySections.jsx: ${tools.join(' · ')}`)

  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--allow-file-access-from-files'],
  })
  let failed = 0
  try {
    mkdirSync(dirname(FIXTURE_PATH), { recursive: true })
    writeFileSync(FIXTURE_PATH, buildFixture(tools, friendCss(readFileSync(INDEX_CSS, 'utf8'))))
    const page = await browser.newPage()
    await page.goto(`file://${FIXTURE_PATH}`, { waitUntil: 'load', timeout: 30_000 })
    for (const width of VIEWPORTS) {
      await page.setViewport({ width, height: 800, deviceScaleFactor: 1 })
      const m = await page.evaluate(measure)
      const problems = check(m, tools.length)
      if (problems.length) {
        failed += 1
        console.error(`[zstudy-home] ${width}px FAIL\n  - ${problems.join('\n  - ')}`)
      } else {
        console.log(`[zstudy-home] ${width}px ok · tools in ${m.toolRows} row(s) · tile ${m.toolWidths[0]}px`)
      }
    }
  } finally {
    await browser.close()
  }
  if (failed) {
    console.error(`[zstudy-home] ${failed} of ${VIEWPORTS.length} widths failed`)
    process.exitCode = 1
  } else {
    console.log(`[zstudy-home] all ${VIEWPORTS.length} widths pass`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err); process.exitCode = 1 })
}
