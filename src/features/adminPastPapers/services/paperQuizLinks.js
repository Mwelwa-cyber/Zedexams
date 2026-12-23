/**
 * Which past papers already have a quiz made from them.
 *
 * "Convert to quiz" writes `sourcePastPaperId` on the new quiz and nothing on
 * the paper, so the paper's own fields cannot answer this; the quizzes can.
 */
import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'

/** The most values one Firestore `in` filter takes. */
const IN_LIMIT = 30

/** The ids, out of `paperIds`, that some quiz was made from. Throws if it cannot tell. */
export async function paperIdsWithQuiz(paperIds) {
  const ids = [...new Set((paperIds || []).filter(Boolean))]
  const found = new Set()
  for (let i = 0; i < ids.length; i += IN_LIMIT) {
    const snap = await getDocs(query(
      collection(db, 'quizzes'),
      where('sourcePastPaperId', 'in', ids.slice(i, i + IN_LIMIT)),
    ))
    if (snap.metadata?.fromCache) throw new Error('Could not check which papers already have a quiz. Check your connection and try again.')
    snap.forEach((d) => found.add(d.data()?.sourcePastPaperId))
  }
  return found
}
