#!/usr/bin/env node
/* global console, process */
/**
 * Guard: libraries only lazy pages use must not be grouped into a chunk every
 * visitor downloads first.
 *
 * vite.config.js's chunk rules used to end with a catch-all `return 'vendor'`
 * and to group every @heroicons icon and every @firebase package into one
 * chunk each. Rollup loads a chunk whole, so a single eager user of any one
 * library in such a group made the WHOLE group eager: zod, canvg, jszip,
 * qrcode, every icon the app draws, and Firebase Storage/AI/Performance/
 * Messaging were all in the first download (about 714 kB gzipped in total, Dec
 * 2026). Leaving those to Rollup took it to about 553 kB.
 *
 * Text-level, because the rule lives inside the config's closure; the
 * resulting chunk graph is checked by `npm run check:bundle-edges` after a
 * build.
 *
 * Run: npm run test:eager-vendor-split   (also via npm run test:all)
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'vite.config.js'), 'utf8')
const start = src.indexOf("debugName: 'npm packages'")
if (start === -1) { console.error('the npm packages code-splitting group was not found in vite.config.js'); process.exit(1) }
const body = src.slice(start, src.indexOf('\n          },', start))
const code = body.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')

let failed = 0
function check(name, ok, why) {
  if (ok) console.log(`  ok  ${name}`)
  else { failed++; console.error(`  FAIL ${name}\n       ${why}`) }
}

check('no catch-all vendor chunk', !/return\s+['"]vendor['"]/.test(code),
  "the npm packages group must not send every remaining node_module to one 'vendor' chunk: it makes lazy-only libraries eager. Return undefined and let Rollup place them.")
check('icons are not grouped', !/return\s+['"]heroicons-vendor['"]/.test(code),
  'grouping @heroicons into one chunk makes every icon the app uses part of the first download.')
const fbLine = code.split('\n').find((l) => l.includes('@firebase') && l.includes('test(normalizedId)')) || ''
check('firebase-vendor holds only the boot-time Firebase packages', !!fbLine && !/storage|functions|\bai\b|performance|messaging|analytics|database/.test(fbLine),
  'the firebase-vendor rule must list only app/auth/app-check and their internals; Storage, Functions, AI, Performance and Messaging stay with the code that imports them.')

if (failed) { console.error(`\n─── ${failed} eager-vendor-split check(s) failed ───`); process.exit(1) }
console.log('\n─── all eager-vendor-split checks passed ───')
