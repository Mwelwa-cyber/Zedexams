/**
 * The learner's study history: one document per FINISHED Focus room study
 * session, `studyHistory/{uid}/entries/{sessionId}`, owner-only under
 * firestore.rules. What is written is focusRoomCore.historyEntry (uid,
 * subject, topic, minutes, day, endTime) plus the server's time — the picked topic,
 * never words the learner typed.
 *
 * The subcollection is named `entries` and carries `uid` on purpose: account
 * deletion's collection-group purge on `entries`/`uid` removes it.
 *
 * A second write of the same session (another tab settled it too) is an
 * update, which the rules refuse; that refusal is expected and ignored.
 */
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'

export async function saveStudySession(uid, sessionId, entry) {
  if (!uid || !sessionId) return false
  await setDoc(doc(db, 'studyHistory', uid, 'entries', sessionId), { ...entry, endedAt: serverTimestamp() })
  return true
}

/** The newest sessions first, each with `endedAtMs`. */
export async function loadStudyHistory(uid, max = 60) {
  if (!uid) return []
  const snap = await getDocs(query(collection(db, 'studyHistory', uid, 'entries'), orderBy('endedAt', 'desc'), limit(max)))
  return snap.docs.map((d) => {
    const data = d.data() || {}
    const ts = data.endedAt
    const endedAtMs = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : (Number(ts) || 0)
    return { id: d.id, subject: data.subject || null, topic: String(data.topic || ''), minutes: Number(data.minutes) || 0, day: String(data.day || ''), endTime: String(data.endTime || ''), endedAtMs }
  })
}
