#!/usr/bin/env node
/**
 * scripts/clean-score-names.mjs
 *
 * One-off: take learners' full names off the game score rows saved before
 * 2026-12.
 *
 * Other signed-in learners can read a `scores` row, and the app used to save
 * the full name from the account on it. New rows are put right by the
 * `gameScoreOnCreate` trigger; this does the older ones, with the SAME rule
 * (`scoreRowName` in functions/gamesLeaderboard/gamesLeaderboardCore.js):
 * "Chanda Mwale" becomes "Chanda M.", and a learner who is hidden from
 * leaderboards, not approved by a guardian, or no longer there becomes
 * "Learner".
 *
 * Only `displayName` is written. Points, dates and everything else stay. A row
 * whose learner could not be checked is left alone and counted, so run it
 * again. Running it twice changes nothing the second time.
 *
 * It cannot be undone: the old names are not kept anywhere, which is the
 * point. The report prints counts only, never a name.
 *
 *   DRY RUN (default)   No writes; counts what would change.
 *   LIVE  (--live)      Asks you to type NAMES, then writes.
 * Flags: --yes (skip the typed confirmation).
 *
 * Needs GOOGLE_APPLICATION_CREDENTIALS and `npm install` in functions/ (the
 * approval check lives there). Without credentials it runs on sample rows.
 *
 *   npm run cleanup:score-names:dry
 *   npm run cleanup:score-names:live
 */
import { createRequire } from 'node:module'
import process from 'node:process'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { confirmByTyping } from './lib/confirmPrompt.mjs'
import { isDirectRun } from './lib/isDirectRun.mjs'

const require = createRequire(import.meta.url)
const { scoreRowName } = require('../functions/gamesLeaderboard/gamesLeaderboardCore.js')

const LIVE = process.argv.includes('--live')
const ASSUME_YES = process.argv.includes('--yes')
const PAGE = 400

/**
 * What to write, from the rows and what is known about each learner. Pure;
 * exported for the test.
 *
 * @param {Array<{id: string, data: object}>} rows
 * @param {Map<string, {profile: object|null, consented: boolean}>} learners
 *   by uid. A learner missing from the map could not be checked: their rows
 *   are skipped, never guessed at.
 */
export function planScoreNames(rows, learners) {
  const todo = []
  let unchecked = 0
  for (const { id, data } of rows) {
    const uid = String(data?.userId || '')
    // A row that names nobody's account has nobody to ask, so it gives no name.
    const learner = uid ? learners.get(uid) : { profile: null, consented: false }
    if (!learner) { unchecked += 1; continue }
    const displayName = scoreRowName({ displayName: data?.displayName, ...learner })
    if (displayName !== null) todo.push({ id, displayName })
  }
  return { todo, unchecked }
}

/** Look up each learner once, however many rows they have. */
async function loadLearners(db, uids, known, readBoardConsent) {
  for (const uid of uids) {
    if (known.has(uid)) continue
    try {
      const snap = await db.doc(`users/${uid}`).get()
      const consented = snap.exists ? await readBoardConsent(uid, db) : false
      known.set(uid, { profile: snap.exists ? snap.data() : null, consented })
    } catch (err) {
      console.warn(`  could not check one learner: ${err?.message || err}`)
    }
  }
}

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log('No GOOGLE_APPLICATION_CREDENTIALS — running on sample rows.')
    const { todo } = planScoreNames([
      { id: 'full', data: { userId: 'a', displayName: 'Chanda Mwale' } },
      { id: 'short', data: { userId: 'a', displayName: 'Chanda M.' } },
    ], new Map([['a', { profile: { grade: 7 }, consented: true }]]))
    console.log(`Would change: ${todo.map((t) => t.id).join(', ')}  (expected: full)`)
    return
  }
  const { readBoardConsent } = require('../functions/gamesLeaderboard/rollup.js')
  try {
    // Loaded now, not on first use: without it every learner would fail the check.
    require('../functions/consentGuard.js')
  } catch (err) {
    console.error(`ERROR: run \`npm install\` in functions/ first (${err?.code || err?.message}).`)
    process.exitCode = 1
    return
  }
  const admin = await loadAdminSdk()
  if (!admin.getApps().length) admin.initializeApp()
  const db = admin.getFirestore()

  const learners = new Map()
  const todo = []
  let scanned = 0
  let unchecked = 0
  let last = null
  for (;;) {
    let q = db.collection('scores').orderBy(admin.FieldPath.documentId()).select('userId', 'displayName').limit(PAGE)
    if (last) q = q.startAfter(last)
    const snap = await q.get()
    if (snap.empty) break
    const rows = snap.docs.map((d) => ({ id: d.id, data: d.data() }))
    await loadLearners(db, new Set(rows.map((r) => String(r.data.userId || '')).filter(Boolean)), learners, readBoardConsent)
    const plan = planScoreNames(rows, learners)
    todo.push(...plan.todo)
    unchecked += plan.unchecked
    scanned += rows.length
    last = snap.docs[snap.docs.length - 1]
    if (snap.size < PAGE) break
  }

  const neutral = todo.filter((t) => t.displayName === 'Learner').length
  console.log(`${scanned} score row(s) read, ${learners.size} learner(s) checked.`)
  console.log(`${todo.length} row(s) to change: ${todo.length - neutral} to a short name, ${neutral} to "Learner".`)
  if (unchecked) console.log(`${unchecked} row(s) left alone because their learner could not be checked. Run this again for them.`)
  if (!todo.length) return
  if (!LIVE) {
    console.log('\n── DRY RUN — nothing was written. Run with --live to change them. ──')
    return
  }
  const ok = ASSUME_YES || await confirmByTyping(
    `Change the saved name on ${todo.length} score row(s)? The old names cannot be brought back.`, 'NAMES',
  )
  if (!ok) {
    console.log('\nCancelled — nothing was written.')
    process.exitCode = 1
    return
  }
  let changed = 0
  let failed = 0
  for (let i = 0; i < todo.length; i += PAGE) {
    // One update per row, so a row deleted meanwhile fails alone.
    const results = await Promise.allSettled(todo.slice(i, i + PAGE)
      .map((t) => db.collection('scores').doc(t.id).update({ displayName: t.displayName })))
    changed += results.filter((r) => r.status === 'fulfilled').length
    failed += results.filter((r) => r.status === 'rejected').length
  }
  console.log(`\nDone. ${changed} row(s) changed.`)
  if (failed) {
    console.log(`${failed} row(s) failed. Run this again for them.`)
    process.exitCode = 1
  }
}

if (isDirectRun(import.meta.url)) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
