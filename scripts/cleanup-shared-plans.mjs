#!/usr/bin/env node
/**
 * scripts/cleanup-shared-plans.mjs
 *
 * One-off: clean the lesson plan templates that were copied into the Template
 * Bank before 2026-12-24.
 *
 * Other teachers can read a template (`lessonPlanTemplates`). The copy used to
 * lose only its header, so remedial notes, evaluations, names and phone numbers
 * a teacher typed into a plan went with it. New copies are cleaned as they are
 * made; this does the older ones, with the SAME rules (`cleanTemplateRecord`,
 * over functions/teacherTools/templatePrivacyCore.js).
 *
 * To know which names to look for, it reads the plans each template came from,
 * and their teachers' accounts and school profiles. It never writes to them:
 * only `lessonPlanTemplates` (and the backup) is written.
 *
 * A template whose topic itself names the teacher or school cannot be filed any
 * more and is deleted. A template that came from a plan or an account that is
 * gone is still cleaned (private parts, emails, phone numbers), but the
 * teacher's name cannot be looked for: those are counted, and
 * --remove-unchecked deletes them instead.
 *
 * It also marks which templates each teacher is part of, so that turning
 * sharing off later finds the copy of a plan they have deleted since.
 *
 *   DRY RUN (default)   No writes; lists the templates and the fields that
 *                       would change. Never prints the text itself.
 *   LIVE  (--live)      Asks you to type PLANS, then writes. The old copy of
 *                       each changed template goes to
 *                       backups/shared_plans/docs/<template>_<run> first. That
 *                       backup holds the private text: delete it when you are
 *                       happy with the result.
 * Flags: --yes (skip the typed confirmation), --remove-unchecked.
 *
 * Needs GOOGLE_APPLICATION_CREDENTIALS. Without it, it runs on a sample.
 *
 *   npm run cleanup:shared-plans:dry
 *   npm run cleanup:shared-plans:live
 */
import { createRequire } from 'node:module'
import process from 'node:process'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { confirmByTyping } from './lib/confirmPrompt.mjs'
import { isDirectRun } from './lib/isDirectRun.mjs'

const require = createRequire(import.meta.url)
const { cleanTemplateRecord } = require('../functions/teacherTools/lessonPlanTemplateBank.js')
const {
  TEMPLATES_COLLECTION, contributorKey, readOwner, readPlanIdentity,
} = require('../functions/teacherTools/templateSharing.js')

const LIVE = process.argv.includes('--live')
const ASSUME_YES = process.argv.includes('--yes')
const REMOVE_UNCHECKED = process.argv.includes('--remove-unchecked')

const list = (v) => (Array.isArray(v) ? v : [])

/**
 * What to do with one template. Pure; exported for the test.
 *
 * @param {object} template the stored record
 * @param {Map<string, {uid: string, identity: object}>} sources by plan id. A
 *   plan missing from the map could not be checked.
 * @returns {{action: 'keep'|'clean'|'link'|'delete', patch: object, unchecked: boolean}}
 */
export function planSharedPlan(template, sources, { removeUnchecked = false } = {}) {
  const ids = list(template.sourceGenerationIds)
  const history = list(template.revisionHistory)
  const known = ids.filter((id) => sources.has(id))
  // Whose words may be in it: the plans written into it, or every plan it came
  // from when its history no longer reaches the first one.
  const wholeHistory = history.some((e) => e.version === 1 || e.start === true)
  const writers = wholeHistory ? history.map((e) => e.sourceGenerationId).filter(Boolean) : ids
  const unchecked = !writers.length || writers.some((id) => !sources.has(id))
  if (unchecked && removeUnchecked) return { action: 'delete', patch: {}, unchecked }

  const patch = cleanTemplateRecord(template, known.map((id) => sources.get(id).identity)) || {}
  if (patch.topic === '') return { action: 'delete', patch: {}, unchecked }
  const action = Object.keys(patch).length ? 'clean' : 'keep'

  const keys = [...new Set([
    ...list(template.contributorKeys), ...known.map((id) => contributorKey(sources.get(id).uid)),
  ])]
  if (keys.length !== list(template.contributorKeys).length) patch.contributorKeys = keys
  if (history.some((e) => !e.contributorKey && sources.has(e.sourceGenerationId))) {
    patch.revisionHistory = history.map((e) => (
      e.contributorKey || !sources.has(e.sourceGenerationId)
        ? e : { ...e, contributorKey: contributorKey(sources.get(e.sourceGenerationId).uid) }))
  }
  return { action: action === 'keep' && Object.keys(patch).length ? 'link' : action, patch, unchecked }
}

/** Read each plan the templates came from, and the names on its account. */
async function loadSources(db, templates) {
  const sources = new Map()
  const owners = new Map()
  const ids = [...new Set(templates.flatMap((t) => list(t.data.sourceGenerationIds)))]
  for (let i = 0; i < ids.length; i += 20) {
    await Promise.all(ids.slice(i, i + 20).map(async (id) => {
      const snap = await db.doc(`aiGenerations/${id}`).get()
      const gen = snap.exists ? snap.data() : null
      if (!gen?.ownerUid) return
      const uid = gen.ownerUid
      if (!owners.has(uid)) owners.set(uid, readOwner(db, uid))
      const profile = await owners.get(uid)
      if (!profile) return
      sources.set(id, { uid, identity: await readPlanIdentity(db, uid, profile, gen) })
    }))
  }
  return sources
}

