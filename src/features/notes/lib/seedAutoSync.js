// src/features/notes/lib/seedAutoSync.js
//
// Firestore glue for the notes auto-import. The rules are in seedSyncCore.js;
// the importer is seedImport.js (the same one the "Import Grade-7 set" button
// runs). The marker lives in settings/notesSeedSync, which only admins can
// read or write (firestore.rules, match /settings/{settingId}).

import { collection, doc, getDoc, getDocs, limit, query, runTransaction, setDoc, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { seedSyncDecision, seedSyncResultFields } from './seedSyncCore'

const markerRef = () => doc(db, 'settings', 'notesSeedSync')

/** The existing note for a bundle seedKey, or null. */
export async function findNoteBySeedKey(key) {
  const snap = await getDocs(query(collection(db, 'lessons'), where('seedKey', '==', key), limit(1)))
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() }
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
    await setDoc(markerRef(), seedSyncResultFields(fingerprint, summary, Date.now(), { auto }), { merge: true })
  } catch { /* best-effort: the next run decides again */ }
}

/**
 * The quiz functions the button gets from useFirestore(), loaded here only
 * when a run happens. useFirestore's module pulls the whole authoring and
 * admin graph, which every visitor would otherwise download, because the
 * auto-import is mounted at the app root.
 */
async function loadQuizDeps() {
  const [authoring, learner] = await Promise.all([
    import('../../../hooks/firestore/authoringData.js'),
    import('../../../hooks/firestore/learnerData.js'),
  ])
  return {
    createQuiz: authoring.createQuiz,
    saveQuestions: authoring.saveQuestions,
    updateQuiz: authoring.updateQuiz,
    getQuizById: learner.getQuizById,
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
      if (d === 'run') tx.set(markerRef(), { runningSince: Date.now(), runningBy: uid }, { merge: true })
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
      currentUid: uid,
    })
  } catch (err) {
    summary = { error: err?.message || String(err) }
  }
  await recordSeedSync(fingerprint, summary, { auto: true })
  return { decision, summary }
}
