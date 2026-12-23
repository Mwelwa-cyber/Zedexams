#!/usr/bin/env node
/**
 * scripts/report-blanked-documents.mjs
 *
 * READ-ONLY. Lists the quizzes and classes whose details were wiped when one
 * field was saved (see functions/shared/blankedDocs for the bug and the rules). It has
 * no --live mode and writes nothing to Firestore.
 *
 * An admin can run the same check without a key: /admin/wiped-data.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   npm run report:blanked                     # summary and the first rows
 *   npm run report:blanked -- --csv=blanked.csv   # every row, as a file
 *
 *   --only=quizzes | --only=classes   check one kind
 *
 * The CSV holds quiz and class names and account ids, never a learner's name.
 * Keep it out of the repository, which is public.
 *
 * "Last written" is the last time ANYTHING changed the document, so the wipe
 * happened on or before it. A backup from after the wipe holds the wiped copy.
 *
 * What it cannot see, because nothing is left to compare with:
 *   - a quiz opened and saved in the Quiz Editor after the wipe, unless it was
 *     left with a blank passage, which is listed as "possible";
 *   - an empty class whose details were wiped, unless every detail is empty,
 *     which is listed as "possible";
 *   - an archived class, or a learner who had left, that was set back to active.
 *
 * Exits 1 if anything could not be read, so a part-checked run never looks clean.
 */
import { writeFile } from 'node:fs/promises'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { isDirectRun } from './lib/isDirectRun.mjs'
import { KINDS, scanKind, toCsv } from '../functions/shared/blankedDocs/blankedDocs.js'

const SHOWN = 20

function printScan({ kindName, checked, reads, rows, unread }) {
  const { levels } = KINDS[kindName]
  console.log(`\n## ${kindName}: ${checked} checked, ${reads} documents read`)
  for (const [level, label] of Object.entries(levels)) {
    const hits = rows.filter((r) => r.result === level)
    console.log(`\n${label}: ${hits.length}`)
    for (const r of hits.slice(0, SHOWN)) {
      console.log(`  ${r.id}  "${r.name || 'no name'}"  grade ${r.grade ?? '?'}  last written ${r.lastWritten}\n      ${r.whatWasLost}`)
    }
    if (hits.length > SHOWN) console.log(`  … ${hits.length - SHOWN} more, all in the --csv file`)
  }
  if (unread.length) {
    console.log(`\nCOULD NOT BE CHECKED: ${unread.length}`)
    for (const u of unread.slice(0, SHOWN)) console.log(`  ${u.id}  ${u.reason}`)
  }
}

async function main() {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
  const only = arg('only')
  if (only !== undefined && !Object.hasOwn(KINDS, only)) {
    console.error(`--only must be quizzes or classes, not "${only}".`)
    process.exit(2)
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('Nothing was checked. Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service-account JSON file first.')
    process.exit(2)
  }
  const admin = await loadAdminSdk()
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || 'examsprepzambia'
  admin.initializeApp({ projectId })
  const db = admin.getFirestore()

  console.log(`# Blanked documents, ${projectId}. Read-only: nothing is changed.`)
  const scans = []
  for (const kindName of only ? [only] : Object.keys(KINDS)) {
    const scan = await scanKind(db, kindName)
    printScan(scan)
    scans.push(scan)
  }

  const csv = arg('csv')
  if (csv) {
    await writeFile(csv, toCsv(scans.flatMap((s) => s.rows)))
    console.log(`\nEvery row is in ${csv}. It holds account ids and class names: do not commit it.`)
  }
  if (scans.some((s) => s.unread.length)) {
    console.log('\nThis run is NOT complete: some documents could not be read.')
    process.exitCode = 1
  }
}

if (isDirectRun(import.meta.url)) {
  main().catch((err) => {
    console.error('The check stopped early, so its result is not complete:', err?.message || err)
    process.exit(1)
  })
}
