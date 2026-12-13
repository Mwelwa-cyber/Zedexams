// Presence — the Firestore half of "who is online now" (decisions live in
// src/shared/utils/presenceCore.js).
//
//   presence/{uid}   { lastActiveAt }
//
// One tiny document per account, stamped by the signed-in browser while its
// tab is in view, and read only by admins. It holds nothing but the time: no
// page, no device, no location. It is a top-level collection (not a field on
// users/{uid}) so the stamp does not wake every listener on the profile
// document, and the account purge removes it (UID_DOC_COLLECTIONS in
// functions/accountDeletion.js).
//
// Best-effort throughout: a missed stamp costs a dot on an admin page; a
// thrown error here must never reach the person using the site.

import {
  Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { ONLINE_WINDOW_MS } from '../../shared/utils/presenceCore'

export const ONLINE_FETCH_LIMIT = 300

/** Stamp "this account is here now". Never throws. */
export async function markPresent(uid) {
  if (!uid) return false
  try {
    await setDoc(doc(db, 'presence', uid), { lastActiveAt: serverTimestamp() })
    return true
  } catch {
    return false
  }
}

/**
 * Accounts stamped within the window, newest first: [{ uid, lastActiveAt }].
 * Admin only (rules). THROWS, so the page can say it could not load rather
 * than "nobody online".
 */
export async function listOnlineNow({ windowMs = ONLINE_WINDOW_MS, now = Date.now() } = {}) {
  const since = Timestamp.fromMillis(now - windowMs)
  const snap = await getDocs(query(
    collection(db, 'presence'),
    where('lastActiveAt', '>=', since),
    orderBy('lastActiveAt', 'desc'),
    limit(ONLINE_FETCH_LIMIT),
  ))
  return snap.docs.map((d) => ({ uid: d.id, lastActiveAt: d.data().lastActiveAt || null }))
}
