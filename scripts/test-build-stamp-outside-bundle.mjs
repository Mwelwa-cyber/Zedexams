/**
 * The deploy's commit sha travels in index.html, never in the JS bundle.
 *
 * Why this is a guard and not a style point: a value that changes on every
 * deploy, inlined into a chunk, renames that chunk on every deploy — and every
 * chunk that imports it, statically or through Vite's preload map. Before this
 * guard the sha sat in utils/buildId and utils/sentry, and each deploy renamed
 * ~320 of ~730 hashed files (~5 MB), including a deploy that touched only
 * functions/ (#3113). The service worker fetches every renamed precache file
 * one at a time before an update can land, so every deploy meant a minute or
 * two of a busy connection on every open device — reported as "the site
 * freezes every time it has an update" (2026-12-16).
 *
 * Pinned here:
 *   1. no module under src/ reads VITE_BUILD_SHA from import.meta.env;
 *   2. vite.config.js stamps it into index.html via buildStampMeta;
 *   3. readBuildSha() reads that tag and degrades to '' on anything else.
 *
 * Run: node scripts/test-build-stamp-outside-bundle.mjs  (test:build-stamp-outside-bundle)
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readBuildSha, BUILD_META_NAME } from '../src/utils/buildStamp.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

/** Drop block and line comments so prose about the old approach never trips the scan. */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.(m?js|jsx|ts|tsx)$/.test(entry.name) && !/\.(spec|test)\./.test(entry.name)) out.push(full)
  }
  return out
}

/** Any read of the build sha from Vite's env object, dotted or bracketed. */
const BUNDLE_READ = /import\.meta\.env\s*(?:\.\s*VITE_BUILD_SHA\b|\[\s*['"`]VITE_BUILD_SHA['"`]\s*\])/

console.log('\nbuild stamp — kept out of the bundle')

test('no module under src/ inlines VITE_BUILD_SHA into the bundle', () => {
  const offenders = walk(path.join(ROOT, 'src'))
    .filter((file) => BUNDLE_READ.test(stripComments(readFileSync(file, 'utf8'))))
    .map((file) => path.relative(ROOT, file))
  assert.deepEqual(offenders, [],
    `these read import.meta.env.VITE_BUILD_SHA, which renames ~320 chunks on every deploy —\n`
    + `use readBuildSha() from src/utils/buildStamp.js instead:\n    ${offenders.join('\n    ')}`)
})

test('the scan itself catches both spellings and ignores comments', () => {
  assert.ok(BUNDLE_READ.test('const s = import.meta.env.VITE_BUILD_SHA'))
  assert.ok(BUNDLE_READ.test("const s = import.meta.env['VITE_BUILD_SHA']"))
  assert.ok(!BUNDLE_READ.test(stripComments('// was import.meta.env.VITE_BUILD_SHA')))
  assert.ok(!BUNDLE_READ.test(stripComments('/* was import.meta.env.VITE_BUILD_SHA */')))
  assert.ok(!BUNDLE_READ.test('process.env.VITE_BUILD_SHA'))
})

test('buildId and sentry both read the sha through buildStamp', () => {
  for (const file of ['src/utils/buildId.js', 'src/utils/sentry.js']) {
    const src = stripComments(readFileSync(path.join(ROOT, file), 'utf8'))
    assert.match(src, /from '\.\/buildStamp'/, `${file} must import readBuildSha`)
    assert.match(src, /readBuildSha\(\)/, `${file} must call readBuildSha()`)
  }
})

test('vite.config.js stamps the sha into index.html', () => {
  const src = stripComments(readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8'))
  assert.match(src, /function buildStampMeta\(/, 'the stamping plugin must exist')
  assert.match(src, /transformIndexHtml\(/, 'it must write into the HTML, not the bundle')
  assert.match(src, /buildStampMeta\(env\)/, 'and it must be registered in plugins')
  assert.match(src, /BUILD_META_NAME/, 'using the same tag name the runtime reads')
  assert.ok(!/define\s*:\s*\{[^}]*VITE_BUILD_SHA/.test(src),
    'a `define` of the sha would put it straight back into the bundle')
})

console.log('\nbuild stamp — reading it back')

const docWith = (content) => ({
  querySelector: (sel) => (sel === `meta[name="${BUILD_META_NAME}"]` && content !== undefined
    ? { getAttribute: (name) => (name === 'content' ? content : null) }
    : null),
})

test('reads a full sha from the tag', () => {
  assert.equal(readBuildSha(docWith('ecd5a2b69528a2fcdc4f71411f41071a795bdb24')),
    'ecd5a2b69528a2fcdc4f71411f41071a795bdb24')
  assert.equal(readBuildSha(docWith('  ecd5a2b  ')), 'ecd5a2b')
})

test('anything that is not a sha reads as missing', () => {
  assert.equal(readBuildSha(docWith(undefined)), '', 'no tag')
  assert.equal(readBuildSha(docWith('')), '', 'empty tag')
  assert.equal(readBuildSha(docWith('%VITE_BUILD_SHA%')), '', 'an unreplaced placeholder')
  assert.equal(readBuildSha(docWith('<script>')), '', 'junk')
  assert.equal(readBuildSha(null), '', 'no document (node, workers)')
  assert.equal(readBuildSha({}), '', 'a document without querySelector')
  assert.equal(readBuildSha({ querySelector: () => { throw new Error('boom') } }), '', 'a throwing DOM')
})

test('outside a browser it defaults to missing, never throws', () => {
  assert.equal(readBuildSha(), '')
})

console.log(`\n✓ build stamp: ${passed} tests passed\n`)
