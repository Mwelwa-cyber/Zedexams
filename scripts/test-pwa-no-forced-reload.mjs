#!/usr/bin/env node
/**
 * scripts/test-pwa-no-forced-reload.mjs
 *
 * Regression test for "the site refreshes by itself and freezes while an
 * update goes live".
 *
 * Root cause: vite.config.js uses VitePWA `registerType: 'autoUpdate'`. In that
 * mode vite-plugin-pwa's registerSW() listens for the new worker's `activated`
 * event and, when the caller passes no `onNeedReload`, runs
 * `window.location.reload()` immediately — in every open tab, mid-login or
 * mid-typing. usePwaUpdate.js never passed onNeedReload, so the careful
 * "reload at a safe moment" path (<UpdatePrompt /> + pwaReloadOnNavigate) was
 * bypassed on every deploy.
 *
 * These checks pin:
 *   1. usePwaUpdate passes onNeedReload to registerSW, and it surfaces the
 *      update prompt (setUpdateReady(true)) rather than reloading.
 *   2. The installed vite-plugin-pwa still behaves the way this fix relies on:
 *      in autoUpdate mode, onNeedReload REPLACES the forced reload. If a plugin
 *      upgrade changes that, this fails so someone re-checks the fix.
 *
 * Plain `node` script (no test runner) per repo convention; throws on failure.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const hookSrc = readFileSync(resolve(ROOT, 'src/hooks/usePwaUpdate.js'), 'utf8')
// Strip comments so prose mentioning the names can't satisfy the checks.
const hookCode = hookSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

test('usePwaUpdate passes onNeedReload to registerSW', () => {
  const call = hookCode.slice(hookCode.indexOf('registerSW({'))
  assert.ok(call.length > 0, 'registerSW({ ... }) call not found')
  assert.match(call, /onNeedReload\s*\(\s*\)\s*\{/, 'onNeedReload callback missing')
})

test('onNeedReload surfaces the update prompt and never reloads itself', () => {
  const start = hookCode.indexOf('onNeedReload')
  const body = hookCode.slice(start, hookCode.indexOf('onNeedRefresh', start))
  assert.match(body, /setUpdateReady\(true\)/, 'onNeedReload must set updateReady')
  assert.doesNotMatch(body, /location\.reload|location\.assign|location\.replace/,
    'onNeedReload must not reload the page — that is the bug')
})

test('installed vite-plugin-pwa: onNeedReload replaces the autoUpdate forced reload', () => {
  const require = createRequire(resolve(ROOT, 'package.json'))
  const pkgDir = dirname(require.resolve('vite-plugin-pwa/package.json'))
  const reg = readFileSync(resolve(pkgDir, 'dist/client/build/register.js'), 'utf8')
  const autoBlock = reg.slice(reg.indexOf('if (auto)'), reg.indexOf('} else {', reg.indexOf('if (auto)')))
  assert.ok(autoBlock.includes('"activated"'), 'autoUpdate branch no longer listens for "activated" — re-check usePwaUpdate')
  assert.match(
    autoBlock,
    /if\s*\(onNeedReload\)\s*onNeedReload\(\);\s*else\s*window\.location\.reload\(\)/,
    'vite-plugin-pwa no longer lets onNeedReload replace the forced reload — re-check the fix',
  )
})

console.log(`\npwa-no-forced-reload: ${passed} checks passed`)
