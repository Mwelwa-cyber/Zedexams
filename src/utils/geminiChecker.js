import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../firebase/config'
import { mapAiError } from './aiErrorTaxonomy.js'
import { localMark } from './shortAnswerLocalMark.js'

const functions = getFunctions(app, 'us-central1')
const checkShortAnswer = httpsCallable(functions, 'checkShortAnswer')
const AI_MARKING_TIMEOUT_MS = 6500

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(Object.assign(new Error('AI_TIMEOUT'), { code: 'timeout' })), timeoutMs)
    }),
  ])
}

/**
 * Ask the Firebase backend to mark a short-answer response.
 * The OpenAI API key stays server-side in the OPENAI_API_KEY function secret.
 */
export async function checkAnswerWithAI({ question, correctAnswer, studentAnswer, subject = '', grade = '' }) {
  const cleanQuestion = String(question ?? '').trim()
  const cleanAnswer = String(correctAnswer ?? '').trim()
  const cleanStudentAnswer = String(studentAnswer ?? '').trim()

  if (!cleanStudentAnswer) {
    // A genuine evaluation: an empty response is wrong.
    return { graded: true, correct: false, feedback: 'You did not enter an answer.' }
  }

  if (!cleanQuestion) {
    throw new Error('This question needs question text before AI can check it.')
  }

  const quickResult = localMark({ correctAnswer: cleanAnswer, studentAnswer: cleanStudentAnswer })
  if (quickResult) return { graded: true, ...quickResult }

  let response
  try {
    response = await withTimeout(checkShortAnswer({
      question: cleanQuestion,
      correctAnswer: cleanAnswer,
      studentAnswer: cleanStudentAnswer,
      subject,
      grade,
    }), AI_MARKING_TIMEOUT_MS)
  } catch (error) {
    // The AI grader could NOT evaluate this answer (burst throttle, provider
    // timeout, or AI-budget rejection). It was NEVER marked — so we return an
    // explicit PENDING/ungraded verdict, NEVER a fabricated `correct: false`.
    // Scoring excludes pending answers so a transient failure can't lower the
    // learner's mark (see quizScoring.isAnswerPending / computeQuizScore). The
    // taxonomy distinguishes a retryable burst throttle from a terminal daily/
    // monthly limit for the message.
    const mapped = mapAiError(error)
    return {
      graded: false,
      pending: true,
      correct: null,
      errorReason: mapped.reason,
      errorCategory: mapped.category,
      retryable: mapped.retryable,
      retryAfterSec: mapped.retryAfterSec,
      feedback: mapped.userMessage,
    }
  }

  return {
    graded: true,
    correct: Boolean(response.data?.correct),
    feedback: String(response.data?.feedback || 'Answer checked.'),
  }
}
