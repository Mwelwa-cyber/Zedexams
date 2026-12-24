/**
 * Visual Studio picture-cost report.
 *
 * Reads the server-written `aiGenerationLog` (one row per made picture) and
 * rolls up an ESTIMATED spend. The log doesn't store a price, so cost is
 * estimated from the service — good enough for "where is the picture money
 * going", not an invoice.
 *
 * The pure roll-up lives in visualCostReportCore.js (unit-tested under node);
 * this module adds the Firestore read (admin-only via rules).
 */

import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import { aggregateImageCosts } from './visualCostReportCore'

/**
 * Admin: the newest `max` pictures, added up. `complete` is false when there
 * are older ones that were not read. Throws when it could not look.
 */
export async function fetchImageCostReport({ max = 1000 } = {}) {
  const snap = seenOrThrow(await getDocs(query(
    collection(db, 'aiGenerationLog'),
    orderBy('createdAt', 'desc'),
    limit(max),
  )))
  const logs = snap.docs.map((d) => d.data()).filter((x) => String(x?.tool || '') === 'diagram')
  return { ...aggregateImageCosts(logs), complete: snap.size < max }
}
