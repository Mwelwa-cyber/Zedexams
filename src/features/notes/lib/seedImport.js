// src/features/notes/lib/seedImport.js
//
// One-click admin seeder: creates the Grade-7 study notes (Integrated Science +
// Social Studies) from the committed bundle (seed/grade7Seed.json), creates +
// publishes each note's practice quiz where one exists, and links them.
// Idempotent per note via seedKey. Each note carries its own subject/grade.
//
// The same button also brings in the Grade 4 new-curriculum notes
// (seed/grade4Seed.json, TEACHER_ONLY_NOTE_GRADES in config/curriculum.js).
// They are for teachers only: the notes are published so the teacher Notes &
// Guides page can list them (no learner screen lists Grade 4), and their end
// quizzes get no quizType, so they stay out of the learner quiz library. They
// are a bundle of their own so the Grade 7 bundle and its pinned counts stay
// as they are; the two are walked as one list, Grade 7 first.
//
// Reuses the app's gated write paths:
//   - questions: standalone item → CSV row → rowToQuestion (same as /admin/import/csv)
//   - quiz doc:  createQuiz (quizWriteSchema-validated), published directly (admin)
//   - notes:     createNote (noteFormat 'study') + publishNote
// Quiz/diagram images resolve to /notes/<file> (committed in public/notes/);
// note pictures are stored as the full site address of that file.

import grade7Seed from '../seed/grade7Seed.json'
import grade4Seed from '../seed/grade4Seed.json'
import { rowToQuestion } from '../../../utils/csvQuizImport'
import { isReaderNote } from '../reader/readerCore'
import { SITE_ORIGIN } from '../../../utils/runtime'
import { withWebNotePictures } from './noteImageCore'
import { NOTE_READINGS, webReadingFor } from '../reader/noteReadings'
import { isTeacherOnlyNoteGrade } from '../../../config/curriculum'
import { fingerprintText } from './seedSyncCore'

/**
 * Only the new interactive notes are imported.
 *
 * The bundle still carries the first, flat versions of most notes. Those
 * were taken offline on purpose (`cleanup:odd-notes`), and the learner hub
 * lists reader-format notes only. The importer used to walk every bundle
 * note and PUBLISH any it found unpublished, so one click put every
 * retired note back online. A flat note is now left exactly as it is —
 * not created, not updated, not published — and its entry in the bundle
 * is kept only as the source the regeneration rewrites from. A note joins
 * the import the day it is rewritten in the reader format.
 */
const importable = (note) => isReaderNote(note?.blocks)

/** An admin took this note off, so it stays off. `unpublishedAt` is stamped by
 *  every unpublish button; a note with a `publishedAt` was live once, which
 *  covers the ones taken off before that stamp existed. A note an import made
 *  but died before publishing has neither, and is still published. */
const takenOffByAdmin = (note) => !!note && note.isPublished !== true && !!(note.unpublishedAt || note.publishedAt)

/** An admin turned this quiz off, so it stays off. Import-made quizzes are
 *  created published, but a person is not the only thing that has turned one
 *  off. Without the `unpublishedAt` that Manage content stamps, two are ruled
 *  out: a quiz this import replaced (`replacedByQuizId`), and one the old
 *  one-field-save bug blanked, which also reset `questionCount` to 0
 *  (functions/shared/blankedDocs). Those are made again. */
const quizTakenOffByAdmin = (quiz) => !!quiz && !quiz.isPublished
  && !!(quiz.unpublishedAt || (!quiz.replacedByQuizId && quiz.questionCount > 0))

/** Every bundle the button imports, as one. Quiz banks are keyed by note
 *  title, and no two bundles share a title (test:grade4-seed checks). */
const seed = {
  notes: [...(grade7Seed.notes || []), ...(grade4Seed.notes || [])],
  quizzes: { ...grade7Seed.quizzes, ...grade4Seed.quizzes },
}

/** Fingerprint of everything the import reads. It changes whenever a merged
 *  change touches either bundle, which is what tells the auto-import
 *  (components/NotesSeedAutoSync.jsx) that the live notes are out of date. */
let fingerprintMemo = null
export function seedFingerprint() {
  // The shipped readings are part of what the import writes (each note's
  // `reading`), so a new reading re-runs the auto-import too. Raise the first
  // part to run the import once more over notes that something else changed:
  // 'repair-1' (2026-12) undoes old Android apps putting old notes back.
  if (!fingerprintMemo) fingerprintMemo = fingerprintText('repair-1' + JSON.stringify(seed) + JSON.stringify(NOTE_READINGS))
  return fingerprintMemo
}

