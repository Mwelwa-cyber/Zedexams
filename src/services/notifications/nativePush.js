/**
 * Native (Capacitor / Android) push registration — the counterpart to the
 * web-push helpers in src/services/notifications/fcm.js.
 *
 * The web build reaches FCM through `firebase/messaging` + a VAPID key + a
 * service worker. None of that exists inside the Capacitor WebView: web push
 * APIs are absent and the SW is never registered. Android instead uses the
 * native Firebase Messaging SDK, surfaced to JS by the
 * `@capacitor-firebase/messaging` plugin. This module drives that plugin to:
 *
 *   1. request the OS notification permission (Android 13+ POST_NOTIFICATIONS),
 *   2. fetch the device's native FCM token, and
 *   3. persist it to users/{uid}.fcmTokens — the SAME array the web tokens land
 *      in, so the server-side sender (functions/notifications/sendPushToUser.js)
 *      multicasts to web + native devices with one call and prunes dead tokens
 *      of either kind.
 *
 * The plugin is resolved at runtime via `nativePlugin('FirebaseMessaging')`
 * (see runtime.js) so the web bundle never imports the package. Every entry
 * point is a graceful no-op on the web / when the plugin isn't registered.
 *
 * Background/killed-app delivery is handled entirely by the OS: an FCM message
 * carrying a `notification` block is rendered in the Android system tray
 * automatically. This module only has to make sure a valid token is on record.
 */

