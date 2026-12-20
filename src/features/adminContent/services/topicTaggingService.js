/**
 * The subject tagging page's Firebase calls. The rules live in
 * lib/topicTaggingCore.js; this file only reads and writes.
 *
 *   loadPaperIndex      pastPapersIndex/published (one read)
 *   loadPaperQuestions  quizzes/{quizId}/questions, in order (admin read)
 *   suggestTopics       the suggestQuestionTopics callable, notes-only mode
 *   saveTopics          `topic` on each ticked question, nothing else
 *   rebuildTopicQuizzes the existing adminRebuildTopicQuizIndex callable
 */
import { doc, writeBatch } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../../../firebase/config'
import { getPublishedPapersIndex } from '../../../utils/pastPapers'
import { getQuestions } from '../../../hooks/firestore/authoringData'
import { aiSuggestTopicsFromNotes } from '../../../utils/aiAssistant'

const fns = getFunctions(app, 'us-central1')
const rebuildCall = httpsCallable(fns, 'adminRebuildTopicQuizIndex', { timeout: 300_000 })

// Firestore allows 500 writes a batch; stay well under it.
const WRITE_CHUNK = 400

export async function loadPaperIndex() {
  return (await getPublishedPapersIndex()) || []
}

export async function loadPaperQuestions(quizId) {
  return getQuestions(quizId)
}

export async function suggestTopics({ grade, subject, questions }) {
  return aiSuggestTopicsFromNotes({ grade, subject, questions })
}

/** Write `topic` on each planned question. Returns how many were written. */
export async function saveTopics(plan) {
  let written = 0
  for (let i = 0; i < plan.length; i += WRITE_CHUNK) {
    const batch = writeBatch(db)
    for (const row of plan.slice(i, i + WRITE_CHUNK)) {
      batch.update(doc(db, 'quizzes', row.quizId, 'questions', row.questionId), { topic: row.topic })
    }
    await batch.commit()
    written += Math.min(WRITE_CHUNK, plan.length - i)
  }
  return written
}

export async function rebuildTopicQuizzes() {
  const res = await rebuildCall({})
  return res?.data || {}
}
