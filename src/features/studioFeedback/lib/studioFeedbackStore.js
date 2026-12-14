// What this device remembers for the studio feedback pop-up: which items were
// made and not yet asked about, and which tools have already been asked.
// Decisions live in studioFeedbackCore.js; this file only reads and writes
// localStorage. Storage that fails reads as "already asked", so a broken
// storage never puts the card in front of someone on every visit.

// The signed-in uid comes from the Firebase app that firebase/config already
// started, rather than from importing firebase/config here: every studio
// imports this file, and their tests keep firebase/config out of jsdom.
import { getApp, getApps } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import {
  STUDIO_ITEM_MADE_EVENT,
  addPending,
  askedStorageKey,
  isStudioFeedbackTool,
  parsePending,
  pendingStorageKey,
  removePending,
} from './studioFeedbackCore'

export function readPending(uid, nowMs = Date.now()) {
  if (!uid) return {}
  try {
    return parsePending(localStorage.getItem(pendingStorageKey(uid)), nowMs)
  } catch {
    return {}
  }
}

function writePending(uid, value) {
  try {
    localStorage.setItem(pendingStorageKey(uid), JSON.stringify(value))
  } catch { /* ignore */ }
}

export function isAsked(uid, tool) {
  if (!uid) return true
  try {
    return localStorage.getItem(askedStorageKey(uid, tool)) === '1'
  } catch {
    return true
  }
}

/** Never ask about this tool again on this device, and drop its pending item. */
export function markAsked(uid, tool) {
  if (!uid) return
  try {
    localStorage.setItem(askedStorageKey(uid, tool), '1')
  } catch { /* ignore */ }
  writePending(uid, removePending(readPending(uid), tool))
}

/**
 * Called by a studio the moment a new item (lesson plan, scheme of work, …)
 * has been made. Starts the one-minute wait for the feedback card. Safe to
 * call every time: a tool already asked about, or already waiting, is left
 * alone. Never throws.
 */
export function noteStudioItemMade(tool) {
  try {
    const uid = getApps().length ? getAuth(getApp()).currentUser?.uid : null
    if (!uid || !isStudioFeedbackTool(tool) || isAsked(uid, tool)) return
    writePending(uid, addPending(readPending(uid), tool, Date.now()))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STUDIO_ITEM_MADE_EVENT, { detail: { tool } }))
    }
  } catch { /* the studio's own work must never fail on this */ }
}
