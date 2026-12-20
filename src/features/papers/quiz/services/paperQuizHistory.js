/**
 * The learner's own past attempts at one paper — what the cover's best-score
 * card is built from.
 *
 * A direct Firestore read rather than a callable: `paperQuizAttempts` is
 * owner-readable by rule, the query is indexed, and a callable would add a
 * cold start to the cover, which is the screen a learner is deciding on.
 * Writes are a different matter and go nowhere near here — every one of them
 * is server-side (see the rules block: client writes are denied outright).
 */

import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { db } from '../../../../firebase/config'
import { HISTORY_STATUSES, countsForHistory, newestFirst, summarizeAttempts } from '../lib/attemptHistory'

const ATTEMPTS = 'paperQuizAttempts'

/**
 * Finished exam attempts for one learner on one paper, newest first: those
 * handed in, and those the clock ended that the server marked
 * (`countsForHistory` in ../lib/attemptHistory.js says which).
 *
 * Bounded at 20. The card shows a personal best and a count; a learner with
 * more than twenty attempts at one paper has a best inside the last twenty
 * with near-certainty, and reading a hundred documents to render one number on
 * a cover screen is not a trade worth making on a Zambian connection.
 *
 * One equality read per status, each ordered by `startedAtMs` so it rides the
 * same composite index the server's live-attempt lookup needs (learnerId,
 * paperId, status, startedAtMs) — no new index.
 */
export async function listPaperAttempts(uid, paperId, { max = 20 } = {}) {
  if (!uid || !paperId) return []
  try {
    const reads = await Promise.all(HISTORY_STATUSES.map((status) => getDocs(query(
      collection(db, ATTEMPTS),
      where('learnerId', '==', uid),
      where('paperId', '==', paperId),
      where('status', '==', status),
      orderBy('startedAtMs', 'desc'),
      limit(max),
    ))))
    const rows = reads.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    return newestFirst(rows.filter(countsForHistory), max)
  } catch (err) {
    // A failed read hides the card. It must never block the cover: the whole
    // screen exists to get a learner into a paper, and "we could not load your
    // history" is not a reason to stop them.
    console.warn('[paperQuiz] attempt history unavailable', err?.message || err)
    return []
  }
}

// The card's three facts are worked out in ../lib/attemptHistory.js (pure,
// node-tested) and re-exported here, where the page has always imported them.
export { summarizeAttempts }

/**
 * Everything the Papers list needs for its per-paper pills ("Best 68%",
 * "Question 12"), in four owner-only reads made once per visit: finished exam
 * attempts (handed in, and marked ones the clock ended), attempts under way,
 * and practice resume cursors. All four are equality-only queries, so they
 * need no composite index.
 *
 * Bounded: a learner with more than 300 finished attempts still gets a best on
 * the papers inside the 300 read. Any read that fails comes back empty, and the
 * list shows "New" rather than an error: the pills are a hint, the list is the
 * point.
 */
export async function listMyPaperRecord(uid) {
  if (!uid) return { submitted: [], live: [], practice: [] }
  const read = async (q, label) => {
    try {
      const snap = await getDocs(q)
      return snap.docs.map((d) => d.data())
    } catch (err) {
      console.warn(`[paperQuiz] ${label} unavailable`, err?.message || err)
      return []
    }
  }
  const [submitted, expired, live, practice] = await Promise.all([
    read(query(collection(db, ATTEMPTS), where('learnerId', '==', uid), where('status', '==', 'submitted'), limit(300)), 'finished attempts'),
    read(query(collection(db, ATTEMPTS), where('learnerId', '==', uid), where('status', '==', 'expired'), limit(300)), 'timed-out attempts'),
    read(query(collection(db, ATTEMPTS), where('learnerId', '==', uid), where('status', '==', 'in_progress'), limit(50)), 'live attempts'),
    read(query(collection(db, 'practiceProgress'), where('learnerId', '==', uid), limit(300)), 'practice progress'),
  ])
  // `submitted` keeps its name for the list's sake: it is every finished exam
  // that counts as a result, including a marked one the clock ended.
  return { submitted: [...submitted, ...expired].filter(countsForHistory), live, practice }
}
