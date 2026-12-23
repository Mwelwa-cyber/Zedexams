/**
 * Admin actions for the Central Question Bank review queue (/admin/question-review).
 *
 * These writes flip the server-owned review fields (reviewStatus, masterEligible,
 * duplicateOf). firestore.rules allow them because the caller is an admin
 * (isAdmin() update branch). Teachers can never reach these.
 */

import {
  collection, query, where, limit, getDocs, doc, getDoc, updateDoc,
  serverTimestamp, increment, writeBatch, orderBy, startAfter, documentId,
  getCountFromServer,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { parseBankQuestion, bumpQuestionUsage } from '../../../utils/questionBankService'
import { bankPreview, REVIEW_STATUS } from '../../../utils/questionBankCore.js'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import { canEditAsPlainText, plainTextInShapeOf } from './reviewQueueCore'

export const QUEUE_LIMIT = 200
const QUEUE_STATUSES = ['needs_admin', 'duplicate']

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
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    rows.sort((a, b) => (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0))
    return {
      rows,
      error: null,
      cursor: snap.docs.length ? snap.docs[snap.docs.length - 1].id : cursor,
      done: snap.docs.length < pageSize,
    }
  } catch (err) {
    console.error('loadReviewQueue failed', err)
    return { rows: [], error: err?.message || 'Could not load the review queue.', cursor, done: true }
  }
}

/** How many questions are waiting in all (one aggregate read), or null if it can't be counted. */
export async function countReviewQueue() {
  try {
    const snap = await getCountFromServer(queueQuery())
    return snap.data().count
  } catch (err) {
    console.warn('countReviewQueue failed', err)
    return null
  }
}

/** Approve a question into the Master Bank. */
export async function approveQuestion(id, adminUid) {
  await updateDoc(doc(db, 'questionBank', id), {
    reviewStatus: 'approved',
    masterEligible: true,
    duplicateOf: null,
    similarity: null,
    reviewedBy: adminUid || null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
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

// Statuses that mean "captured but not yet in the Master Bank" — these are the
// ones a bulk-approve sweeps into the bank. (We deliberately skip rejected /
// archived / private_saved / merged / already-approved.)
//
// 'duplicate' is deliberately NOT here: those are copies Qix flagged that are
// still waiting on a human verdict, so sweeping them in would push confirmed
// duplicates straight into the shared Master Bank.
const APPROVABLE_STATUSES = ['pending_review', 'needs_admin']

/**
 * Approve every still-pending question owned by this admin into the Master Bank
 * in one sweep. This is the "the AI reviewer left my import waiting — push them
 * live now" button: after the one-click import, the captured rows sit at
 * `pending_review` until Qix (or an admin) approves them, so until then the
 * teacher bank shows "0 from the Master Bank". This flips them in batches.
 *
 * Scoped to `ownerId == adminUid` so it only touches the admin's own captures
 * (e.g. the import backfill), never another teacher's private pending questions.
 * Returns { approved, error }. Calls onProgress({ approved }) as it goes.
 */
export async function bulkApproveOwnedPending(adminUid, onProgress) {
  if (!adminUid) return { approved: 0, error: 'Missing admin id.' }
  try {
    const snap = await getDocs(query(
      collection(db, 'questionBank'),
      where('ownerId', '==', adminUid),
    ))
    const pending = snap.docs.filter(d => APPROVABLE_STATUSES.includes(d.data()?.reviewStatus))
    let approved = 0
    // Firestore writeBatch caps at 500 ops; chunk well under that.
    const CHUNK = 400
    for (let i = 0; i < pending.length; i += CHUNK) {
      const batch = writeBatch(db)
      for (const d of pending.slice(i, i + CHUNK)) {
        batch.update(d.ref, {
          reviewStatus: 'approved',
          masterEligible: true,
          duplicateOf: null,
          similarity: null,
          reviewedBy: adminUid,
          reviewedAt: serverTimestamp(),
          reviewNotes: 'Bulk-approved by admin',
          updatedAt: serverTimestamp(),
        })
      }
      await batch.commit()
      approved += Math.min(CHUNK, pending.length - i)
      onProgress?.({ approved })
    }
    return { approved, error: null }
  } catch (err) {
    console.error('bulkApproveOwnedPending failed', err)
    return { approved: 0, error: err?.message || 'Bulk approve failed.' }
  }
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
