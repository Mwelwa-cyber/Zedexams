#!/usr/bin/env node
/**
 * scripts/report-blanked-documents.mjs
 *
 * READ-ONLY. Lists the quizzes and classes whose details were wiped when one
 * field was saved (see lib/blankedDocs.mjs for the bug and the rules). It has
 * no --live mode and writes nothing to Firestore.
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
 *   - a quiz opened and saved in the Quiz Editor after the wipe (its questions
 *     may have been saved again without their passage);
 *   - an empty class whose details were wiped, unless every detail is empty,
 *     which is listed as "possible";
 *   - an archived class, or a learner who had left, that was set back to active.
 *
 * Exits 1 if anything could not be read, so a part-checked run never looks clean.
 */
import { writeFile } from 'node:fs/promises'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { isDirectRun } from './lib/isDirectRun.mjs'
import { quizNeedsQuestions, judgeQuiz, judgeClass, toCsv } from './lib/blankedDocs.mjs'

const PAGE_SIZE = 300
const LANES = 10
const SHOWN = 20

/** Page on `__name__` with no filter, so no index is needed. */
async function* pagesOf(db, collection) {
  let cursor = null
  for (;;) {
    let q = db.collection(collection).orderBy('__name__').limit(PAGE_SIZE)
    if (cursor) q = q.startAfter(cursor)
    const snap = await q.get()
    if (snap.empty) return
    yield snap.docs
    if (snap.docs.length < PAGE_SIZE) return
    cursor = snap.docs.at(-1)
  }
}

const day = (t) => (t ? t.toDate().toISOString().slice(0, 10) : '')
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function describeQuiz(v) {
  const out = []
  if (v.lostPassages) out.push(`${plural(v.lostPassages, 'passage')} missing`)
  if (v.lostParts) out.push(`${plural(v.lostParts, 'Part')} missing`)
  if (v.countReset) out.push(`count says 0, has ${plural(v.questionCount, 'question')} worth ${plural(v.totalMarks, 'mark')}`)
  if (v.empty.length) out.push(`${v.empty.join(' and ')} empty (may never have been set)`)
  if (v.draft) out.push('is a draft now')
  return out.join('; ')
}

function describeClass(v) {
  const out = []
  if (v.detailsGone) out.push('school, stream, class teacher and curriculum empty')
  if (v.countReset) out.push(`count says 0, has ${plural(v.learnerCount, 'active learner')}`)
  if (v.resetLearners) {
    const missing = Object.entries(v.missing).map(([f, n]) => `${f} ${n}`).join(', ')
    out.push(`${v.resetLearners} of ${plural(v.learners, 'learner')} reset${missing ? ` (now empty: ${missing})` : ''}`)
  }
  return out.join('; ')
}

const KINDS = {
  quizzes: {
    child: 'questions',
    fields: ['passageId', 'partId', 'marks'],
    needsChildren: quizNeedsQuestions,
    judge: judgeQuiz,
    describe: describeQuiz,
    row: (d) => ({ type: 'quiz', name: d.title, owner: d.createdBy }),
    levels: {
      content: 'Passages or Parts lost (needs a backup)',
      counts: 'Only the totals are wrong (can be worked out again)',
    },
  },
  classes: {
    child: 'roster',
    fields: ['status', 'order', 'learnerId', 'admissionNumber', 'gender', 'dateOfBirth', 'parentPhone', 'admissionDate', 'previousSchool'],
    collection: 'classRegisters',
    needsChildren: () => true,
    judge: judgeClass,
    describe: describeClass,
    row: (d) => ({ type: 'class', name: d.className, owner: d.teacherUid }),
    levels: {
      blanked: 'Class details lost (needs a backup or the teacher)',
      learners: "Learners' details reset (needs a backup or the teacher)",
      possible: 'Possible: every detail is empty, but nothing proves it was filled in',
      counts: 'Only the learner count is wrong (can be worked out again)',
    },
  },
}

/** Reads one kind and judges every document. Never writes. */
export async function scanKind(db, kindName) {
  const kind = KINDS[kindName]
  const rows = []
  const unread = []
  let checked = 0
  let reads = 0
  for await (const docs of pagesOf(db, kind.collection || kindName)) {
    reads += docs.length
    checked += docs.length
    const queue = docs.filter((d) => kind.needsChildren(d.data()))
    await Promise.all(Array.from({ length: LANES }, async () => {
      while (queue.length) {
        const doc = queue.shift()
        const data = doc.data()
        let children
        try {
          children = await doc.ref.collection(kind.child).select(...kind.fields).get()
        } catch (err) {
          unread.push({ id: doc.id, reason: err?.message || String(err) })
          continue
        }
        reads += Math.max(1, children.size)
        const verdict = kind.judge(data, children.docs.map((c) => c.data()))
        if (!verdict) continue
        rows.push({
          ...kind.row(data),
          result: verdict.level,
          id: doc.id,
          grade: data.grade,
          created: day(doc.createTime),
          lastWritten: day(doc.updateTime),
          whatWasLost: kind.describe(verdict),
        })
      }
    }))
  }
  const order = Object.keys(kind.levels)
  rows.sort((a, b) => order.indexOf(a.result) - order.indexOf(b.result)
    || b.lastWritten.localeCompare(a.lastWritten) || a.id.localeCompare(b.id))
  return { kindName, checked, reads, rows, unread }
}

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
