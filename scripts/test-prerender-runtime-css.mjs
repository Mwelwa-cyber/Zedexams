#!/usr/bin/env node
/* global console, process, globalThis */
/**
 * Regression test: prerendered pages must not carry render-blocking styles the
 * boot added. See scripts/prerenderRuntimeCss.mjs.
 *
 * The home page snapshot shipped the Google Fonts link as media="all" (boot.js
 * had already promoted it) and five lazy chunks' stylesheets that style nothing
 * for a signed-out visitor, all render-blocking (PageSpeed, 21 Dec 2026).
 *
 * pruneRuntimeStylesheets() runs inside Chrome during the prerender; here it
 * runs against a small fake document, which is all it touches.
 *
 * Run: npm run test:prerender-runtime-css   (also via npm run test:all)
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  pruneRuntimeStylesheets,
  shellFontsMedia,
  shellStylesheetHrefs,
} from './prerenderRuntimeCss.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0
function test(name, fn) {
  try { fn(); console.log(`  ok  ${name}`) } catch (err) { failed++; console.error(`  FAIL ${name}\n       ${err.message}`) }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }

// ── shell parsing ─────────────────────────────────────────────────────────────
const shell = [
  '<head>',
  '<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=X">',
  '<link\n  id="zed-fonts"\n  rel="stylesheet"\n  href="https://fonts.googleapis.com/css2?family=X"\n  media="print"\n/>',
  '<link rel="stylesheet" crossorigin href="/assets/index-AAA.css">',
  '<link rel="modulepreload" href="/assets/react-vendor.js">',
  '</head>',
].join('\n')

test('reads the shell\'s media value for #zed-fonts', () => {
  assert(shellFontsMedia(shell) === 'print', `got ${shellFontsMedia(shell)}`)
})
test('no #zed-fonts link → nothing to restore', () => {
  assert(shellFontsMedia('<head><link rel="stylesheet" href="/a.css"></head>') === null, 'expected null')
})
test('lists only the shell\'s own root-relative stylesheets', () => {
  const hrefs = shellStylesheetHrefs(shell)
  assert(hrefs.length === 1 && hrefs[0] === '/assets/index-AAA.css', `got ${JSON.stringify(hrefs)}`)
})
test('the real index.html still ships the fonts link as media="print"', () => {
  // If this ever changes, the restore below would put back the wrong value.
  const real = readFileSync(join(ROOT, 'index.html'), 'utf8')
  assert(shellFontsMedia(real) === 'print', `index.html #zed-fonts media is ${shellFontsMedia(real)}`)
})

// ── in-page pruning, against a fake document ─────────────────────────────────
function makeDoc({ present, sheets }) {
  const links = []
  const fonts = { attrs: { media: 'all' }, setAttribute(k, v) { this.attrs[k] = v } }
  for (const s of sheets) {
    const link = {
      attrs: { href: s.href, rel: 'stylesheet' },
      getAttribute(k) { return this.attrs[k] },
      get sheet() {
        if (s.unreadable) throw new Error('SecurityError')
        return s.rules === null ? null : { cssRules: s.rules }
      },
      remove() { links.splice(links.indexOf(link), 1) },
    }
    links.push(link)
  }
  return {
    links,
    fonts,
    document: {
      getElementById: (id) => (id === 'zed-fonts' ? fonts : null),
      querySelectorAll: () => links.slice(),
      querySelector: (sel) => (present.includes(sel) ? {} : null),
    },
  }
}
const rule = (selectorText) => ({ selectorText })
const media = (...cssRules) => ({ cssRules }) // @media/@supports: no selectorText
const keyframes = () => ({ name: 'spin' }) // no selectorText, no cssRules

function run(fake, opts) {
  globalThis.document = fake.document
  globalThis.location = { href: 'http://127.0.0.1:4173/', origin: 'http://127.0.0.1:4173' }
  try {
    return pruneRuntimeStylesheets(opts)
  } finally {
    delete globalThis.document
    delete globalThis.location
  }
}

const OPTS = { shellHrefs: ['/assets/index-AAA.css'], fontsMedia: 'print' }

test('restores #zed-fonts to the shell\'s media="print"', () => {
  const fake = makeDoc({ present: [], sheets: [] })
  run(fake, OPTS)
  assert(fake.fonts.attrs.media === 'print', `media is ${fake.fonts.attrs.media}`)
})

test('drops a lazy stylesheet that styles nothing on the page', () => {
  const fake = makeDoc({
    present: ['.hero'],
    sheets: [
      { href: '/assets/index-AAA.css', rules: [rule('.hero')] },
      { href: 'http://127.0.0.1:4173/assets/SurveySheet-X.css', rules: [rule('.survey-sheet'), rule('.survey-sheet .row:hover'), keyframes()] },
      { href: '/assets/FocusTimerHost-Y.css', rules: [media(rule('.focus-pill::before'))] },
    ],
  })
  const res = run(fake, OPTS)
  assert(res.removed.length === 2, `removed ${JSON.stringify(res.removed)}`)
  assert(fake.links.length === 1 && fake.links[0].attrs.href === '/assets/index-AAA.css', 'only the entry CSS should remain')
})

test('keeps a lazy stylesheet whose rules match the prerendered markup', () => {
  const fake = makeDoc({
    present: ['.marketing-hero'],
    sheets: [
      { href: '/assets/Marketing-Z.css', rules: [rule('.unused'), media(rule('.marketing-hero:hover'))] },
    ],
  })
  const res = run(fake, OPTS)
  assert(res.removed.length === 0 && res.kept.includes('/assets/Marketing-Z.css'), JSON.stringify(res))
})

test('never touches the shell\'s own stylesheet, even if it matched nothing', () => {
  const fake = makeDoc({ present: [], sheets: [{ href: '/assets/index-AAA.css', rules: [rule('.nothing')] }] })
  const res = run(fake, OPTS)
  assert(res.removed.length === 0 && fake.links.length === 1, JSON.stringify(res))
})

test('commas inside :is() / :-webkit-any() do not split a selector', () => {
  const fake = makeDoc({
    present: [],
    sheets: [
      { href: '/assets/SlotReminders-X.css', rules: [rule('.zs-rem :-webkit-any(a, button):focus-visible')] },
      { href: '/assets/learnerPopupTheme-Y.css', rules: [rule(':is(body.theme-midnight, html.dark) .lp-card')] },
    ],
  })
  const res = run(fake, OPTS)
  assert(res.removed.length === 2, `removed ${JSON.stringify(res.removed)}`)
})

test('keeps a sheet it cannot read, or one with a global selector', () => {
  const fake = makeDoc({
    present: [],
    sheets: [
      { href: '/assets/A.css', unreadable: true },
      { href: '/assets/B.css', rules: null },
      { href: '/assets/C.css', rules: [rule(':root')] },
      { href: '/assets/D.css', rules: [rule('html, .x')] },
    ],
  })
  const res = run(fake, OPTS)
  assert(res.removed.length === 0, `removed ${JSON.stringify(res.removed)}`)
})

test('ignores stylesheets from other origins and outside /assets/', () => {
  const fake = makeDoc({
    present: [],
    sheets: [
      { href: 'https://fonts.googleapis.com/css2?family=X', rules: [rule('.nothing')] },
      { href: '/notes/print.css', rules: [rule('.nothing')] },
    ],
  })
  const res = run(fake, OPTS)
  assert(res.removed.length === 0 && fake.links.length === 2, JSON.stringify(res))
})

test('the in-page function uses nothing from its module (puppeteer serialises it)', () => {
  const src = pruneRuntimeStylesheets.toString()
  for (const name of ['shellFontsMedia', 'shellStylesheetHrefs', 'readFileSync', 'import']) {
    assert(!src.includes(name), `pruneRuntimeStylesheets refers to ${name}`)
  }
})

test('prerender.mjs runs the pruning before it takes the snapshot', () => {
  const src = readFileSync(join(ROOT, 'scripts/prerender.mjs'), 'utf8')
  const prune = src.indexOf('page.evaluate(pruneRuntimeStylesheets')
  const snap = src.indexOf('documentElement.outerHTML')
  assert(prune > 0, 'prerender.mjs no longer calls pruneRuntimeStylesheets')
  assert(prune < snap, 'pruning must happen before the snapshot is serialised')
})

if (failed) {
  console.error(`\n${failed} test(s) failed`)
  process.exit(1)
}
console.log('\nall prerender runtime-CSS tests passed')
