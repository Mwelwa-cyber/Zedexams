/**
 * Read and save the learner's own study timetable: one document,
 * `studyTimetables/{uid}`, owner-only under firestore.rules. What is written
 * is `toStoredTimetable` (uid, slots, busy) plus the server's time.
 */
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { normalizeTimetable, toStoredTimetable } from './studyTimetableCore'

export async function loadStudyTimetable(uid) {
  if (!uid) return normalizeTimetable(null)
  const snap = await getDoc(doc(db, 'studyTimetables', uid))
  return normalizeTimetable(snap.exists() ? snap.data() : null)
}

export async function saveStudyTimetable(uid, timetable) {
  if (!uid) throw new Error('Not signed in')
  await setDoc(doc(db, 'studyTimetables', uid), { ...toStoredTimetable(uid, timetable), updatedAt: serverTimestamp() })
}
