/**
 * The reads behind the "Check papers and quizzes" button on /admin/papers.
 *
 * READ ONLY. This file must never import a write (setDoc, updateDoc,
 * deleteDoc, writeBatch, uploadBytes, deleteObject, a callable): the button
 * reports what would fail to open and leaves every paper and quiz exactly as
 * it found them. Fixing is done by a person, in the Studio.
 *
 * Runs only when an admin presses the button. Nothing is scheduled.
 * Cost of one press, for N published papers: the admin list it is given
 * (already loaded by the page), then N quiz reads, N question counts (one
 * aggregate read each, not one per question) and one storage lookup per
 * paper file.
 *
 * The rules that turn these reads into a verdict are pure and live in
 * lib/paperOpenCheckCore.js.
 */

import { collection, doc, getCountFromServer, getDoc } from 'firebase/firestore'
import { getMetadata, ref as storageRef } from 'firebase/storage'
import { db, storage } from '../../../firebase/config'
import { runPaperOpenCheck } from '../lib/paperOpenCheckCore.js'

/** The quiz record, or null when it does not exist. */
async function readQuiz(quizId) {
  const snap = await getDoc(doc(db, 'quizzes', quizId))
  return snap.exists() ? snap.data() : null
}

/** The real number of questions in the quiz. */
async function countQuestions(quizId) {
  const agg = await getCountFromServer(collection(db, 'quizzes', quizId, 'questions'))
  return agg.data().count
}

/** Is there a file at this storage path? Looks at its details, never downloads it. */
async function fileExists(path) {
  try {
    await getMetadata(storageRef(storage, path))
    return true
  } catch (err) {
    if (err?.code === 'storage/object-not-found') return false
    throw err
  }
}

/**
 * Check every published paper in `papers` and its quiz.
 *
 * @param {Array<object>} papers       the admin list (each with `id`)
 * @param {(p: {done: number, total: number}) => void} [onProgress]
 * @returns {Promise<Array>} one result per published paper (see checkPaperOpens)
 */
export function checkPapersOpen(papers, onProgress) {
  return runPaperOpenCheck({ papers, readQuiz, countQuestions, fileExists, onProgress })
}
