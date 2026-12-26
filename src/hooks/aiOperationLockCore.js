// Pure core for useAiOperationLock.js — no React, no browser storage APIs, so
// this is unit-testable under plain `node` (same *Core.js split as
// assessmentDraftCore.js). The hook itself owns sessionStorage/BroadcastChannel
// I/O and calls these decision functions.
//
// Mirrors the server-side decision in functions/aiOperationsCore.js
// (decideReservationOutcome) closely enough on the ONE question that matters
// client-side: "is this a retry of the same logical request, or a new one?" —
// but this is only ever a cheap client-side hint. The server's own fingerprint
// check (functions/aiOperationsCore.js) is the authoritative one; a client
// that gets this wrong just wastes a round trip to a REJECTED /
// IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INPUT response, it can never bypass
// the server check.

import {serverMessage} from '../shared/utils/serverMessage.js'

export const AI_OP_STORAGE_PREFIX = 'zedexams:ai-op:'

/** `uid` only where the record outlives the visit (the Android app), because
 * the next person on that phone may be somebody else. */
export function storageKeyFor(lockKey, uid = '') {
  return `${AI_OP_STORAGE_PREFIX}${uid ? `${uid}:` : ''}${lockKey}`
}

// A generous ceiling so a genuinely abandoned pending record (tab left open
// for days) doesn't wedge the lock slot forever, WITHOUT ever expiring within
// any realistic retry/refresh/timeout window — expiring early here would
// violate "never mint a new key merely because the client timed out".
export const PENDING_RECORD_MAX_AGE_MS = 24 * 60 * 60 * 1000

// In the Android app the record is on the phone itself, so it survives Android
// closing the app during the wait. An hour is enough to come back to it.
export const APP_RECORD_MAX_AGE_MS = 60 * 60 * 1000

/** Stable (key-sorted) string form of an object, used only to compare
 * "is this the same logical request" — not a security boundary, so no
 * hashing needed (the real fingerprint check is server-side). */
export function stableFingerprint(fields) {
  const stringify = (value) => {
    if (value === undefined) return 'null'
    if (value === null || typeof value !== 'object') return JSON.stringify(value)
    if (Array.isArray(value)) return `[${value.map(stringify).join(',')}]`
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stringify(value[k])}`).join(',')}}`
  }
  return stringify(fields || {})
}

/**
 * Decide whether to reuse a persisted idempotency key or mint a fresh one.
 *
 * @param {Object} args
 * @param {{key:string,status:string,startedAt:number,fingerprint:string}|null} args.persisted
 * @param {string} args.fingerprint  Fingerprint of the CURRENT request about to be sent.
 * @param {number} args.now
 * @returns {{key:string|null, resumed:boolean}} `key:null` means the caller must mint a fresh UUID.
 */
export function resolveIdempotencyKey({persisted, fingerprint, now, maxAgeMs = PENDING_RECORD_MAX_AGE_MS}) {
  if (
    persisted &&
    persisted.status === 'pending' &&
    typeof persisted.key === 'string' &&
    persisted.fingerprint === fingerprint &&
    typeof persisted.startedAt === 'number' &&
    now - persisted.startedAt < maxAgeMs
  ) {
    return {key: persisted.key, resumed: true}
  }
  return {key: null, resumed: false}
}

/**
 * True when the server has definitely refused this key, so the next press must
 * mint a fresh one. The generators answer `failed-precondition` for exactly
 * that: a failure they will not retry, a used-up limit, or a key already spent
 * on different inputs. Nothing is running under the key in any of those, so a
 * new key cannot buy a second copy of a generation in progress. Every other
 * error (a timeout, a dropped connection, a busy provider) keeps the key.
 *
 * Studios wrap a failed call as `err.response = {ok: false, code}`.
 */
export function isTerminalServerRefusal(error) {
  const code = String(error?.code || error?.response?.code || '')
  return code.replace(/^functions\//, '') === 'failed-precondition'
}

/**
 * True when no answer came back at all: the internet dropped, the phone slept,
 * or the wait ran out. The server may have finished the document, so asking
 * again with the same key is the way to find out. The SDK gives such a failure
 * a bare code word for a message; a sentence means the server did answer.
 */
export function isLostConnection(error) {
  const code = String(error?.code || '').replace(/^functions\//, '')
  return ['internal', 'unavailable', 'deadline-exceeded'].includes(code) && !serverMessage(error)
}

/** A studio call the server answered with "this exact request is still running".
 * Most studios wrap the reply as `{ok, data}`; the one-question and one-section
 * edits return it bare. */
function isStillProcessing(outcome) {
  return outcome?.status === 'processing' ||
    (outcome?.ok === true && outcome?.data?.status === 'processing')
}

/**
 * Wait for a request the server already has in flight, by asking again with
 * the same key: that starts nothing new and costs nothing, and returns the
 * finished document once it exists. Without this the studio kept
 * "Generating…" on screen for good, because nothing was going to update it.
 *
 * 10 s stays inside the generators' per-minute limit; 18 asks is three
 * minutes. After that it throws in the studios' own error shape, and the key
 * is kept, so pressing the button again picks the same request up.
 */
export async function followProcessing({
  first, ask, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  intervalMs = 10_000, maxAsks = 18,
}) {
  let outcome = first
  for (let asks = 0; isStillProcessing(outcome); asks += 1) {
    if (asks >= maxAsks) {
      const message = 'This is still being made. Please try again in a minute.'
      const err = new Error(message)
      err.code = 'still-processing'
      err.response = {ok: false, error: message}
      throw err
    }
    await sleep(intervalMs)
    outcome = await ask()
  }
  return outcome
}

export function buildPendingRecord({key, fingerprint, now}) {
  return {key, status: 'pending', fingerprint, startedAt: now}
}
