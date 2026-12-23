#!/usr/bin/env node
/**
 * scripts/repair-kb-text.mjs
 *
 * Repair the garbled characters left in the CBC knowledge base by syllabus
 * PDFs whose font stores ligatures and punctuation under accented capitals:
 *
 *   "diÛerent places (School Î pupils … priestÈ)"  →  "different places (School – pupils … priest…)"
 *   "police station?Ó ÒWhere can I Ünd a hospital?" →  "police station?” “Where can I find a hospital?"
 *
 * Found in the 2026-12-20 weekly CBC audit (Grade 3 English, 3.1 Conversation).
 * The app's own copy of the syllabus (public/syllabi/curriculum-data.json) is
 * clean; only the Firestore copy, read in from a PDF, is garbled — and that is
 * the copy the lesson-plan / test generators and the audit read.
 *
 * The repair rules are functions/teacherTools/extractedTextRepair.js, the same
 * ones the PDF upload now applies before it saves, so a document fixed here
 * stays fixed when the syllabus is uploaded again.
 *
 * ── What it touches ───────────────────────────────────────────────────
 *
 *   cbcKnowledgeBase/{version}/topics/{topicId}
 *   cbcKnowledgeBase/{version}/topics/{topicId}/lessons/{moduleId}
 *
 * Every string in each document (nested arrays and maps included) is passed
 * through the repair; a document is written only if something changed, and
 * only the changed top-level fields are written. A real capital such as "ÎLE"
 * in a French syllabus is left alone.
 *
 * ── Two modes ─────────────────────────────────────────────────────────
 *
 *   DRY RUN (default)   No writes. Prints every document and the first
 *                       before → after of each changed field.
 *   LIVE  (--live)      Same list, then asks you to type REPAIR. Each
 *                       document is copied to Firestore
 *                       backups/kb_text_repair/docs/<id> before it is written,
 *                       and cbcKnowledgeBase/_meta.cacheBust is bumped so
 *                       running functions drop their cached topics.
 *
 * ── Flags ─────────────────────────────────────────────────────────────
 *
 *   --version=<id>   KB version to scan. Default: the active one
 *                    (cbcKnowledgeBase/_meta.version).
 *   --grade=G3       Only topics for this grade.
 *   --subject=english  Only topics for this subject key.
 *   --yes            Skip the typed confirmation (that flag IS the confirmation).
 *
 * ── Usage ─────────────────────────────────────────────────────────────
 *
 *   npm run repair:kb-text:dry -- --grade=G3 --subject=english
 *   npm run repair:kb-text:live -- --grade=G3 --subject=english
 *
 * Requires GOOGLE_APPLICATION_CREDENTIALS. Without it the script runs the
 * rules against the outcomes from the audit report instead.
 */

import { createRequire } from 'node:module'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { confirmByTyping } from './lib/confirmPrompt.mjs'
import { isDirectRun } from './lib/isDirectRun.mjs'

const require = createRequire(import.meta.url)
const { repairExtractedText } = require('../functions/teacherTools/extractedTextRepair.js')

const LIVE = process.argv.includes('--live')
const ASSUME_YES = process.argv.includes('--yes')
const arg = (name) => {
  const found = process.argv.find(a => a.startsWith(`--${name}=`))
  return found ? found.split('=').slice(1).join('=') : null
}
const VERSION_ARG = arg('version')
const GRADE = arg('grade')
const SUBJECT = arg('subject')
const BATCH_SIZE = 200

/** Repair every string inside a Firestore value. Returns the same reference when nothing changed. */
export function repairValue(value) {
  if (typeof value === 'string') return repairExtractedText(value)
  if (Array.isArray(value)) {
    let changed = false
    const out = value.map((v) => {
      const r = repairValue(v)
      if (r !== v) changed = true
      return r
    })
    return changed ? out : value
  }
  // Plain maps only: Timestamps, FieldValues and references pass through.
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    let changed = false
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      const r = repairValue(v)
      if (r !== v) changed = true
      out[k] = r
    }
    return changed ? out : value
  }
  return value
}

/** The top-level fields of one document that the repair changes, as {field: newValue}. */
export function planDocRepair(data = {}) {
  const update = {}
  for (const [field, value] of Object.entries(data)) {
    const repaired = repairValue(value)
    if (repaired !== value) update[field] = repaired
  }
  return update
}

function firstDiff(before, after) {
  const a = JSON.stringify(before)
  const b = JSON.stringify(after)
  let i = 0
  while (i < a.length && a[i] === b[i]) i += 1
  const start = Math.max(0, i - 30)
  return { from: a.slice(start, i + 50), to: b.slice(start, i + 50) }
}

function topicInScope(data) {
  if (GRADE && String(data.grade || '').toUpperCase() !== GRADE.toUpperCase()) return false
  if (SUBJECT && String(data.subject || '').toLowerCase() !== SUBJECT.toLowerCase()) return false
  return true
}

