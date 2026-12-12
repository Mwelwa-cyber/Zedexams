/**
 * Reads the past paper a quiz is linked to — only the fields the Quiz Editor's
 * duration hint needs. One read, when a linked quiz still sits on the default
 * time. A paper the caller may not read (a draft, for a non-admin) or that no
 * longer exists resolves to null: the hint is simply not offered.
 */
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'

export async function loadLinkedPaperTiming(paperId) {
  if (!paperId) return null
  try {
    const snap = await getDoc(doc(db, 'pastPapers', paperId))
    if (!snap.exists()) return null
    const data = snap.data() || {}
    return {
      grade: data.grade ?? null,
      subject: data.subject ?? null,
      durationMinutes: data.durationMinutes ?? null,
      printedSpec: data.printedSpec ?? null,
    }
  } catch {
    return null
  }
}
