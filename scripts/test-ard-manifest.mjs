#!/usr/bin/env node
/* global console, process */
/**
 * Guards the Agentic Resource Discovery (ARD) manifest that Lighthouse's
 * "Agentic Browsing" category fetches from /.well-known/ard.json.
 *
 * Why this exists: before the manifest shipped, /.well-known/ard.json fell
 * through to the `**` SPA rewrite and Hosting answered it with app.html, so
 * Lighthouse failed the audit with "Unexpected token '<' ... is not valid JSON".
 * Hosting's default `ignore` drops every dot-path (`**\/.*`) on deploy, so the
 * file lives at public/ard.json and a rewrite placed BEFORE `**` serves it at
 * the well-known path.
 *
 * Checks (text-level, no emulator):
 *   1. public/ard.json is valid JSON with the fields the ARD spec and the
 *      Lighthouse audit require: `entries`, and per entry `identifier`
 *      (urn:air:zedexams.com:...), `displayName`, `type`, exactly one of
 *      `url` / `data`, and 2-5 `representativeQueries`.
 *   2. Every advertised same-origin URL points at a file that ships in public/,
 *      so the manifest never advertises a broken link.
 *   3. firebase.json rewrites /.well-known/ard.json to /ard.json, and that rule
 *      comes before the `**` SPA fallback (first match wins).
 *
 * Run: npm run test:ard-manifest   (also via npm run test:all)
 */
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')

let pass = 0
let fail = 0
const failures = []

function test(name, fn) {
  try {
    fn()
    pass++
    console.log(`  ok  ${name}`)
  } catch (err) {
    fail++
    failures.push(`${name}: ${err.message}`)
    console.log(`  FAIL ${name}\n       ${err.message}`)
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

const ORIGIN = 'https://zedexams.com'
const URN = /^urn:air:zedexams\.com:[^:]+(?::[^:]+)?$/
const MEDIA_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i

let manifest = null

test('public/ard.json is valid JSON', () => {
  manifest = JSON.parse(readFileSync(join(root, 'public/ard.json'), 'utf8'))
})

test('manifest has specVersion and a non-empty entries array', () => {
  assert(manifest, 'manifest did not parse')
  assert(typeof manifest.specVersion === 'string', 'specVersion should be a string (the spec reports its absence as a warning)')
  assert(Array.isArray(manifest.entries) && manifest.entries.length > 0, 'entries must be a non-empty array')
})

test('every entry has the required ARD fields', () => {
  assert(manifest, 'manifest did not parse')
  const ids = new Set()
  for (const e of manifest.entries) {
    assert(typeof e.identifier === 'string' && URN.test(e.identifier), `identifier "${e.identifier}" must be urn:air:zedexams.com:<name>[:<kind>]`)
    assert(!ids.has(e.identifier), `duplicate identifier ${e.identifier}`)
    ids.add(e.identifier)
    assert(typeof e.displayName === 'string' && e.displayName.trim(), `${e.identifier}: displayName is required`)
    assert(typeof e.type === 'string' && MEDIA_TYPE.test(e.type), `${e.identifier}: type must be a media type`)
    const hasUrl = Object.prototype.hasOwnProperty.call(e, 'url')
    const hasData = Object.prototype.hasOwnProperty.call(e, 'data')
    assert(hasUrl !== hasData, `${e.identifier}: needs exactly one of url or data`)
    const q = e.representativeQueries
    assert(Array.isArray(q) && q.length >= 2 && q.length <= 5, `${e.identifier}: give 2-5 representativeQueries`)
  }
})

test('no top-level collections field (Lighthouse warns on it)', () => {
  assert(manifest, 'manifest did not parse')
  assert(!('collections' in manifest), 'remove the top-level collections field')
})

test('every advertised zedexams.com URL ships in public/', () => {
  assert(manifest, 'manifest did not parse')
  const urls = [
    ...manifest.entries.map((e) => e.url).filter(Boolean),
    manifest.host?.documentationUrl,
    manifest.host?.logoUrl,
  ].filter(Boolean)
  for (const u of urls) {
    assert(u.startsWith(`${ORIGIN}/`), `${u} should be an absolute ${ORIGIN} URL`)
    const path = new URL(u).pathname
    assert(existsSync(join(root, 'public', path)), `${u} is advertised but public${path} does not exist`)
  }
})

test('firebase.json serves /.well-known/ard.json before the SPA fallback', () => {
  const rewrites = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8')).hosting.rewrites
  const ard = rewrites.findIndex((r) => r.source === '/.well-known/ard.json')
  const spa = rewrites.findIndex((r) => r.source === '**')
  assert(ard !== -1, 'no rewrite for /.well-known/ard.json — Hosting would answer it with app.html')
  assert(rewrites[ard].destination === '/ard.json', 'the /.well-known/ard.json rewrite must point at /ard.json')
  assert(spa === -1 || ard < spa, 'the ard.json rewrite must come before the ** fallback (first match wins)')
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) {
  console.log(failures.map((f) => `  - ${f}`).join('\n'))
  process.exit(1)
}
