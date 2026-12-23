#!/usr/bin/env node
/**
 * scripts/cleanup-odd-notes.mjs
 *
 * Learner redesign step 8: the Notes tab lists ONLY reader-format notes
 * (noteFormat 'study' whose blocks carry an interactive reader block).
 * Every other published learner note — legacy study, rich_text, visual,
 * file — is an "odd note": already hidden from the hub and shown a
 * retirement card if reached by link. This script retires them at the
 * data level too, so admin lists and counts agree with the learner
 * surface.
 *
 * ── Two modes ─────────────────────────────────────────────────────────
 *
 *   DRY RUN  (default)            Reads only. Lists candidates. No writes.
 *   LIVE     (--live --unpublish) Asks you to type RETIRE (--yes answers
 *                                 for you), backs up each candidate's title,
 *                                 format and publish fields to
 *                                 backups/odd_notes/notes/<id>, then
 *                                 unpublishes it exactly as Notes Studio
 *                                 does. Nothing is deleted —
 *                                 the docs stay for the regeneration
 *                                 pipeline to rebuild subject by subject.
 *
 *   Run --live alone (without --unpublish) to verify backups land
 *   cleanly without changing anything.
 *
 * ── Prerequisites for LIVE mode ───────────────────────────────────────
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *
 *   node scripts/cleanup-odd-notes.mjs                       # dry run
 *   node scripts/cleanup-odd-notes.mjs --live                # backups only
 *   node scripts/cleanup-odd-notes.mjs --live --unpublish    # retire
 */

import { readFileSync } from 'node:fs'
import { confirmByTyping } from './lib/confirmPrompt.mjs'
import { PUBLISHED_FIELD, isOddNote, publishStateOf, unpublishPatch } from './lib/oddNotes.mjs'

const args = new Set(process.argv.slice(2))
const LIVE = args.has('--live')
const UNPUBLISH = args.has('--unpublish')
const ASSUME_YES = args.has('--yes')

async function main() {
  console.log('▶ cleanup-odd-notes')
  console.log(`  mode: ${LIVE ? (UNPUBLISH ? 'LIVE + UNPUBLISH' : 'LIVE (backup only)') : 'DRY RUN (read-only)'}`)
  console.log('')

  const { initializeApp, applicationDefault, cert } = await import('firebase-admin/app')
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore')

  const credsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (credsPath) {
    initializeApp({ credential: cert(JSON.parse(readFileSync(credsPath, 'utf8'))) })
  } else {
    initializeApp({ credential: applicationDefault() })
  }

  const db = getFirestore()
  const snap = await db.collection('lessons').where(PUBLISHED_FIELD, '==', true).get()
  console.log(`  scanned ${snap.size} published docs in lessons/`)
  console.log('')

  const candidates = []
  snap.forEach((doc) => {
    const data = doc.data()
    // Slide and PowerPoint lessons are the /lessons surface, not notes.
    if (!isOddNote(data)) return
    candidates.push({
      id: doc.id,
      title: data.title || '(untitled)',
      subject: data.subject || '—',
      grade: data.grade ?? '—',
      noteFormat: data.noteFormat || '(none)',
      publishState: publishStateOf(data),
    })
  })

  if (candidates.length === 0) {
    console.log('✓ No odd notes — every published note is reader-format.')
    return
  }

  console.log(`  ${candidates.length} odd note(s):`)
  for (const c of candidates) {
    console.log(`   · ${c.id}  [${c.noteFormat}]  G${c.grade} ${c.subject} — ${c.title}`)
  }
  console.log('')

  if (!LIVE) {
    console.log('Dry run only. Re-run with --live to back up, --live --unpublish to retire.')
    return
  }

  if (UNPUBLISH && !ASSUME_YES && !(await confirmByTyping(
    `About to unpublish ${candidates.length} note(s) learners can still open by link.`, 'RETIRE',
  ))) {
    console.log('Nothing changed.')
    return
  }

  for (const c of candidates) {
    await db.collection('backups').doc('odd_notes').collection('notes').doc(c.id).set({
      ...c,
      retiredAt: new Date().toISOString(),
      restoredBy: 'write publishState back onto lessons/' + c.id,
    })
    if (UNPUBLISH) {
      await db.collection('lessons').doc(c.id).update(unpublishPatch(FieldValue.serverTimestamp()))
      console.log(`  retired ${c.id}`)
    } else {
      console.log(`  backed up ${c.id} (not unpublished — pass --unpublish)`)
    }
  }
  console.log('')
  console.log(`✓ ${UNPUBLISH ? 'Retired' : 'Backed up'} ${candidates.length} note(s).`)
}

main().catch((err) => {
  console.error('✗ cleanup-odd-notes failed:', err)
  process.exitCode = 1
})
