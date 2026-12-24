import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import { getActiveKbVersion } from '../../../utils/adminCbcKbService'

/**
 * The syllabus rows an admin has deleted, newest first.
 *
 * Deleting a row of the national syllabus only hides it: the server keeps a
 * record saying so, and the merged syllabus simply leaves the row out. That is
 * why the page could promise a restore and never offer one: nothing it had
 * loaded still held the row. This reads the records themselves. Each one is what
 * `restoreSyllabusRow` needs to bring the row back.
 *
 * Throws when it cannot be read: "could not look" is not "nothing deleted".
 */
export async function listDeletedRows() {
  const version = await getActiveKbVersion()
  const snap = seenOrThrow(await getDocs(query(
    collection(db, 'cbcKnowledgeBase', version, 'syllabusOverrides'),
    where('deleted', '==', true),
  )))
  return snap.docs
    .map((d) => {
      const { studioSubject = '', sheet = '', topic = '', subtopic = '', occurrence = 0, updatedAt } = d.data()
      return { studioSubject, sheet, topic, subtopic, occurrence, overrideId: d.id, at: updatedAt?.toMillis?.() || 0 }
    })
    .sort((a, b) => b.at - a.at)
}
