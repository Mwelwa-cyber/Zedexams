/**
 * public/llms.txt is written by hand and is what AI search tools read about
 * us, so it must not offer a tool that is gone, or a page that is not there.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { UNAVAILABLE_STUDIOS } from '../src/config/studioAvailability.js'
import { buildRouteList } from './prerenderRoutes.mjs'

const text = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8')

// "worksheet", "homework", "flashcards", … straight from the list of closed tools.
const gone = Object.keys(UNAVAILABLE_STUDIOS).map((tool) => tool.replace(/[_-]/g, ' ').replace(/s$/, ''))
assert.ok(gone.includes('worksheet') && gone.includes('rubric'))
for (const name of [...gone.filter((n) => n !== 'note'), 'Notes Studio', 'Ask Zed', 'daily exam', 'spelling ride', 'AI study help']) {
  assert.ok(!text.toLowerCase().includes(name.toLowerCase()), `llms.txt still names "${name}", which is gone`)
}

const pages = new Set(['/', ...buildRouteList()])
for (const [, path] of text.matchAll(/\]\(https:\/\/zedexams\.com([^)]*)\)/g)) {
  assert.ok(pages.has(path || '/'), `llms.txt links to ${path}, which is not a public page`)
}
console.log('llms.txt: ok')
