#!/usr/bin/env node
/* global console */
/**
 * Guard for the shared app chunk (scripts/lib/sharedAppChunk.mjs): a change to
 * one page must not rename the files of every other page.
 *
 * Run: npm run test:shared-app-chunk   (also via npm run test:all)
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SHARED_APP_CHUNK, firstLoadIcons, heroiconKey, sharedAppModules } from './lib/sharedAppChunk.mjs'
import { buildGraph, importersOf, renameCounts } from './lib/bundleGraph.mjs'

const graph = {
  'index.html': { importedIds: ['main'] },
  main: { importedIds: ['App', 'auth', 'main.css'] },
  App: { importedIds: ['auth', 'navbar'], dynamicallyImportedIds: ['PageA', 'PageB'] },
  navbar: { importedIds: ['icons'] },
  auth: { importedIds: ['firebase'], dynamicallyImportedIds: ['profile'] },
  PageA: { importedIds: ['auth', 'onlyA'] },
  PageB: { importedIds: ['cycle1'], dynamicallyImportedIds: ['PageC'] },
  PageC: { importedIds: ['icons'] },
  profile: { importedIds: ['firebase'] },
  cycle1: { importedIds: ['cycle2'] },
  cycle2: { importedIds: ['cycle1', 'missing'] },
}
const shared = sharedAppModules('index.html', (id) => graph[id] || null)

// Used by the first load and by a lazy page: shared, together with what it needs.
for (const id of ['auth', 'firebase']) assert.ok(shared.has(id), `${id} should be shared`)
// Reached only through a page that is itself loaded by another lazy page.
assert.ok(shared.has('icons'))
// App holds every page's hashed name. In the shared chunk it would bring the
// renaming straight back, so it has to stay with the entry.
for (const id of ['index.html', 'main', 'App', 'navbar', 'main.css']) assert.equal(shared.has(id), false, `${id} belongs to the entry`)
// Page-only code is none of the first load's business.
for (const id of ['PageA', 'PageB', 'PageC', 'onlyA', 'profile', 'cycle1', 'cycle2']) assert.equal(shared.has(id), false, `${id} belongs to its page`)
// An entry Rollup does not know gives nothing, rather than throwing.
assert.equal(sharedAppModules('nope', () => null).size, 0)

// Icons: only the ones the first load names, never the whole library.
const icons = firstLoadIcons('main', (id) => ({
  main: { importedIds: ['toast', '/node_modules/@heroicons/react/24/solid/esm/index.js'], code: "import { ArrowPathIcon, XMarkIcon as Close } from '@heroicons/react/24/solid'" },
  toast: { code: 'import {\n  BellIcon,\n} from "@heroicons/react/24/outline";' },
  '/node_modules/@heroicons/react/24/solid/esm/index.js': { importedIds: ['cake'], code: "import { CakeIcon } from '@heroicons/react/24/solid'" },
})[id] || null)
assert.deepEqual([...icons].sort(), ['outline/BellIcon', 'solid/ArrowPathIcon', 'solid/XMarkIcon'])
assert.equal(heroiconKey('/r/node_modules/@heroicons/react/24/solid/esm/ArrowPathIcon.js'), 'solid/ArrowPathIcon')
assert.equal(heroiconKey('/r/node_modules/@heroicons/react/24/solid/esm/index.js'), null)

// The check that runs on the real build (check:bundle-edges) asks this question.
const chunks = buildGraph({
  'index-AAAAAAAA.js': 'import{a}from"./app-shared-BBBBBBBB.js";import("./Page-CCCCCCCC.js")',
  'Page-CCCCCCCC.js': 'import{a}from"./app-shared-BBBBBBBB.js"',
  'Bad-DDDDDDDD.js': 'import{x}from"./index-AAAAAAAA.js"',
  'app-shared-BBBBBBBB.js': 'export{a}',
})
assert.deepEqual(importersOf(chunks, 'index'), ['Bad'])
assert.deepEqual(importersOf(chunks, SHARED_APP_CHUNK), ['Page', 'index'])

// A rename travels to every file that mentions the renamed one, import() too,
// and stops where nothing mentions it. Cycles end.
const counts = renameCounts({
  'index-AAAAAAAA.js': 'import"./app-shared-BBBBBBBB.js";import("./Page-CCCCCCCC.js")',
  'Page-CCCCCCCC.js': 'import"./app-shared-BBBBBBBB.js";const d=["assets/Loop-EEEEEEEE.js"]',
  'app-shared-BBBBBBBB.js': 'export{a}',
  'Loop-EEEEEEEE.js': 'import("./Page-CCCCCCCC.js")',
})
assert.deepEqual([...counts.values()], [1, 3, 4, 3])

// vite.config.js must actually use it.
const config = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
for (const wanted of ['sharedAppModules(ENTRY_HTML', 'firstLoadIcons(ENTRY_HTML', 'sharedModules.has(id) ? SHARED_APP_CHUNK']) {
  assert.ok(config.includes(wanted), `vite.config.js no longer has "${wanted}"`)
}

console.log('shared-app-chunk: all assertions passed')
