// The Firestore half of the studio feedback pop-up. One doc per teacher per
// tool in the existing `feedback` inbox: feedback/studio_{tool}_{uid}. The
// rules let the teacher create it once and read back only their own, so a
// second device can learn "already answered" with a single get.

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { buildStudioFeedback, studioFeedbackDocId } from '../lib/studioFeedbackCore'

/**
 * Has this teacher already rated this tool (on any device)? Unknown
 * (offline, denied) reads as "yes", so a failed read never asks twice.
 */
export async function hasSentStudioFeedback(tool, uid) {
  if (!tool || !uid) return true
  try {
    const snap = await getDoc(doc(db, 'feedback', studioFeedbackDocId(tool, uid)))
    return snap.exists()
  } catch {
    return true
  }
}

/** Save one rating. THROWS so the card can say it did not send. */
export async function sendStudioFeedback({ uid, tool, rating, comment, context }) {
  const payload = buildStudioFeedback({ uid, tool, rating, comment, context })
  if (!payload) throw new Error('Nothing to send')
  await setDoc(doc(db, 'feedback', studioFeedbackDocId(tool, uid)), {
    ...payload,
    createdAt: serverTimestamp(),
  })
  return payload
}
