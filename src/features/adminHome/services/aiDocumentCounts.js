import { collection, getCountFromServer, or, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'

/**
 * How many AI documents there are, and how many need a look. Counted by the
 * database: the dashboard used to read the newest 200 whole documents and
 * print "200" for ever.
 *
 * A failed one stops counting once an admin marks it resolved, the same rule
 * as `isUnresolvedFailure` (utils/generationsSummary.js).
 */
export async function countAiDocuments() {
  const docs = collection(db, 'aiGenerations')
  const count = async (...parts) => (await getCountFromServer(parts.length ? query(docs, ...parts) : docs)).data().count
  const failedOnly = where('status', '==', 'failed')
  const [total, flagged, failed, resolved] = await Promise.all([
    count(),
    count(or(where('status', '==', 'flagged'), where('visibility', '==', 'flagged_for_review'))),
    count(failedOnly),
    count(failedOnly, where('adminResolved', '==', true)),
  ])
  return { total, flagged, failed: Math.max(0, failed - resolved) }
}
