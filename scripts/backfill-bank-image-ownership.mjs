#!/usr/bin/env node
/**
 * scripts/backfill-bank-image-ownership.mjs
 *
 * Give question-bank rows saved BEFORE the ownership trigger their own copies
 * of their pictures.
 *
 * Until 2026-12 a bank row kept the image URL of the paper question it was
 * captured from, so deleting that paper question — or the author's account —
 * deleted the bank row's picture (a Master Bank row's for every teacher). New
 * rows are now handled by the `questionBankImagesOnWrite` trigger
 * (functions/questionBankImages/). This brings the existing ones over, through
 * the SAME function the trigger runs, so there is one implementation.
 *
 * What it does to each row that shows a picture not yet under
 * question-bank-images/: copies the file to question-bank-images/{rowId}/ and
 * swaps the URL in the row's `data`, in a transaction (an edit made meanwhile
 * is kept). The original file is NOT touched — the paper it came from still
 * uses it. A row whose original file is already gone keeps its (broken) URL;
 * those are counted so the loss is visible rather than silent.
 *
 * The rewrite does not trigger a second Qix review: the review agent skips a
 * write that only moved pictures (isImageOwnershipRewrite).
 *
 * ── Two modes ─────────────────────────────────────────────────────────
 *   DRY RUN (default)   No writes. Counts rows and pictures that would move.
 *   LIVE  (--live)      Asks you to type OWN, then copies.
 * Flags: --limit=N, --yes (skip the typed confirmation).
 *
 * Requires GOOGLE_APPLICATION_CREDENTIALS. Without it the script explains
 * itself and runs the planner against a fixture.
 *
 *   npm run backfill:bank-images:dry
 *   npm run backfill:bank-images:live
 */
import { createRequire } from 'node:module'
import process from 'node:process'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { confirmByTyping } from './lib/confirmPrompt.mjs'
import { isDirectRun } from './lib/isDirectRun.mjs'

const require = createRequire(import.meta.url)
const core = require('../functions/questionBankImages/bankImageOwnershipCore.js')
const { takeBankImageOwnership } = require('../functions/questionBankImages/bankImageOwnership.js')

const LIVE = process.argv.includes('--live')
const ASSUME_YES = process.argv.includes('--yes')
const LIMIT = (() => {
  const f = process.argv.find((a) => a.startsWith('--limit='))
  const n = f ? Number(f.split('=')[1]) : Infinity
  return Number.isFinite(n) && n > 0 ? n : Infinity
})()

/** Rows that still show a picture they do not own. Pure; exported for the test. */
export function planBackfill(rows, bucketName) {
  const todo = []
  for (const { id, data } of rows) {
    const plan = core.planBankImageCopies(data, bucketName)
    if (plan.length) todo.push({ id, pictures: plan.length, row: data })
  }
  return todo
}

async function main() {
  let admin = null
  try {
    admin = await loadAdminSdk()
  } catch {
    console.error('ERROR: this script needs `npm install --save-dev firebase-admin`')
    process.exit(1)
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log('No GOOGLE_APPLICATION_CREDENTIALS — running the planner against a fixture.')
    const B = 'examsprepzambia.firebasestorage.app'
    const u = (p) => `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(p)}?alt=media&token=t`
    const todo = planBackfill([
      { id: 'shared', data: { data: JSON.stringify({ imageUrl: u('assessment-images/t/a.png') }) } },
      { id: 'owned', data: { data: JSON.stringify({ imageUrl: u('question-bank-images/owned/1-a.png') }) } },
      { id: 'none', data: { data: JSON.stringify({ text: 'no picture' }) } },
    ], B)
    console.log(`Would move pictures for: ${todo.map((t) => t.id).join(', ') || '(none)'}`)
    return
  }
  // admin 14 has no default bucket: name it, or `bucket()` throws.
  admin.initializeApp({
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'examsprepzambia.firebasestorage.app',
  })
  const db = admin.getFirestore()
  const bucket = admin.getStorage().bucket()
  const snap = await db.collection('questionBank').get()
  const rows = snap.docs.slice(0, LIMIT).map((d) => ({ id: d.id, data: d.data() }))
  const todo = planBackfill(rows, bucket.name)
  const pictures = todo.reduce((n, t) => n + t.pictures, 0)
  console.log(`Inspected ${rows.length} bank row(s).`)
  console.log(`${todo.length} row(s) show ${pictures} picture(s) they do not own yet.`)
  if (!todo.length) return
  if (!LIVE) {
    console.log('\n── DRY RUN — nothing was written. Re-run with --live to apply. ──')
    return
  }
  const ok = ASSUME_YES || await confirmByTyping(
    `About to copy ${pictures} picture(s) into question-bank-images/ for ${todo.length} row(s). `
    + 'Original files and question text are untouched.',
    'OWN',
  )
  if (!ok) {
    console.log('\nAborted — nothing was written.')
    process.exitCode = 1
    return
  }
  let moved = 0; let copied = 0; let unchanged = 0; let failed = 0
  for (const t of todo) {
    try {
      const res = await takeBankImageOwnership({ db, bucket, bankId: t.id, row: t.row })
      if (res.rewritten) { moved++; copied += res.copied } else unchanged++
    } catch (err) {
      failed++
      console.warn(`  ${t.id}: ${err && err.message}`)
    }
  }
  console.log(`\nDone. ${moved} row(s) now own ${copied} picture(s).`)
  if (unchanged) console.log(`${unchanged} row(s) unchanged — their original file is already gone, or the row changed meanwhile.`)
  if (failed) {
    console.log(`${failed} row(s) failed — re-run to retry them.`)
    process.exitCode = 1
  }
}

if (isDirectRun(import.meta.url)) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
