/**
 * The production JavaScript must parse on the old Android WebViews the CSS is
 * already built for (scripts/lib/jsBuildTarget.mjs). PDF.js is the hardest
 * case: untouched it needs Chrome 94, and every PDF paper failed below that.
 *
 * Run: npm run test:js-build-target
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from 'acorn'
import { transformWithOxc } from 'vite'
import { JS_BUILD_TARGET } from './lib/jsBuildTarget.mjs'

const viteConfig = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
assert.match(viteConfig, /^\s*target: JS_BUILD_TARGET,$/m, 'vite.config.js must set build.target to JS_BUILD_TARGET')

const chrome = Number(JS_BUILD_TARGET.find((t) => t.startsWith('chrome'))?.slice('chrome'.length))
assert.ok(chrome <= 84, `Chrome ${chrome} would ship "??=" (Chrome 85) to phones that cannot read it`)

const es2020 = (code) => parse(code, { ecmaVersion: 2020, sourceType: 'module' })
const file = new URL('../node_modules/pdfjs-dist/legacy/build/pdf.mjs', import.meta.url)
const source = readFileSync(file, 'utf8')
assert.throws(() => es2020(source), 'control: if PDF.js already parses as ES2020, this check proves nothing')
const { code } = await transformWithOxc(source, 'pdf.mjs', { target: JS_BUILD_TARGET, sourcemap: false })
es2020(code)

console.log('✓ the JavaScript build target parses on older Android WebViews')
