/**
 * Topic quizzes — the reads.
 *
 * Three reads, all public:
 *   • topicQuizIndex/catalog                 the hub's list of topics
 *   • topicQuizIndex/{grade}_{subject}       one subject's question references
 *   • quizzes/{quizId}/questions/{id}        each picked question, read from
 *                                            the paper's own quiz, as printed
 *
 * The index only names questions in quizzes that are published and
 * publicAccess, so the third read is one the rules already allow any visitor
 * (the same read the paper quiz makes). Nothing here writes.
 */
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { toRunnerQuestion } from './topicQuizCore'

const INDEX = 'topicQuizIndex'

export async function getTopicCatalog() {
  const snap = await getDoc(doc(db, INDEX, 'catalog'))
  return snap.exists() ? snap.data() : { grades: [] }
}

export async function getTopicIndex(grade, slug) {
  const snap = await getDoc(doc(db, INDEX, `${grade}_${slug}`))
  return snap.exists() ? snap.data() : null
}

/**
 * Read the picked questions. One that cannot be read (removed since the
 * nightly rebuild, or unpublished) is dropped rather than failing the quiz.
 */
export async function loadTopicQuestions(refs) {
  const rows = await Promise.all((refs || []).map(async (ref) => {
    try {
      const snap = await getDoc(doc(db, 'quizzes', ref.quizId, 'questions', ref.id))
      if (!snap.exists()) return null
      return toRunnerQuestion(ref, snap.data())
    } catch (err) {
      console.warn('topic quiz: question unreadable', ref.quizId, ref.id, err?.code || err)
      return null
    }
  }))
  return rows.filter(Boolean)
}
