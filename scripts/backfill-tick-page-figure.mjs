#!/usr/bin/env node
/**
 * scripts/backfill-tick-page-figure.mjs
 *
 * Give tick-on-the-paper questions saved BEFORE 2026-12-08 the page as an
 * ordinary figure (`imageUrl`), so an Android build that predates the feature
 * shows the page above its A/B/C/D list instead of a bare list. New questions
 * get it when they are built (tickPageCore.buildTickPageQuestion).
 *
 * Only ADDS `imageUrl` / `imageAlt` to a question that has a `tickPage` and no
 * figure of its own; never replaces one. Apps that know tick pages skip this
 * figure and draw the rings on the page, so nothing is shown twice.
 *
 *   DRY RUN (default)   No writes; counts what would change.
 *   LIVE  (--live)      Asks you to type FIGURE, then writes.
 *
 *   npm run backfill:tick-figure:dry
 *   npm run backfill:tick-figure:live
 */
import process from 'node:process'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { confirmByTyping } from './lib/confirmPrompt.mjs'
import { tickFigureFallback } from '../src/utils/tickPageCore.js'
import { isDirectRun } from './lib/isDirectRun.mjs'

const LIVE = process.argv.includes('--live')

/** Which questions need the figure. Pure; exported for the test. */
export function planTickFigures(rows) {
  const todo = []
  for (const { ref, data } of rows) {
    const patch = tickFigureFallback(data)
    if (patch.imageUrl) todo.push({ ref, patch })
  }
  return todo
}

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log('No GOOGLE_APPLICATION_CREDENTIALS — running the planner against a fixture.')
    const zones = [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.2 }]
    const todo = planTickFigures([
      { ref: 'a', data: { tickPage: { imageUrl: 'u', zones } } },
      { ref: 'b', data: { tickPage: { imageUrl: 'u', zones }, imageUrl: 'own.png' } },
      { ref: 'c', data: { text: 'plain' } },
    ])
    console.log(`Would add the figure to: ${todo.map((t) => t.ref).join(', ') || '(none)'}  (expected: a)`)
    return
  }
  const admin = await loadAdminSdk()
  if (!admin.getApps().length) admin.initializeApp()
  const db = admin.getFirestore()
  const snap = await db.collectionGroup('questions').select('tickPage', 'imageUrl').get()
  const todo = planTickFigures(snap.docs.map((d) => ({ ref: d.ref, data: d.data() })))
  console.log(`${snap.size} questions scanned; ${todo.length} tick-page question(s) need the figure.`)
  if (!LIVE || !todo.length) {
    console.log(LIVE ? 'Nothing to do.' : 'Dry run — pass --live to write.')
    return
  }
  if (!(await confirmByTyping(`Add the page figure to ${todo.length} tick-page question(s)?`, 'FIGURE'))) { console.log('Cancelled.'); return }
  let batch = db.batch()
  let n = 0
  for (const { ref, patch } of todo) {
    batch.update(ref, patch)
    n += 1
    if (n % 400 === 0) { await batch.commit(); batch = db.batch() }
  }
  if (n % 400 !== 0) await batch.commit()
  console.log(`Updated ${n} question(s).`)
}

if (isDirectRun(import.meta.url)) {
  main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1) })
}