async function loadAdmin() {
  let admin
  try {
    admin = await loadAdminSdk()
  } catch {
    console.error('ERROR: this script needs `npm install --save-dev firebase-admin`')
    process.exit(1)
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) return null
  admin.initializeApp()
  return admin
}

async function runAgainstFirestore(admin) {
  const db = admin.getFirestore()
  let version = VERSION_ARG
  if (!version) {
    const meta = await db.doc('cbcKnowledgeBase/_meta').get()
    version = meta.exists && typeof meta.data().version === 'string' ? meta.data().version : null
    if (!version) {
      console.error('No active version in cbcKnowledgeBase/_meta — pass --version=<id>.')
      process.exitCode = 1
      return
    }
  }
  console.log(`Scanning cbcKnowledgeBase/${version}`
    + `${GRADE ? ` · grade ${GRADE}` : ''}${SUBJECT ? ` · subject ${SUBJECT}` : ''}\n`)

  const topics = await db.collection('cbcKnowledgeBase').doc(version).collection('topics').get()
  const plans = []
  let scanned = 0
  for (const topic of topics.docs) {
    const data = topic.data() || {}
    if (!topicInScope(data)) continue
    scanned += 1
    const update = planDocRepair(data)
    if (Object.keys(update).length) plans.push({ ref: topic.ref, data, update })
    const lessons = await topic.ref.collection('lessons').get()
    for (const lesson of lessons.docs) {
      scanned += 1
      const lData = lesson.data() || {}
      const lUpdate = planDocRepair(lData)
      if (Object.keys(lUpdate).length) plans.push({ ref: lesson.ref, data: lData, update: lUpdate })
    }
  }

  for (const plan of plans) {
    console.log(`  REPAIR  ${plan.ref.path}`)
    for (const field of Object.keys(plan.update)) {
      const { from, to } = firstDiff(plan.data[field], plan.update[field])
      console.log(`      ${field}\n        from: …${from}…\n          to: …${to}…`)
    }
  }
  console.log(`\n${scanned} document${scanned === 1 ? '' : 's'} scanned, `
    + `${plans.length} to repair.`)

  if (!plans.length) return
  if (!LIVE) {
    console.log('\n── DRY RUN — nothing was written. Re-run with --live to repair. ──')
    return
  }
  const ok = ASSUME_YES || await confirmByTyping(
    `About to rewrite ${plans.length} knowledge-base document${plans.length === 1 ? '' : 's'} listed above. `
    + 'A copy of each is written to backups/kb_text_repair first.',
    'REPAIR',
  )
  if (!ok) {
    console.log('\nAborted — nothing was written.')
    process.exitCode = 1
    return
  }

  const backupRoot = db.collection('backups').doc('kb_text_repair').collection('docs')
  let batch = db.batch()
  let ops = 0
  for (const plan of plans) {
    batch.set(backupRoot.doc(plan.ref.path.replace(/\//g, '__')), {
      path: plan.ref.path,
      data: plan.data,
      backedUpAt: admin.FieldValue.serverTimestamp(),
    })
    batch.update(plan.ref, plan.update)
    ops += 2
    if (ops >= BATCH_SIZE) { await batch.commit(); batch = db.batch(); ops = 0 }
  }
  if (ops > 0) await batch.commit()
  await db.doc('cbcKnowledgeBase/_meta').set(
    { cacheBust: admin.FieldValue.increment(1) }, { merge: true },
  )
  console.log(`\nRepaired ${plans.length} document${plans.length === 1 ? '' : 's'}. `
    + 'Backups are in backups/kb_text_repair/docs.')
}

function runFixtureDemo() {
  console.log('No GOOGLE_APPLICATION_CREDENTIALS — running the rules against the audit report\'s outcomes.')
  console.log('Set it to a service-account JSON path to scan the real knowledge base.\n')
  const fixture = {
    grade: 'G3',
    subject: 'english',
    topic: '3.1 Conversation',
    outcomes: [
      'language to discuss places in the community diÛerent places in the community (School Î pupils, teachers. Hospital Î doctors, nurses, patients. Church Î elders, pastors, members, priestÈ)',
      'how do I get to the police station?Ó ÒWhere can I Ünd a hospital? Thank- you) road then turn left/right.)',
      'giving and following simple instructions (Ûrst, second, add, stir, next, then, get, putÈ)',
    ],
  }
  const update = planDocRepair(fixture)
  for (const [i, before] of fixture.outcomes.entries()) {
    console.log(`  before: ${before}\n   after: ${update.outcomes[i]}\n`)
  }
}

const invokedAsScript = isDirectRun(import.meta.url)

if (invokedAsScript) {
  const admin = await loadAdmin()
  if (admin) await runAgainstFirestore(admin)
  else runFixtureDemo()
}
