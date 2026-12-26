/**
 * Which account this device's push token is filed under, and how it is given
 * up when that person signs out. Shared by the web path (fcm.js) and the
 * Android path (nativePush.js), which only differ in how a token is deleted.
 *
 * Without this, a token stayed on users/{uid}.fcmTokens after sign-out, so the
 * next person on a shared phone kept getting the last person's notifications.
 *
 * The {uid, token} pair is remembered on the device because the signed-out
 * cases (a session that expired, a deleted account) can no longer read or write
 * the profile: there the token itself is deleted, and the server drops a dead
 * token the next time it tries to send to it. Remembering it also means a
 * visitor who never turned push on is never asked for a token here.
 *
 * On Android a delete is only a request: the plugin answers before it is done,
 * and says nothing when it fails with no internet. So there the pair is
 * forgotten only once the profile no longer holds the token, or the phone has
 * handed out a different one (rememberPushToken); until then the next sign-in
 * finishes the job. `deleteDeviceToken` answers true when the delete is certain.
 */

import { arrayRemove, doc, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase/config'

const STORAGE_KEY = 'zedexams:push-token'

// Signing out must never hang on this.
const RELEASE_WAIT_MS = 2500
// How long a new registration waits for an earlier release to settle, so a slow
// delete cannot take out the token just issued to the next account.
const SETTLE_WAIT_MS = 30_000

let deleting = null

function readRegistered() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    return value?.uid && value?.token ? value : null
  } catch { return null }
}

/** Record that this device's token now belongs to `uid`. */
export function rememberPushToken(uid, token) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ uid, token })) } catch { /* private mode / quota */ }
}

/** Forget the pair, unless another account has registered since. */
function forgetPushToken({ uid, token }) {
  const now = readRegistered()
  if (now?.uid !== uid || now?.token !== token) return
  try { localStorage.removeItem(STORAGE_KEY) } catch { /* private mode */ }
}

/** The token this device still has filed under somebody other than `uid`, or null. */
export function tokenOfAnother(uid) {
  const registered = readRegistered()
  return registered && registered.uid !== uid ? registered.token : null
}

function within(promise, ms) {
  let timer
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, ms) })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

function deleteOnce(deleteDeviceToken, registered) {
  if (!deleting) {
    deleting = Promise.resolve()
      .then(deleteDeviceToken)
      .then((certain) => { if (certain) forgetPushToken(registered); return true })
      // Offline, usually. The record stays, so the next sign-out or the next
      // account's registration tries again.
      .catch((err) => { console.warn('[push] could not release this device:', err?.message || err); return false })
      .finally(() => { deleting = null })
  }
  return deleting
}

/**
 * Give up this device's token. `uid` is the account signing out, passed only
 * while it is still signed in (its profile can then be updated); omit it once
 * the session has ended. Never throws, never takes longer than a few seconds.
 */
export function releasePushToken(deleteDeviceToken, uid = null) {
  const registered = readRegistered()
  if (!registered) return Promise.resolve()
  const work = [deleteOnce(deleteDeviceToken, registered)]
  if (uid && uid === registered.uid) {
    work.push(
      updateDoc(doc(db, 'users', uid), { fcmTokens: arrayRemove(registered.token) })
        .then(() => work[0]).then((asked) => { if (asked) forgetPushToken(registered) }),
    )
  }
  return within(Promise.allSettled(work), RELEASE_WAIT_MS).then(() => undefined)
}

/**
 * Call before asking for a token for `uid`: waits for a release in progress,
 * and finishes one that failed earlier, so this account gets a token of its own
 * rather than the last person's.
 */
export async function settlePushToken(deleteDeviceToken, uid) {
  if (deleting) await within(deleting, SETTLE_WAIT_MS)
  const registered = readRegistered()
  if (registered && registered.uid !== uid) {
    await within(deleteOnce(deleteDeviceToken, registered), SETTLE_WAIT_MS)
  }
}
