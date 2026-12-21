#!/usr/bin/env node
/* global console, process */
/**
 * Regression test: prerendered pages must not point at the prerender machine.
 *
 * Every prerendered page used to ship <link rel="stylesheet"> and
 * <link rel="modulepreload"> tags with href="http://127.0.0.1:<port>/assets/…"
 * (the Vite preview server prerender.mjs snapshots from). Visitors' browsers
 * tried to load them from their own device, and the stylesheets were
 * render-blocking. See scripts/prerenderLocalLinks.mjs.
 *
 * Run: npm run test:prerender-local-links   (also via npm run test:all)
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripPreviewOrigin, mentionsPreviewOrigin } from './prerenderLocalLinks.mjs'

const ORIGIN = 'http://127.0.0.1:35539'
let failed = 0
function test(name, fn) {
  try { fn(); console.log(`  ok  ${name}`) } catch (err) { failed++; console.error(`  FAIL ${name}\n       ${err.message}`) }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }

const snapshot = [
  '<!DOCTYPE html><html><head>',
  '<link rel="stylesheet" crossorigin="" href="/assets/index-TjFCFsbv.css">',
  '<link rel="modulepreload" crossorigin="" href="/assets/react-vendor-DVo0Nu-3.js">',
  `<link rel="modulepreload" as="script" crossorigin="" href="${ORIGIN}/assets/GraceRibbon-9VTuNP-a.js">`,
  `<link rel="stylesheet" crossorigin="" href="${ORIGIN}/assets/SurveySheet-CUvjv52q.css">`,
  `<link href='${ORIGIN}/assets/x.css' rel='stylesheet'>`,
  '<link rel="canonical" href="https://zedexams.com/">',
  '</head><body><div id="root"><img src="/images/hero/photo.webp"></div></body></html>',
].join('\n')

const out = stripPreviewOrigin(snapshot, ORIGIN)

test('no tag points at the preview server any more', () => {
  assert(!mentionsPreviewOrigin(out, ORIGIN), `still mentions ${ORIGIN}:\n${out}`)
})
test('lazy-chunk modulepreload hints are dropped', () => {
  assert(!out.includes('GraceRibbon'), 'the GraceRibbon modulepreload should be removed')
})
test('lazy-chunk stylesheets are kept, root-relative', () => {
  assert(out.includes('<link rel="stylesheet" crossorigin="" href="/assets/SurveySheet-CUvjv52q.css">'), 'SurveySheet stylesheet should be kept with href="/assets/…"')
  assert(out.includes("<link href='/assets/x.css' rel='stylesheet'>"), 'single-quoted, href-first stylesheet should be kept root-relative')
})
test('the shell\'s own tags and the canonical are untouched', () => {
  assert(out.includes('<link rel="stylesheet" crossorigin="" href="/assets/index-TjFCFsbv.css">'), 'entry stylesheet changed')
  assert(out.includes('<link rel="modulepreload" crossorigin="" href="/assets/react-vendor-DVo0Nu-3.js">'), 'entry modulepreload changed')
  assert(out.includes('<link rel="canonical" href="https://zedexams.com/">'), 'canonical changed')
})
test('a snapshot with no leak comes back unchanged', () => {
  const clean = '<html><head><link rel="stylesheet" href="/a.css"></head></html>'
  assert(stripPreviewOrigin(clean, ORIGIN) === clean, 'clean snapshot was modified')
})
test('a trailing slash on the origin is handled', () => {
  assert(!mentionsPreviewOrigin(stripPreviewOrigin(snapshot, `${ORIGIN}/`), ORIGIN), 'origin with a trailing slash leaked')
})
test('prerender.mjs runs every snapshot through the strip and fails a leak', () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'prerender.mjs'), 'utf8')
  assert(/stripPreviewOrigin\(/.test(src), 'prerender.mjs must call stripPreviewOrigin on each snapshot')
  assert(/mentionsPreviewOrigin\(/.test(src), 'prerender.mjs must fail a route whose snapshot still mentions the preview origin')
})

if (failed) { console.error(`\n─── ${failed} prerender-local-links check(s) failed ───`); process.exit(1) }
console.log('\n─── all prerender-local-links checks passed ───')