/** Decide again on what is stored now, back it up, then write. */
async function writeOne(admin, db, ref, sources, run) {
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return 'gone'
    const data = snap.data()
    // Joined by a plan that was not read: leave it for the next run.
    const added = list(data.sourceGenerationIds).some((id) => !sources.asked.has(id))
    if (added) return 'changed'
    const { action, patch } = planSharedPlan(data, sources.known, { removeUnchecked: REMOVE_UNCHECKED })
    if (action === 'keep') return action
    if (action !== 'link') {
      tx.set(db.collection('backups').doc('shared_plans').collection('docs').doc(`${ref.id}_${run}`), {
        templateId: ref.id, action, original: data, at: admin.FieldValue.serverTimestamp(),
      })
    }
    if (action === 'delete') tx.delete(ref)
    else {
      tx.update(ref, {
        ...patch,
        // A copy being written by the app at this moment must read it again.
        ...(action === 'clean' ? { version: (Number(data.version) || 1) + 1 } : {}),
      })
    }
    return action
  })
  if (result === 'delete') await db.recursiveDelete(ref)
  return result
}

function runSample() {
  console.log('No GOOGLE_APPLICATION_CREDENTIALS — running on a sample.')
  const template = {
    topic: 'Fractions', title: 'Fractions', sourceGenerationIds: ['a'],
    revisionHistory: [{ version: 1, sourceGenerationId: 'a' }],
    content: { lessonGoal: 'Name fractions. Call Mr Banda on 0977000000.', remedialWork: 'Private' },
  }
  const { action, patch } = planSharedPlan(template, new Map([
    ['a', { uid: 'u', identity: { teacherNames: ['Mr Banda'], schoolNames: [] } }],
  ]))
  console.log(`${action}: ${JSON.stringify(patch.content)}`)
  console.log('(expected: clean: {"header":{},"lessonGoal":"Name fractions."})')
}

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIRESTORE_EMULATOR_HOST) {
    runSample()
    return
  }
  const admin = await loadAdminSdk()
  if (!admin.getApps().length) admin.initializeApp()
  const db = admin.getFirestore()

  const snap = await db.collection(TEMPLATES_COLLECTION).get()
  const templates = snap.docs.map((d) => ({ ref: d.ref, data: d.data() }))
  const known = await loadSources(db, templates)
  const asked = new Set(templates.flatMap((t) => list(t.data.sourceGenerationIds)))
  const options = { removeUnchecked: REMOVE_UNCHECKED }
  const rows = templates.map((t) => ({ ...t, ...planSharedPlan(t.data, known, options) }))

  const of = (action) => rows.filter((r) => r.action === action)
  console.log(`${rows.length} template(s) read, from ${asked.size} plan(s); ${known.size} plan(s) could be checked.\n`)
  for (const r of [...of('clean'), ...of('delete')]) {
    console.log(`  ${r.action.toUpperCase().padEnd(6)} ${r.ref.id}  ${r.action === 'clean' ? Object.keys(r.patch).join(', ') : ''}`)
  }
  console.log(`\n${of('clean').length} to clean, ${of('delete').length} to delete, `
    + `${of('link').length} to mark with who shared them, ${of('keep').length} fine as they are.`)
  const unchecked = rows.filter((r) => r.unchecked && r.action !== 'delete').length
  if (unchecked) {
    console.log(`${unchecked} came from a plan or account that is gone, so the teacher's name could not be looked for. `
      + 'Add --remove-unchecked to delete those instead.')
  }

  const todo = rows.filter((r) => r.action !== 'keep')
  if (!todo.length) return
  if (!LIVE) {
    console.log('\n── DRY RUN — nothing was written. Run with --live to change them. ──')
    return
  }
  const ok = ASSUME_YES || await confirmByTyping(
    `Change ${todo.length} shared template(s)? A copy of each cleaned or deleted one goes to backups/shared_plans first. `
    + "Teachers' own plans are not touched.", 'PLANS',
  )
  if (!ok) {
    console.log('\nCancelled — nothing was written.')
    process.exitCode = 1
    return
  }
  const run = Date.now()
  const done = {}
  let failed = 0
  for (const row of todo) {
    try {
      const result = await writeOne(admin, db, row.ref, { known, asked }, run)
      done[result] = (done[result] || 0) + 1
    } catch (err) {
      failed += 1
      console.warn(`  could not change ${row.ref.id}: ${err?.message || err}`)
    }
  }
  console.log(`\nDone. ${done.clean || 0} cleaned, ${done.delete || 0} deleted, ${done.link || 0} marked.`)
  if ((done.clean || 0) + (done.delete || 0)) {
    console.log('The old copies are in backups/shared_plans/docs. They hold the private text: delete them when you are happy with the result.')
  }
  if (failed || done.changed) {
    console.log(`${failed + (done.changed || 0)} left as they were. Run this again for them.`)
    process.exitCode = 1
  }
}

if (isDirectRun(import.meta.url)) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
