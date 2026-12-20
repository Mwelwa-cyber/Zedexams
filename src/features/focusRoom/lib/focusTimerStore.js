/**
 * The Focus room timer, kept in the device's storage (`zs:focus:timer`) so it
 * keeps running while the learner moves to another page, refreshes, or locks
 * the phone. Every change is written here and announced with a window event
 * (and, for other tabs, the browser's own `storage` event).
 *
 * Settling a phase that has run out happens in ONE place, `settleStoredTimer`,
 * which re-reads storage first and only acts if the stored end time is still
 * the one it read. Two screens (the Focus room and the app-wide timer pill)
 * or two tabs may both notice the same end; only the first settles it, so a
 * session is counted once.
 */
import { readJson, writeJson } from '../../../shared/utils/safeStorage.js'
import { initialTimer, normalizeTimer, settleTimer } from './focusRoomCore.js'

export const TIMER_KEY = 'zs:focus:timer'
export const TIMER_EVENT = 'zs:focus-timer-change'
export const CUE_EVENT = 'zs:focus-cue'

export function readTimer() {
  return normalizeTimer(readJson(TIMER_KEY, null) || initialTimer())
}

export function writeTimer(state) {
  const clean = normalizeTimer(state)
  writeJson(TIMER_KEY, clean)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(TIMER_EVENT, { detail: clean })) } catch { /* old browser */ }
  }
  return clean
}

/** Change the timer with `fn(state)`; returns the new state. */
export function updateTimer(fn) {
  return writeTimer(fn(readTimer()))
}

/**
 * Settle the stored timer if its phase has run out. Returns the settle event
 * (see focusRoomCore.settleTimer) to the ONE caller that settled it, else null.
 */
export function settleStoredTimer(now = Date.now()) {
  const before = readTimer()
  const out = settleTimer(before, now)
  if (!out) return null
  // Re-read: another screen or tab may have settled it a moment ago.
  const again = readTimer()
  if (!again.running || again.endsAt !== before.endsAt) return null
  writeTimer(out.state)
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
