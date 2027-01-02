/**
 * Admin actions for the Central Question Bank review queue (/admin/question-review).
 *
 * These writes flip the server-owned review fields (reviewStatus, masterEligible,
 * duplicateOf). firestore.rules allow them because the caller is an admin
 * (isAdmin() update branch). Teachers can never reach these.
 */

import {
  collection, query, where, limit, getDocs, doc, getDoc, updateDoc,
  serverTimestamp, increment, orderBy, startAfter, documentId,
  getCountFromServer, writeBatch, runTransaction, deleteField,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { parseBankQuestion, bumpQuestionUsage, contentFieldsOf } from '../../../utils/questionBankService'
import { seenOrThrow } from '../../../shared/utils/liveRead.js'
import { bankPreview, REVIEW_STATUS } from '../../../utils/questionBankCore.js'
import { isHiddenFromBank, SPECIAL_PAPER_NAMES, SPECIAL_PAPERS_HIDDEN } from '../../../utils/specialPapers.js'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import { canEditAsPlainText, plainTextInShapeOf } from './reviewQueueCore'
import { isSameQuestion, queueStep } from './clearQueueCore'

export const QUEUE_LIMIT = 200
const QUEUE_STATUSES = ['needs_admin', 'duplicate']
// How far to follow "duplicate of" links: the original is often itself a copy.
const MAX_LINKS = 5

function queueQuery(...rest) {
  return query(
    collection(db, 'questionBank'),
    where('reviewStatus', 'in', QUEUE_STATUSES),
    ...rest,
  )
}

/**
 * Load one page of the review queue: questions the AI sent to a human
 * (needs_admin) plus detected duplicates (which an admin can confirm-merge or
 * override). Paged by document id, which needs no composite index; pass the
 * `cursor` a page returned to get the next one. Each page is sorted
 * newest-first client-side.
 *
 * The page used to stop here with no way on, and its badge counted only what
 * it had loaded, so "200 to review" was the page size, not the queue.
 */
export async function loadReviewQueue({ cursor = null, pageSize = QUEUE_LIMIT } = {}) {
  try {
    const parts = [orderBy(documentId())]
    if (cursor) parts.push(startAfter(cursor))
    parts.push(limit(pageSize))
    const snap = await getDocs(queueQuery(...parts))
    seenOrThrow(snap)
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(row => !isHiddenFromBank(row))
    rows.sort((a, b) => (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0))
    return {
      rows,
      error: null,
      cursor: snap.docs.length ? snap.docs[snap.docs.length - 1].id : cursor,
      done: snap.docs.length < pageSize,
    }
  } catch (err) {
    console.error('loadReviewQueue failed', err)
    return { rows: [], error: 'Check your connection and try again.', cursor, done: true }
  }
}

/**
 * Questions the checker kept out of the shared bank by itself, a page at a
 * time. They stay in their owner's own bank and can still be approved.
 */
export async function loadSetAside({ cursor = null, pageSize = 50 } = {}) {
  const snap = await getDocs(query(
    collection(db, 'questionBank'),
    where('reviewStatus', '==', REVIEW_STATUS.PRIVATE_SAVED),
    where('autoReview.outcome', '==', 'aside'),
    orderBy(documentId()),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ))
  seenOrThrow(snap)
  const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(row => !isHiddenFromBank(row))
  return { rows, cursor: snap.docs.length ? snap.docs[snap.docs.length - 1].id : cursor, done: snap.docs.length < pageSize }
}

/** How many questions are waiting in all (aggregate reads), or null if it can't be counted. */
export async function countReviewQueue() {
  try {
    const count = async (...rest) => (await getCountFromServer(queueQuery(...rest))).data().count
    const [all, hidden] = await Promise.all([
      count(), SPECIAL_PAPERS_HIDDEN ? count(where('subject', 'in', [...SPECIAL_PAPER_NAMES])) : 0,
    ])
    return all - hidden
  } catch (err) {
    console.warn('countReviewQueue failed', err)
    return null
  }
}

/** One bank question by id, or null when it is no longer there. */
export async function loadBankQuestion(id) {
  const snap = await getDoc(doc(db, 'questionBank', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

/** Approve a question into the Master Bank, filing it under `topic` (taught in `topicGrade`) when one is given. */
export async function approveQuestion(id, adminUid, topic = '', topicGrade = null) {
  await updateDoc(doc(db, 'questionBank', id), {
    ...(topic ? { topic } : {}),
    ...(topic && topicGrade ? { topicGrade } : {}),
    reviewStatus: 'approved',
    masterEligible: true,
    duplicateOf: null,
    similarity: null,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

/** File a question under a topic. Its place on the list does not change. */
export async function setQuestionTopic(id, { topic, subtopic = '', topicGrade }) {
  await updateDoc(doc(db, 'questionBank', id), {
    topic: topic.trim(), subtopic: subtopic.trim(), updatedAt: serverTimestamp(),
    // The grade belongs to the topic: a new topic does not keep the old one's.
    topicGrade: { old: topicGrade?.old || '', new: topicGrade?.new || '' },
  })
}

/**
 * Edit the question's marking guide / answer text + marks inline, then approve.
 * Writes the edited fields back into the stored JSON `data` and refreshes the
 * denormalised preview/marks, bumping the version.
 *
 * Pass `text` / `explanation` only when the admin changed them. A field with
 * formatting a text box cannot hold is refused rather than flattened.
 */
export async function editAndApproveQuestion(id, edits, adminUid) {
  const snap = await getDoc(doc(db, 'questionBank', id))
  if (!snap.exists()) throw new Error('Question no longer exists.')
  const row = { id: snap.id, ...snap.data() }
  const question = parseBankQuestion(row) || {}
  for (const field of ['text', 'explanation']) {
    if (typeof edits[field] !== 'string') continue
    if (!canEditAsPlainText(question[field], extractRichTextPlain)) {
      throw new Error('This question has maths or formatting that cannot be edited here.')
    }
    question[field] = plainTextInShapeOf(question[field], edits[field])
  }
  if (edits.marks != null && Number.isFinite(Number(edits.marks))) question.marks = Number(edits.marks)
  await updateDoc(doc(db, 'questionBank', id), {
    data: JSON.stringify(question),
    preview: bankPreview(question),
    marks: Number(question.marks) || row.marks || 1,
    version: (Number(row.version) || 1) + 1,
    reviewStatus: 'approved',
    masterEligible: true,
    duplicateOf: null,
    similarity: null,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

/** Reject a question — never reaches the Master Bank. */
export async function rejectQuestion(id, adminUid, reason = '') {
  await updateDoc(doc(db, 'questionBank', id), {
    reviewStatus: 'rejected',
    masterEligible: false,
    reviewNotes: reason || null,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

/** Archive a question (out of circulation, recoverable). */
export async function archiveQuestion(id, adminUid) {
  await updateDoc(doc(db, 'questionBank', id), {
    reviewStatus: 'archived',
    masterEligible: false,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

/** Keep the question in the owner's private bank only — not shared. */
export async function keepPrivateQuestion(id, adminUid) {
  await updateDoc(doc(db, 'questionBank', id), {
    reviewStatus: 'private_saved',
    masterEligible: false,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

/**
 * Confirm a duplicate: link it to the original and bump the original's usage.
 *
 * This has to land on a *terminal* status. It previously wrote back
 * `reviewStatus: 'duplicate'` — the very status loadReviewQueue() filters on —
 * so a merged row never actually left the queue. Because the write also
 * refreshes `updatedAt`, and the queue sorts newest-first, merged rows floated
 * back to the TOP on the next load and looked like fresh work. The card
 * disappearing was purely optimistic client-side state.
 */
export async function mergeWithExisting(id, targetId, adminUid) {
  if (!targetId) throw new Error('Pick the original question to merge into.')
  if (id === targetId) throw new Error('A question cannot be merged into itself.')

  const ref = doc(db, 'questionBank', id)
  const snap = await getDoc(ref)
  if (!snap.exists()) throw new Error('Question no longer exists.')
  // The other question may have been put away itself since (a clean-up, or an
  // old page). Follow it to the one that was kept, and never back to this one:
  // then neither would be left.
  for (let step = 0; ; step += 1) {
    const target = targetId === id || step > MAX_LINKS ? null : await loadBankQuestion(targetId)
    if (!target) throw new Error('The question to keep is no longer there.')
    if (target.reviewStatus !== REVIEW_STATUS.MERGED) break
    targetId = target.duplicateOf
  }

  // Don't double-count the original. If this row was already confirmed against
  // the same target (e.g. re-merging rows that bounced back because of the bug
  // above), re-stamp the status but skip the usageCount increment.
  const prev = snap.data() || {}
  const alreadyCounted = Boolean(prev.reviewedAt) && prev.duplicateOf === targetId

  await updateDoc(ref, {
    reviewStatus: REVIEW_STATUS.MERGED,
    masterEligible: false,
    duplicateOf: targetId,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  if (alreadyCounted) return

  await updateDoc(doc(db, 'questionBank', targetId), {
    usageCount: increment(1),
    updatedAt: serverTimestamp(),
  }).catch(() => bumpQuestionUsage(targetId))
}

/** The question in the shared bank that `startId` leads to, or null. */
async function sharedOriginal(startId, selfId, cache) {
  const seen = new Set([selfId])
  let id = startId
  for (let i = 0; i < MAX_LINKS && id && !seen.has(id); i += 1) {
    seen.add(id)
    if (!cache.has(id)) {
      const row = await loadBankQuestion(id)
      // Only what is needed: a row also carries a long list of numbers.
      cache.set(id, row && {
        id, shared: row.masterEligible === true, next: row.duplicateOf || null, question: parseBankQuestion(row),
      })
    }
    const found = cache.get(id)
    if (!found || found.shared) return found
    id = found.next
  }
  return null
}

/**
 * Go through the whole waiting list once: approve what the checker did not
 * doubt, then put away exact copies of a question the shared bank already has.
 * Rules are in clearQueueCore; everything else is left for a person.
 *
 * `onProgress({ looked, approved, merged, kept })` runs after each page, and
 * `shouldStop()` is asked between pages. Stopping, or losing the connection,
 * keeps what was saved; running it again carries on with what is left.
 */
export async function clearReviewQueue({ adminUid, onProgress = () => {}, shouldStop = () => false }) {
  const tally = { looked: 0, approved: 0, merged: 0, kept: 0 }
  const reviewed = () => ({ reviewedBy: adminUid || null, reviewedAt: serverTimestamp(), updatedAt: serverTimestamp() })
  const report = () => onProgress({ ...tally })
  const copies = []

  let cursor = null
  for (;;) {
    if (shouldStop()) return { ...tally, stopped: true }
    const page = await loadReviewQueue({ cursor })
    if (page.error) throw new Error(page.error)
    const batch = writeBatch(db)
    let approving = 0
    for (const row of page.rows) {
      const question = parseBankQuestion(row)
      const step = queueStep(row, question)
      if (step === 'duplicate') copies.push({ id: row.id, duplicateOf: row.duplicateOf, question })
      else if (step === 'approve') {
        approving += 1
        batch.update(doc(db, 'questionBank', row.id), {
          reviewStatus: REVIEW_STATUS.APPROVED, masterEligible: true, duplicateOf: null, similarity: null, ...reviewed(),
        })
      } else tally.kept += 1
    }
    if (approving) await batch.commit()
    tally.approved += approving
    tally.looked += page.rows.length
    report()
    cursor = page.cursor
    if (page.done) break
  }

  // After the approvals, because a copy's original may have been waiting too.
  // The checker already counted the use when it flagged the copy.
  const cache = new Map()
  for (let i = 0; i < copies.length; i += 50) {
    if (shouldStop()) return { ...tally, stopped: true }
    const group = copies.slice(i, i + 50)
    const originals = await Promise.all(group.map((c) => sharedOriginal(c.duplicateOf, c.id, cache)))
    const batch = writeBatch(db)
    let merging = 0
    group.forEach((copy, n) => {
      const original = originals[n]
      if (!original || !isSameQuestion(copy.question, original.question)) return
      merging += 1
      batch.update(doc(db, 'questionBank', copy.id), {
        reviewStatus: REVIEW_STATUS.MERGED, masterEligible: false, duplicateOf: original.id, ...reviewed(),
      })
    })
    if (merging) await batch.commit()
    tally.merged += merging
    tally.kept += group.length - merging
    report()
  }
  return { ...tally, stopped: false }
}

/**
 * Save a question's words without the choices that were typed after them, on it
 * and its copies. Its choices, answer, topic and place stay, so a question
 * teachers use now stays shared. What the words were is kept on the row.
 * A row that has changed since it was looked up is left alone.
 *
 * @param {{ids: string[], before: string, after: string}} found  one entry of findTypedTwice()
 * @returns {string[]} the ids that were saved
 */
export function takeOutTypedChoices({ ids, before, after }) {
  return changeWords(ids, (row, question) => {
    if (question.text !== before) return null
    const { textJSON, ...rest } = question
    return {
      question: { ...rest, text: after },
      // As text: a document can hold lists inside lists, which Firestore refuses.
      wordsBefore: JSON.stringify({ text: before, ...(textJSON === undefined ? {} : { textJSON }) }),
    }
  })
}

/** Put the words back as they were. Returns the ids that were put back. */
export function putTypedChoicesBack({ ids, after }) {
  return changeWords(ids, (row, question) => (
    question.text === after && typeof row.wordsBefore === 'string'
      ? { question: { ...question, ...JSON.parse(row.wordsBefore) }, wordsBefore: deleteField() }
      : null
  ))
}

/** One transaction for all of them: a question and its copies change together or not at all. */
function changeWords(ids, change) {
  return runTransaction(db, async (tx) => {
    const refs = ids.map(id => doc(db, 'questionBank', id))
    const snaps = await Promise.all(refs.map(ref => tx.get(ref)))
    const done = []
    snaps.forEach((snap, i) => {
      const row = snap.exists() ? snap.data() : null
      const question = row && parseBankQuestion(row)
      const next = question && change(row, question)
      if (!next) return
      tx.update(refs[i], {
        ...contentFieldsOf(next.question, row), wordsBefore: next.wordsBefore, updatedAt: serverTimestamp(),
      })
      done.push(ids[i])
    })
    return done
  })
}