/** Counts for the pre-import confirmation. */
export function seedSummary() {
  const notes = (seed.notes || []).filter(importable)
  const keys = new Set(notes.flatMap((n) => (n.blocks || []).filter((b) => b.type === 'quiz' && b.quizKey).map((b) => b.quizKey)))
  const banks = [...keys].filter((k) => seed.quizzes?.[k])
  const questions = banks.reduce((s, k) => s + (seed.quizzes[k]?.length || 0), 0)
  return { notes: notes.length, quizzes: banks.length, questions, oldNotes: (seed.notes || []).length - notes.length }
}

/** Standalone quiz items → gated question objects (reuses the CSV import path). */
export function buildSeedQuestions(items, topic) {
  return (items || []).map((it) => {
    const opts = Array.isArray(it.options) ? it.options : []
    const letter = 'ABCD'[it.answer] || String((Number(it.answer) || 0) + 1)
    const row = [
      'mcq', String(it.q || ''),
      String(opts[0] || ''), String(opts[1] || ''), String(opts[2] || ''), String(opts[3] || ''),
      letter, '', topic || '', '1', '', String(it.explanation || ''),
      it.image ? `/notes/${it.image}` : '',
    ]
    return rowToQuestion(row)
  }).filter((r) => r.status !== 'error').map((r) => r.question)
}

/** Create a published practice quiz for `note` from bundle bank `quizKey`.
 *  A teacher-only grade's quiz gets no quizType: published (so a teacher can
 *  open it) but outside the learner quiz library, which lists 'practice' only.
 *  Returns { quizId, count } or null when the bank yields no valid questions. */
async function createNoteQuiz(note, quizKey, { createQuiz, saveQuestions, currentUid }) {
  const questions = buildSeedQuestions(seed.quizzes[quizKey], note.title)
  if (!questions.length) return null
  const quizId = await createQuiz({
    title: `${note.title} — Practice Quiz`,
    subject: note.subject, grade: note.grade, term: '', description: '',
    passages: [], parts: [], passageCount: 0,
    totalMarks: questions.reduce((s, q) => s + (q.marks || 1), 0),
    questionCount: questions.length,
    isPublished: true, status: 'published',
    createdBy: currentUid,
    quizType: isTeacherOnlyNoteGrade(note.grade) ? null : 'practice',
    mode: 'seed_import',
  })
  await saveQuestions(quizId, questions)
  return { quizId, count: questions.length }
}

// Recursively sort object keys so two semantically-equal blocks serialise the
// same regardless of field order.
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v && typeof v === 'object') {
    return Object.keys(v).sort().reduce((o, k) => { o[k] = sortKeys(v[k]); return o }, {})
  }
  return v
}

// Content fingerprint that ignores quiz-linkage churn (quizId/quizKey/title/
// count) so a note only counts as "changed" when its actual teaching content
// (text, diagrams, tables…) differs. Quiz linking is handled separately.
function contentFingerprint(blocks) {
  return JSON.stringify((blocks || []).map((b) => (b.type === 'quiz' ? { type: 'quiz' } : sortKeys(b))))
}

/**
 * Run the import. `deps` supplies the write functions (useFirestore + notes lib)
 * and `findBySeedKey(key)` → the existing note doc `{ id, ...data }` or null.
 * `getQuizById(id)` (optional, admin-readable) is used to VERIFY a note's linked
 * quiz can be opened; if not, it is re-created from the bank, unless an admin
 * turned it off (`quizTakenOffByAdmin`), which stays off.
 *
 * Only reader-format notes are walked; old flat notes are counted in
 * `summary.old` and never touched (see `importable`).
 *
 * Per note (convergent + idempotent — safe to re-run):
 *   - new (no seedKey match)        → create note + quiz, publish        → 'created'
 *   - missing because an admin deleted it (`wasDeleted(key)`) → nothing   → 'kept'
 *   - exists, content differs (e.g. new diagrams) or its quiz was broken
 *     and got re-created                   → updateNote refreshed blocks → 'updated'
 *   - exists, content already right but the NOTE was never published, so no
 *     learner could open it                 → publishNote               → 'published'
 *   - exists, but an admin unpublished it   → nothing at all            → 'kept'
 *   - exists, identical content, but an admin unpublished its quiz        → 'kept'
 *   - exists, identical content + a healthy published quiz               → 'skipped'
 *
 * A healthy existing quiz is reused (never duplicated); a broken link is
 * repaired by creating a fresh published quiz and relinking. One an admin
 * turned off is left off and still linked, so publishing it again brings it
 * back.
 *
 * A note an admin edited in Notes Studio (`seedEditedAt`, stamped by
 * AdminNoteEditor) keeps its own blocks. Only its quiz link is still looked
 * after, and it is reported as 'kept'. A stored note whose quiz has a HIGHER
 * `quizRev` than this bundle's was written by a newer app: this bundle is old,
 * and the note is left completely alone, also 'kept'.
 *
 * `getQuizById` is called with `{ strict: true }`: a quiz that could not be
 * READ fails the note for this run. Only one confirmed missing or broken
 * is made again.
 *
 * A quiz block with a higher `quizRev` than the stored note's (the bank was
 * rewritten) gets a fresh quiz too; the old one is unpublished through
 * `updateQuiz` when given, never deleted, and counted in `summary.replaced`.
 */
