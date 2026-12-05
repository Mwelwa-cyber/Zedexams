// Login sessions — the Firestore half (browser-only IO; decisions live in
// src/shared/utils/loginSessionCore.js).
//
//   users/{uid}/loginSessions/{sessionId}
//
// One document per sign-in, written by the signed-in browser. A subcollection
// of `users/{uid}` on purpose: the account purge already does a
// recursiveDelete on that document, so a deleted account takes its sign-in
// record with it without a new line in accountDeletion.js.
//
// What lives where on the device:
//   zedexams:device-id        stable per browser install — "this laptop"
//   zedexams:login-session    { uid, sessionId, signInTime, lastBeat } — the
//                              session this browser is currently recording into
//
// Nothing here may block or fail a sign-in or a sign-out: every function is
// best-effort and the callers swallow rejections. A missing record costs a row
// in a list; a thrown error here would cost somebody their login.

import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { isNativePlatform } from '../../utils/runtime'
import { readJson, readString, removeKey, writeJson, writeString } from '../../shared/utils/safeStorage'
import {
  SESSION_FETCH_LIMIT,
  isValidSessionId,
  parseUserAgent,
  shouldHeartbeat,
  signInMethodOf,
} from '../../shared/utils/loginSessionCore'

const DEVICE_KEY = 'zedexams:device-id'
const SESSION_KEY = 'zedexams:login-session'

const sessionsRef = (uid) => collection(db, 'users', uid, 'loginSessions')
const sessionRef = (uid, sessionId) => doc(db, 'users', uid, 'loginSessions', sessionId)

// Session and device ids identify a record and are the handle another device
// uses to sign this one out, so they come from the platform CSPRNG or not at
// all — there is deliberately no Math.random fallback. Returns null when no
// secure source exists, and the callers then record nothing.
function randomId() {
  try {
    if (typeof crypto !== 'undefined') {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
      if (typeof crypto.getRandomValues === 'function') {
        const bytes = crypto.getRandomValues(new Uint8Array(16))
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      }
    }
  } catch { /* no secure source */ }
  return null
}

export function getDeviceId() {
  const existing = readString(DEVICE_KEY)
  if (isValidSessionId(existing)) return existing
  const fresh = randomId()
  if (fresh) writeString(DEVICE_KEY, fresh)
  return fresh
}

/** The session id this browser is recording into for `uid`, or null. */
export function getCurrentSessionId(uid) {
  const stored = readJson(SESSION_KEY)
  return stored && stored.uid === uid && isValidSessionId(stored.sessionId) ? stored.sessionId : null
}

async function describeSignIn(user) {
  let provider = null
  try {
    provider = (await user.getIdTokenResult()).signInProvider
  } catch { /* fall back to the linked list below */ }
  const nav = typeof navigator !== 'undefined' ? navigator : {}
  return {
    ...parseUserAgent({
      userAgent: nav.userAgent,
      maxTouchPoints: nav.maxTouchPoints,
      native: isNativePlatform(),
    }),
    method: signInMethodOf(provider || user.providerData),
  }
}

// A device holds one live session. A fresh sign-in on it retires the earlier
// ones, or signing out by timeout and back in would stack "Chrome on Windows"
// rows that never go away. Best-effort: the list also folds duplicates itself.
async function retireOlderSessions(uid, deviceId, keepId) {
  const snap = await getDocs(query(sessionsRef(uid), where('deviceId', '==', deviceId), limit(20)))
  await Promise.allSettled(
    snap.docs
      .filter((d) => d.id !== keepId && !d.data().endedAt && !d.data().revokedAt)
      .map((d) => updateDoc(d.ref, { endedAt: serverTimestamp() })),
  )
}

/**
 * Called once the teacher shell is up: records this sign-in the first time it
 * is seen, and thereafter touches `lastSeenAt` at most every quarter hour.
 * "The same sign-in" is the account's `lastSignInTime` — it moves on every real
 * sign-in and not on a token refresh.
 */
export async function syncLoginSession(user, { now = Date.now() } = {}) {
  if (!user?.uid) return null
  const uid = user.uid
  const signInTime = user.metadata?.lastSignInTime || ''
  const stored = readJson(SESSION_KEY)

  if (
    stored && stored.uid === uid && stored.signInTime === signInTime
    && isValidSessionId(stored.sessionId)
  ) {
    if (!shouldHeartbeat(stored.lastBeat, now)) return stored.sessionId
    try {
      await updateDoc(sessionRef(uid, stored.sessionId), { lastSeenAt: serverTimestamp() })
      writeJson(SESSION_KEY, { ...stored, lastBeat: now })
      return stored.sessionId
    } catch (err) {
      // Only a missing document means "record this sign-in afresh"; a network
      // or permission failure is retried by the next heartbeat.
      if (err?.code !== 'not-found') return stored.sessionId
    }
  }

  const sessionId = randomId()
  const deviceId = getDeviceId()
  if (!sessionId || !deviceId) return null // no secure randomness: record nothing
  const info = await describeSignIn(user)
  await setDoc(sessionRef(uid, sessionId), {
    deviceId,
    browser: info.browser,
    os: info.os,
    deviceKind: info.deviceKind,
    native: info.native,
    method: info.method,
    signedInAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
    endedAt: null,
    revokedAt: null,
  })
  writeJson(SESSION_KEY, { uid, sessionId, signInTime, lastBeat: now })
  retireOlderSessions(uid, deviceId, sessionId).catch(() => null)
  return sessionId
}

/**
 * Calls `onRevoked` if another of the teacher's devices removes THIS one.
 * Returns the unsubscribe. A listener error is swallowed: losing the watch
 * means a remote sign-out lands on the next page load instead of at once.
 */
export function watchSessionRevocation(uid, sessionId, onRevoked) {
  if (!uid || !isValidSessionId(sessionId)) return () => {}
  return onSnapshot(
    sessionRef(uid, sessionId),
    (snap) => {
      if (snap.exists() && snap.data().revokedAt) onRevoked()
    },
    () => {},
  )
}

/** Forget the stored session so the next sign-in on this browser records a new one. */
export function forgetStoredSession() {
  removeKey(SESSION_KEY)
}

/**
 * Marks this browser's session as signed out. Called from logout; never throws
 * and never waits longer than `timeoutMs`, because signing out must not hang on
 * a flaky connection.
 */
export async function endCurrentSession(uid, { timeoutMs = 1500 } = {}) {
  const sessionId = uid ? getCurrentSessionId(uid) : null
  forgetStoredSession()
  if (!sessionId) return
  try {
    await Promise.race([
      updateDoc(sessionRef(uid, sessionId), { endedAt: serverTimestamp() }),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ])
  } catch { /* best-effort */ }
}

/** Newest sign-ins first: `[{ id, data }]` for buildSessionLists. */
export async function listLoginSessions(uid) {
  const snap = await getDocs(
    query(sessionsRef(uid), orderBy('signedInAt', 'desc'), limit(SESSION_FETCH_LIMIT)),
  )
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }))
}

/** Sign out another device. It acts on it the next time it is online and open. */
export function revokeLoginSession(uid, sessionId) {
  return updateDoc(sessionRef(uid, sessionId), { revokedAt: serverTimestamp() })
}

export async function revokeLoginSessions(uid, sessionIds) {
  const results = await Promise.allSettled(sessionIds.map((id) => revokeLoginSession(uid, id)))
  return results.filter((r) => r.status === 'rejected').length
}
