/**
 * Read and save the learner's own study timetable: one document,
 * `studyTimetables/{uid}`, owner-only under firestore.rules. What is written
 * is `toStoredTimetable` (uid, slots, busy) plus the server's time. A save
 * tells the open page's other readers (Home, the reminder watcher) to re-read.
 */
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { normalizeTimetable, toStoredTimetable } from './studyTimetableCore'
import { announceTimetableChange } from './reminderPrefs'

export async function loadStudyTimetable(uid) {
  if (!uid) return normalizeTimetable(null)
  const snap = await getDoc(doc(db, 'studyTimetables', uid))
  return normalizeTimetable(snap.exists() ? snap.data() : null)
}

export async function saveStudyTimetable(uid, timetable) {
  if (!uid) throw new Error('Not signed in')
  const write = setDoc(doc(db, 'studyTimetables', uid), { ...toStoredTimetable(uid, timetable), updatedAt: serverTimestamp() })
  // Home's Today's plan and the reminder watcher re-read on this. Said at once
  // as well as when the server has it: with no internet the write waits on the
  // phone, and the reminders must follow the change without it.
  announceTimetableChange({ uid, timetable: normalizeTimetable(timetable) })
  try { await write } finally { announceTimetableChange() }
}
