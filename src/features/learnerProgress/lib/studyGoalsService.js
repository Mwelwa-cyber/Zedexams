/**
 * Read and save the learner's own study goals: one document,
 * `studyGoals/{uid}`, owner-only under firestore.rules. What is written is
 * `toStoredGoals` (uid and the cleaned goals) plus the server's time.
 */
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { normalizeGoals, toStoredGoals } from './studyGoalsCore'

export async function loadStudyGoals(uid) {
  if (!uid) return []
  const snap = await getDoc(doc(db, 'studyGoals', uid))
  return normalizeGoals(snap.exists() ? snap.data() : null)
}

export async function saveStudyGoals(uid, goals) {
  if (!uid) throw new Error('Not signed in')
  await setDoc(doc(db, 'studyGoals', uid), { ...toStoredGoals(uid, goals), updatedAt: serverTimestamp() })
}
