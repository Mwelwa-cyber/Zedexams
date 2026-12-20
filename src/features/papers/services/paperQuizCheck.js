/**
 * The one read the paper page makes of a paper's linked quiz: can THIS visitor
 * open it, and how many questions does it hold?
 *
 * It replaces `getLinkedQuizMeta` on the paper page because that helper folds a
 * refused read, a missing quiz and a dropped connection into one `null`, and
 * the page then drew "Quiz Available" with a dash for the count. Here a refusal
 * or a missing document is UNAVAILABLE (the quiz is switched off for this
 * visitor) and anything else is FAILED (we could not find out), so the page can
 * say which. Never throws. Reads only.
 */

import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { isPermissionDenied } from '../../../utils/pastPaperQuizLoad'
import { QUIZ_CHECK } from '../lib/paperQuizReady'

export async function checkPaperQuiz(quizId) {
  if (!quizId) return { outcome: QUIZ_CHECK.UNAVAILABLE }
  try {
    const snap = await getDoc(doc(db, 'quizzes', quizId))
    if (!snap.exists()) return { outcome: QUIZ_CHECK.UNAVAILABLE }
    const data = snap.data() || {}
    return {
      outcome: QUIZ_CHECK.OK,
      isPublished: data.isPublished === true,
      questionCount: Number.isFinite(data.questionCount) ? data.questionCount : null,
    }
  } catch (err) {
    if (isPermissionDenied(err)) return { outcome: QUIZ_CHECK.UNAVAILABLE }
    console.warn('[paperQuizCheck] quiz read failed', err)
    return { outcome: QUIZ_CHECK.FAILED }
  }
}
