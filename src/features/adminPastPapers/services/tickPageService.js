/**
 * Writing tick-on-the-paper questions (see src/utils/tickPageCore.js).
 *
 * One page image is uploaded ONCE per page and shared by every question on it,
 * so questions 8 and 9 of a page cost one upload, not two. Questions are
 * written through `normalizeQuestionPayload` — the same gate every quiz save
 * uses — so the stored shape is validated exactly like an editor-authored one.
 */

import { collection, doc, getDocs, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { getDownloadURL, ref as storageRef } from 'firebase/storage'
import { uploadBytes } from '../../../firebase/attestedStorage'
import { db, storage } from '../../../firebase/config'
import { normalizeQuestionPayload } from '../../../utils/questionWritePayload.js'
import { buildTickPageQuestion } from '../../../utils/tickPageCore.js'

/** Upload one rendered page and return its download URL. */
export async function uploadTickPage({ uid, paperId, page, blob }) {
  const path = `papers/${uid}/${paperId}/tick-pages/p${page}-${Date.now().toString(36)}.jpg`
  // The name carries a timestamp, so this file never changes: let every
  // learner's browser keep it instead of re-downloading it per question.
  await uploadBytes(storageRef(storage, path), blob, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' })
  return getDownloadURL(storageRef(storage, path))
}

/** One page of one uploaded file. */
export function tickPageKey(sourcePath, page) {
  return `${sourcePath}#${page}`
}

/**
 * The page pictures a quiz's tick-page questions already use, by
 * `tickPageKey(file, page)`. The page number alone is not enough: after the
 * paper's file is replaced, "page 3" is a different picture. A question saved
 * before the file was recorded is left out, so its page is uploaded once more.
 *
 * Saving in several sittings used to upload the same page again each time, so
 * questions on one page ended up with different URLs and a learner downloaded
 * that page once PER QUESTION. Reusing the first upload means one URL, one
 * download, then the browser's cache.
 */
export async function existingTickPageUrls(quizId) {
  const out = {}
  if (!quizId) return out
  const snap = await getDocs(collection(db, 'quizzes', quizId, 'questions'))
  snap.forEach((d) => {
    const tp = d.data()?.tickPage
    if (!tp?.imageUrl || !tp.sourcePath || !Number.isInteger(tp.page)) return
    const key = tickPageKey(tp.sourcePath, tp.page)
    if (!out[key]) out[key] = tp.imageUrl
  })
  return out
}

/**
 * Append tick-page questions to a quiz.
 *
 * @param {object} args
 * @param {string} args.quizId
 * @param {Array<{number, page, imageUrl, zones, zoneSize, correctIndex}>} args.drafts
 * @returns {Promise<{written:number, total:number}>}
 *
 * They go AFTER whatever the quiz already holds, in printed-number order. The
 * Quiz Editor reorders; this does not rewrite the order of questions it did not
 * create.
 */
export async function appendTickQuestions({ quizId, drafts }) {
  if (!quizId) throw new Error('There is no quiz to add these to yet.')
  const list = [...drafts].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9))
  if (!list.length) return { written: 0, total: 0 }

  const existing = await getDocs(collection(db, 'quizzes', quizId, 'questions'))
  let maxOrder = 0
  existing.forEach((d) => {
    const o = Number(d.data()?.order)
    if (Number.isFinite(o) && o > maxOrder) maxOrder = o
  })

  // Validate every question BEFORE the first write, so a bad one cannot leave
  // half a page committed.
  const payloads = []
  for (const [i, d] of list.entries()) {
    const q = buildTickPageQuestion(d)
    payloads.push(await normalizeQuestionPayload(q, maxOrder + i + 1))
  }
  const batch = writeBatch(db)
  payloads.forEach((p) => batch.set(doc(collection(db, 'quizzes', quizId, 'questions')), p))
  await batch.commit()

  const total = existing.size + payloads.length
  try {
    await updateDoc(doc(db, 'quizzes', quizId), { questionCount: total, updatedAt: serverTimestamp() })
  } catch (err) {
    // The count is a convenience mirror; the questions are saved.
    console.warn('[tickPage] could not update questionCount', err?.message)
  }
  return { written: payloads.length, total }
}