export async function importGrade7Seed({
  createQuiz, saveQuestions, createNote, updateNote, publishNote, findBySeedKey, wasDeleted, getQuizById, updateQuiz, currentUid, onProgress,
}) {
  const deps = { createQuiz, saveQuestions, currentUid }
  const summary = { total: (seed.notes || []).length, created: 0, updated: 0, published: 0, skipped: 0, kept: 0, failed: 0, quizzes: 0, repaired: 0, replaced: 0, old: 0 }

  for (const note of seed.notes || []) {
    if (!importable(note)) {
      // Old flat note: no lookup, no write. See `importable` above.
      summary.old++
      continue
    }
    try {
      const existing = await findBySeedKey(note.seedKey)
      if (!existing && await wasDeleted?.(note.seedKey)) {
        summary.kept++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'kept', reason: 'deleted' })
        continue
      }

      // Desired blocks from the bundle (deep-cloned so a retry stays pristine).
      // Bundled pictures are stored as full site addresses: an Android app
      // build older than a picture does not carry it, but can still load it
      // from the site. The reader maps them back to the bundled copy where it
      // exists (lib/noteImageCore.js).
      const blocks = withWebNotePictures(JSON.parse(JSON.stringify(note.blocks || [])), SITE_ORIGIN)
      // The note's recorded reading as full site addresses, so an Android
      // app build older than the reading plays it from the site.
      const reading = webReadingFor(note.seedKey, SITE_ORIGIN)
      const quizBlock = blocks.find((b) => b.type === 'quiz')

      const revOf = (list) => {
        const rev = Array.isArray(list) ? list.find((b) => b?.type === 'quiz')?.quizRev : null
        return Number.isInteger(rev) ? rev : 0
      }
      if (existing && revOf(existing.blocks) > revOf(blocks)) {
        summary.kept++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'kept', reason: 'newer' })
        continue
      }
      // Left completely alone, quiz included: making its quiz again would put a
      // new one in the learner quiz list.
      if (takenOffByAdmin(existing)) {
        summary.kept++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'kept', reason: 'unpublished' })
        continue
      }
      const editedByAdmin = !!existing?.seedEditedAt

      // Resolve the quiz link: reuse a HEALTHY existing quiz, else (re)create it.
      let createdQuiz = false
      let quizOff = false // an admin unpublished it
      let replacedQuizId = ''
      if (quizBlock) {
        const existingQuiz = Array.isArray(existing?.blocks) ? existing.blocks.find((b) => b.type === 'quiz') : null
        const existingQuizId = existingQuiz?.quizId ? String(existingQuiz.quizId).trim() : ''

        // A link is only healthy if the quiz doc exists AND is published — an
        // orphaned or unpublished id renders as "Quiz not found" for learners.
        let healthy = false
        if (existingQuizId) {
          if (!getQuizById) { healthy = true } // no checker → trust it (back-compat)
          else { const live = await getQuizById(existingQuizId, { strict: true }); healthy = !!live?.isPublished; quizOff = quizTakenOffByAdmin(live) }
        }

        // A rewritten question bank carries a higher `quizRev` in the bundle.
        // The existing quiz still holds the old questions, so it is not
        // reused: a fresh quiz is built from the new bank and linked instead.
        const wantRev = Number.isInteger(quizBlock.quizRev) ? quizBlock.quizRev : null
        // On a note an admin edited, a quiz with no `quizRev` may be one they
        // chose themselves, so it is never taken for the old shipped one.
        const outdated = !!existingQuizId && wantRev != null && existingQuiz?.quizRev !== wantRev
          && (!editedByAdmin || Number.isInteger(existingQuiz?.quizRev))

        if (quizOff || (existingQuizId && healthy && !outdated)) {
          quizBlock.quizId = existingQuizId
          quizBlock.quizTitle = existingQuiz.quizTitle || quizBlock.quizTitle || `${note.title} — Practice Quiz`
          if (existingQuiz.questionCount != null) quizBlock.questionCount = existingQuiz.questionCount
          // Still the old questions: say so, so that a quiz published again is
          // replaced by the rewritten one.
          if (outdated) { if (existingQuiz.quizRev == null) delete quizBlock.quizRev; else quizBlock.quizRev = existingQuiz.quizRev }
        } else if (editedByAdmin && !existingQuizId) {
          // The admin took the quiz off this note: do not make another.
          quizBlock.quizId = ''
        } else if (quizBlock.quizKey && seed.quizzes[quizBlock.quizKey]) {
          const made = await createNoteQuiz(note, quizBlock.quizKey, deps)
          if (made) {
            quizBlock.quizId = made.quizId
            quizBlock.quizTitle = `${note.title} — Practice Quiz`
            quizBlock.questionCount = made.count
            summary.quizzes++; createdQuiz = true
            if (outdated && healthy) {
              replacedQuizId = existingQuizId
            } else if (existingQuizId) summary.repaired++ // had a (broken) link before
          } else {
            quizBlock.quizId = existingQuizId || ''
          }
        } else {
          quizBlock.quizId = existingQuizId || ''
        }
        if (quizBlock.quizId == null) quizBlock.quizId = ''
        delete quizBlock.quizKey
      }

      if (!existing) {
        const noteId = await createNote({
          title: note.title, subject: note.subject, grade: note.grade,
          noteFormat: 'study', blocks, seedKey: note.seedKey, createdBy: currentUid,
          ...(reading ? { reading } : {}),
        })
        await publishNote(noteId)
        summary.created++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'created', quizId: quizBlock?.quizId })
        continue
      }

      // An admin's own version stays; a quiz made again above is linked into it.
      let nextBlocks = blocks
      if (editedByAdmin) {
        const link = {}
        if (createdQuiz) for (const k of ['quizId', 'quizTitle', 'questionCount', 'quizRev']) if (quizBlock[k] != null) link[k] = quizBlock[k]
        nextBlocks = (existing.blocks || []).map((b) => (b?.type === 'quiz' ? { ...b, ...link } : b))
      }

      // Existing note: update only when teaching content changed or a quiz was
      // just linked — otherwise leave it (and its updatedAt) untouched.
      const blocksChanged = createdQuiz || contentFingerprint(existing.blocks) !== contentFingerprint(nextBlocks)
      const readingChanged = !!reading && JSON.stringify(existing.reading ?? null) !== JSON.stringify(reading)
      const changed = blocksChanged || readingChanged
      if (changed) {
        await updateNote(existing.id, {
          ...(blocksChanged ? { blocks: nextBlocks } : {}),
          ...(readingChanged ? { reading } : {}),
        })
      }
      if (replacedQuizId) {
        // Take the replaced quiz out of the learner quiz list so learners only
        // meet the new one. It is unpublished, never deleted, and only now that
        // the note links the new one, so a failed note write leaves the old
        // quiz working. `replacedByQuizId` says it was not an admin's choice.
        summary.replaced++
        if (updateQuiz) {
          try { await updateQuiz(replacedQuizId, { isPublished: false, status: 'draft', replacedByQuizId: quizBlock.quizId, unpublishedAt: null, quizType: null, isDailyExam: false, dailyExamDate: null }) } catch { /* the new link stands; the old quiz can be unpublished by hand */ }
        }
      }

      // …and make sure it is actually LEARNER-VISIBLE. createNote always
      // writes `isPublished: false` and only the create path above published
      // it, so a note that exists but was never published (an import that died
      // between the create and the publish) stayed invisible to every learner while each re-run reported
      // "updated"/"skipped" and looked like it had worked. Nothing on the
      // learner side reads an unpublished note: the notes list, the subject
      // page's `where('isPublished','==',true)` query and the term plan's
      // topic rows all skip it, so the note is missing from the app rather
      // than merely stale. This is the same repair the quiz link above
      // already gets, applied to the note itself.
      const republished = existing.isPublished !== true
      if (republished) await publishNote(existing.id)

      if (changed) {
        summary.updated++
        if (republished) summary.published++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'updated', republished, quizOff, quizId: quizBlock?.quizId })
      } else if (republished) {
        // Content was already right; what was wrong is that nobody could see
        // it. Reported as its own status so the admin reads what happened.
        summary.published++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'published', republished: true, quizOff, quizId: quizBlock?.quizId })
      } else if (editedByAdmin) {
        summary.kept++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'kept', reason: 'edited', quizOff })
      } else if (quizOff) {
        summary.kept++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'kept', reason: 'quiz-unpublished', quizOff })
      } else {
        summary.skipped++
        onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'skipped' })
      }
    } catch (err) {
      summary.failed++
      onProgress?.({ seedKey: note.seedKey, title: note.title, status: 'failed', error: err?.message || String(err) })
    }
  }

  return summary
}
