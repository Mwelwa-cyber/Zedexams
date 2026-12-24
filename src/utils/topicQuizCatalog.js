/**
 * The topic-quiz catalog read — `topicQuizIndex/catalog`.
 *
 * One public document, rebuilt nightly, listing every grade → subject →
 * topic that has enough tagged past-paper questions for a quiz. Two features
 * read it: the `/topics` hub (`features/papers`) and the Study Plan
 * (`features/learnerProgress`), which is why it sits below both.
 *
 * `getGradeNoteTitles` reads the grade's list of note titles beside it, for a
 * page that only wants to know whether a topic has a note (the past-paper
 * quiz results).
 *
 * Nothing here writes.
 */
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase/config'

export async function getTopicCatalog() {
  const snap = await getDoc(doc(db, 'topicQuizIndex', 'catalog'))
  return snap.exists() ? snap.data() : { grades: [] }
}

/**
 * The grade's published notes, titles only (`notesIndex/{grade}`, kept by the
 * server). Signed-in readers only; an empty list when there is none.
 */
export async function getGradeNoteTitles(grade) {
  const g = String(grade ?? '').trim()
  if (!g) return []
  const snap = await getDoc(doc(db, 'notesIndex', g))
  const notes = snap.exists() ? snap.data()?.notes : null
  return Array.isArray(notes) ? notes : []
}
