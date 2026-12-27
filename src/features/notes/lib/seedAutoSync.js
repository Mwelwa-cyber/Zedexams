// src/features/notes/lib/seedAutoSync.js
//
// Firestore glue for the notes auto-import. The rules are in seedSyncCore.js;
// the importer is seedImport.js (the same one the "Import Grade-7 set" button
// runs). The marker lives in settings/notesSeedSync, which only admins can
// read or write (firestore.rules, match /settings/{settingId}). Every write but
// the deleted-notes list carries `writtenAt`: the rules refuse one without it,
// which is what stops an old Android app from importing its old notes.

import { arrayUnion, collection, doc, getDoc, getDocFromServer, getDocsFromServer, limit, query, runTransaction, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { seedSyncDecision, seedSyncResultFields } from './seedSyncCore'

const markerRef = () => doc(db, 'settings', 'notesSeedSync')

/** The existing note for a bundle seedKey, or null. Asked of the server: with
 * no connection the device's saved copy may simply not hold the note, and a
 * "not found" there would make a second copy of it. Rejects when offline. */
export async function findNoteBySeedKey(key) {
  const snap = await getDocsFromServer(query(collection(db, 'lessons'), where('seedKey', '==', key), limit(1)))
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() }
}

/** Did an admin delete this built-in note? (utils/deleteLessonDoc.js records it.)
 * Asked of the server, and rejects when it cannot tell: guessing "no" would
 * bring the note back. */
export async function wasNoteDeleted(key) {
  const snap = await getDocFromServer(markerRef())
  return snap.exists() && (snap.data().deletedSeedKeys || []).includes(key)
}

/** Does this quiz have any question at all? Asked of the server, and rejects
 * when it cannot tell: a guess of "no" would write questions into a full quiz. */
export async function quizHasQuestions(quizId) {
  const snap = await getDocsFromServer(query(collection(db, 'quizzes', quizId, 'questions'), limit(1)))
  return !snap.empty
}

/** Every quiz this import has ever made, live or not. Asked of the server. */
export async function listImportQuizzes() {
  const snap = await getDocsFromServer(query(collection(db, 'quizzes'), where('mode', '==', 'seed_import')))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/** Let the next import make the deleted built-in notes again. */
export async function forgetDeletedNotes() {
  await setDoc(markerRef(), { deletedSeedKeys: [] }, { merge: true })
}

/** The stored marker, or null (never throws). */
export async function readSeedSyncMarker() {
  try {
    const snap = await getDoc(markerRef())
    return snap.exists() ? snap.data() : null
  } catch {
    return null
  }
}

/** Record a finished run (the button's runs too, so the auto-import knows). */
export async function recordSeedSync(fingerprint, summary, { auto = true } = {}) {
  try {
    const fields = seedSyncResultFields(fingerprint, summary, Date.now(), { auto })
    await setDoc(markerRef(), { ...fields, seen: arrayUnion(fingerprint), writtenAt: serverTimestamp() }, { merge: true })
  } catch { /* best-effort: the next run decides again */ }
}

/**
 * The quiz functions the importer needs, for the auto-import and the button
 * alike. Loaded only when a run happens: the authoring module is heavy, and
 * every visitor would otherwise download it, because the auto-import is
 * mounted at the app root.
 */
export async function loadQuizDeps() {
  const [authoring, learner] = await Promise.all([
    import('../../../hooks/firestore/authoringData.js'),
    import('../../../hooks/firestore/learnerData.js'),
  ])
  return {
    createQuiz: authoring.createQuiz,
    fillEmptyQuiz: authoring.fillEmptyQuiz,
    updateQuiz: authoring.updateQuiz,
    getQuizById: learner.getQuizById,
    quizHasQuestions,
    listImportQuizzes,
  }
}

/**
 * Import the bundle if the live notes are behind it, as the admin `uid`.
 * Returns the decision and, when it ran, the importer's summary. Never
 * throws.
 */
export async function runSeedAutoSync({ uid }) {
  if (!uid) return { decision: 'skip' }
  // Cheap check first, before the large bundle is loaded: another tab is on it.
  const before = await readSeedSyncMarker()
  if (seedSyncDecision(before, '', Date.now()) === 'locked') return { decision: 'locked' }

  let mod
  try {
    mod = await import('./seedImport')
  } catch {
    return { decision: 'skip' }
  }
  const fingerprint = mod.seedFingerprint()

  // Claim the run in a transaction, so two admin tabs never import together
  // (each would create its own copy of a new note's quiz).
  let decision
  try {
    decision = await runTransaction(db, async (tx) => {
      const snap = await tx.get(markerRef())
      const d = seedSyncDecision(snap.exists() ? snap.data() : null, fingerprint, Date.now())
      if (d === 'run') {
        // Markers from before `seen` existed: remember the bundle they name.
        const last = snap.exists() ? snap.data().fingerprint : null
        tx.set(markerRef(), {
          runningSince: Date.now(), runningBy: uid, writtenAt: serverTimestamp(), ...(last ? { seen: arrayUnion(last) } : {}),
        }, { merge: true })
      }
      return d
    })
  } catch {
    return { decision: 'skip' }
  }
  if (decision !== 'run') return { decision }

  let summary
  try {
    const [deps, { createNote, updateNote, publishNote }] = await Promise.all([
      loadQuizDeps(),
      import('./firestore'),
    ])
    summary = await mod.importGrade7Seed({
      ...deps, createNote, updateNote, publishNote,
      findBySeedKey: findNoteBySeedKey,
      wasDeleted: wasNoteDeleted,
      currentUid: uid,
    })
  } catch (err) {
    summary = { error: err?.message || String(err) }
  }
  await recordSeedSync(fingerprint, summary, { auto: true })
  return { decision, summary }
}
