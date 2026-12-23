/**
 * The Focus room timer, kept in the device's storage (`zs:focus:timer`) so it
 * keeps running while the learner moves to another page, refreshes, or locks
 * the phone. Every change is written here and announced with a window event
 * (and, for other tabs, the browser's own `storage` event).
 *
 * The timer belongs to one account (`zs:focus:timer:{uid}`). A phone is often
 * shared: with one timer for the device, a session one learner started was
 * credited to whoever was signed in when it ended. Now each learner's timer
 * waits for them and is settled when they are back.
 *
 * Settling a phase that has run out happens in ONE place, `settleStoredTimer`,
 * which re-reads storage first and only acts if the stored end time is still
 * the one it read. Two screens (the Focus room and the app-wide timer pill)
 * or two tabs may both notice the same end; only the first settles it, so a
 * session is counted once.
 */
import { readJson, removeKey, writeJson } from '../../../shared/utils/safeStorage.js'
import { initialTimer, normalizeTimer, settleTimer } from './focusRoomCore.js'

export const TIMER_KEY = 'zs:focus:timer'
export const TIMER_EVENT = 'zs:focus-timer-change'
export const CUE_EVENT = 'zs:focus-cue'

/** The storage key for one account's copy of `base`. */
export function ownedKey(base, uid) {
  return uid ? `${base}:${uid}` : base
}

/**
 * Read one account's copy of `base`. A value saved before these keys had an
 * owner is handed, once, to the first account that reads it.
 */
export function readOwned(base, uid) {
  const own = readJson(ownedKey(base, uid), null)
  if (!uid) return own
  const unowned = readJson(base, null)
  if (unowned == null) return own
  removeKey(base)
  if (own != null) return own
  writeJson(ownedKey(base, uid), unowned)
  return unowned
}

export function readTimer(uid = null) {
  return normalizeTimer(readOwned(TIMER_KEY, uid) || initialTimer())
}

export function writeTimer(state, uid = null) {
  const clean = normalizeTimer(state)
  writeJson(ownedKey(TIMER_KEY, uid), clean)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(TIMER_EVENT, { detail: clean })) } catch { /* old browser */ }
  }
  return clean
}

/** Change this account's timer with `fn(state)`; returns the new state. */
export function updateTimer(fn, uid = null) {
  return writeTimer(fn(readTimer(uid)), uid)
}

/**
 * Settle the stored timer if its phase has run out. Returns the settle event
 * (see focusRoomCore.settleTimer) to the ONE caller that settled it, else null.
 */
export function settleStoredTimer(now = Date.now(), uid = null) {
  const before = readTimer(uid)
  const out = settleTimer(before, now)
  if (!out) return null
  // Re-read: another screen or tab may have settled it a moment ago.
  const again = readTimer(uid)
  if (!again.running || again.endsAt !== before.endsAt) return null
  writeTimer(out.state, uid)
  return out
}

/** Tell every open screen that a cue happened, so each can show its words. */
export function announceCue(cue, late = false) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  try { window.dispatchEvent(new CustomEvent(CUE_EVENT, { detail: { cue, late } })) } catch { /* old browser */ }
}

/** A new session id: letters and digits only, so it is safe as a document id. */
let fallbackCounter = 0

export function newSessionId(now = Date.now()) {
  let rand = ''
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = c.getRandomValues(new Uint8Array(6))
    rand = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('')
  } else {
    // No Web Crypto (very old engine): the time plus a counter still makes the
    // id unique on this device, which is all a session id needs.
    fallbackCounter += 1
    rand = fallbackCounter.toString(36)
  }
  return `f${now.toString(36)}${rand}`.replace(/[^A-Za-z0-9]/g, '').slice(0, 40)
}
