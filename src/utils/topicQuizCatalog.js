/**
 * The topic-quiz catalog read — `topicQuizIndex/catalog`.
 *
 * One public document, rebuilt nightly, listing every grade → subject →
 * topic that has enough tagged past-paper questions for a quiz. Two features
 * read it: the `/topics` hub (`features/papers`) and the Study Plan
 * (`features/learnerProgress`), which is why it sits below both.
 *
 * Nothing here writes.
 */
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase/config'

export async function getTopicCatalog() {
  const snap = await getDoc(doc(db, 'topicQuizIndex', 'catalog'))
  return snap.exists() ? snap.data() : { grades: [] }
}