import { arrayUnion, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase/config'
import { nativePlugin } from '../../utils/runtime'
import { capture } from '../../utils/analytics'
import { phoneNotificationState } from './phoneNotifications'
import { releasePushToken, rememberPushToken, settlePushToken, tokenOfAnother } from './pushDeviceToken'

// The uid whose token the tokenReceived listener should persist on rotation.
let currentUid = null
let listenerBound = false

function plugin() {
  return nativePlugin('FirebaseMessaging')
}

// Answers nothing: the plugin does not wait for the delete (pushDeviceToken).
async function deleteNativeToken() {
  await plugin()?.deleteToken()
}

/** True only when running native AND the messaging plugin is registered. */
export function isNativePushSupported() {
  return Boolean(plugin())
}

// Map the plugin's PermissionState ('prompt'|'prompt-with-rationale'|'granted'|
// 'denied') to the web Notification tri-state the shared UI expects.
function mapPermission(receive) {
  if (receive === 'granted') return 'granted'
  if (receive === 'denied') return 'denied'
  return 'default'
}

/**
 * The phone's answer now, as a web tri-state ('granted'|'denied'|'default'), or
 * 'unsupported'. On Android 12 and older the plugin always says 'granted', so
 * the phone's own setting is asked too (phoneNotifications).
 */
async function settledPermission(receive) {
  const asked = mapPermission(receive)
  if (asked === 'granted' && (await phoneNotificationState()) === 'denied') return 'denied'
  return asked
}

export async function nativePushPermission() {
  const p = plugin()
  if (!p) return 'unsupported'
  try { return await settledPermission((await p.checkPermissions())?.receive) } catch { return 'default' }
}

// With no internet Firestore keeps the write on the phone and sends it later;
// nobody should wait for that at a switch.
const PERSIST_WAIT_MS = 6000

async function persistToken(uid, token) {
  if (!uid || !token) return null
  // Before the write, so a sign-out that comes first still gives the token up.
  rememberPushToken(uid, token)
  try {
    const write = updateDoc(doc(db, 'users', uid), {
      fcmTokens: arrayUnion(token),
      fcmTokensUpdatedAt: serverTimestamp(),
    })
    let timer
    await Promise.race([write, new Promise((resolve) => { timer = setTimeout(resolve, PERSIST_WAIT_MS) })])
      .finally(() => clearTimeout(timer))
    // The "native push is actually working" signal — mirrors the web path in
    // fcm.js. No token value is sent, only the platform.
    capture('push_token_registered', { platform: 'native' })
    return token
  } catch (err) {
    // Same rationale as the web path: a failed persist is non-fatal, we retry
    // on the next sign-in via refreshNativeTokenIfGranted.
    console.warn('[nativePush] persist token failed:', (err && err.message) || err)
    capture('push_token_failed', { platform: 'native', reason: 'persist_failed' })
    return null
  }
}

// The device's token for `uid`. After somebody else signed out, Android may still
// hand out their token for a moment (or for good, with no internet): that one is
// never filed under the next person, or they would get the last one's messages.
const OLD_TOKEN_TRIES = 4
const OLD_TOKEN_WAIT_MS = 1500
async function tokenFor(p, uid) {
  await settlePushToken(deleteNativeToken, uid)
  const old = tokenOfAnother(uid)
  for (let i = 0; i < OLD_TOKEN_TRIES; i += 1) {
    if (i > 0) await new Promise((resolve) => { setTimeout(resolve, OLD_TOKEN_WAIT_MS) })
    const token = (await p.getToken())?.token || null
    if (token !== old) return token
  }
  capture('push_token_failed', { platform: 'native', reason: 'old_token' })
  return null
}

// FCM tokens rotate; the plugin emits `tokenReceived` when that happens. Bind
// once and re-persist against whichever uid is currently signed in.
async function ensureTokenListener(p) {
  if (listenerBound) return
  listenerBound = true
  try {
    await p.addListener('tokenReceived', (event) => {
      const token = event && event.token
      if (currentUid && token && token !== tokenOfAnother(currentUid)) persistToken(currentUid, token)
    })
  } catch (err) {
    console.warn('[nativePush] token listener bind failed:', (err && err.message) || err)
  }
}

async function registerNativeToken(p, uid) {
  await ensureTokenListener(p)
  try {
    const token = await tokenFor(p, uid)
    // Signed out, or somebody else signed in, while we waited.
    if (currentUid !== uid) return null
    return await persistToken(uid, token)
  } catch (err) {
    console.warn('[nativePush] getToken failed:', (err && err.message) || err)
    capture('push_token_failed', { platform: 'native', reason: 'get_token_failed' })
    return null
  }
}

/**
 * Prompt for the OS notification permission and, on grant, register the native
 * FCM token. Returns the resulting web-tri-state permission, or 'error'. Mirrors
 * fcm.requestPushPermission for the native platform.
 */
export async function requestNativePushPermission(uid) {
  const p = plugin()
  if (!p) return 'unsupported'
  if (uid) currentUid = uid
  let receive = 'denied'
  try {
    const res = await p.requestPermissions()
    receive = (res && res.receive) || 'denied'
  } catch (err) {
    console.warn('[nativePush] requestPermissions failed:', (err && err.message) || err)
  }
  const permission = await settledPermission(receive)
  if (permission === 'granted') {
    // Allowed, but with no token there is nowhere to deliver: 'error', as on
    // the web (fcm.requestPushPermission).
    if (!(await registerNativeToken(p, uid))) return 'error'
  } else if (permission === 'denied') {
    capture('push_permission_denied', { platform: 'native' })
  }
  return permission
}

/**
 * Clear the uid the tokenReceived listener persists against. Called on sign-out
 * so that, on a shared device, an FCM token that rotates during the signed-out
 * window is NOT re-attributed to the user who just left — the listener becomes a
 * no-op until the next sign-in sets a fresh uid. Closes a cross-user delivery
 * gap (rotated token written to the previous user's fcmTokens). Also deletes the
 * device token if the sign-out did not get to release it.
 */
export function clearNativePushUser() {
  currentUid = null
  releasePushToken(deleteNativeToken)
}

/**
 * Sign-out while the session is still good: take the token off the profile and
 * delete it. The uid is forgotten first, so the replacement token Android may
 * issue straight away is not filed under the person leaving.
 */
export function releaseNativePushToken(uid) {
  currentUid = null
  return releasePushToken(deleteNativeToken, uid)
}

/**
 * Silent re-register on sign-in: if the user already granted permission in a
 * previous session, fetch a fresh token and persist it. Never prompts. Mirrors
 * fcm.refreshTokenIfGranted for the native platform.
 */
export async function refreshNativeTokenIfGranted(uid) {
  const p = plugin()
  if (!p || !uid) return null
  currentUid = uid
  if ((await nativePushPermission()) !== 'granted') return null
  return registerNativeToken(p, uid)
}
