/**
 * src/utils/playBillingRestore.js
 *
 * Keeps a Google Play plan in step by itself. NativePlayBillingSync calls it a
 * few seconds after sign-in, when the app comes back to the front and when the
 * internet returns. It sends what the Google account owns to
 * verifyGooglePlayPurchase, which opens a payment that was interrupted, moves
 * the date on after a renewal, and lapses a plan Google reports ended. The
 * users/{uid} listener in AuthContext shows any change. Downgrades only ever
 * happen server-side.
 */

import { capture } from './analytics'

/** After a check that worked, coming back to the app checks again only this often. */
export const CHECK_EVERY_MS = 10 * 60 * 1000

const checkedAt = new Map() // uid -> time of the last check that WORKED
const reported = new Set()
let running = false
let unsettled = false

/**
 * A payment whose end we do not know (still pending, or not confirmed by our
 * server). Until a check finds an open plan, every return to the app checks.
 */
export function noteUnsettledPlayPurchase() {
  unsettled = true
}

export async function maybeRestorePlayPurchases(uid, now = Date.now()) {
  if (!uid || running) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if (!unsettled && now - (checkedAt.get(uid) ?? -Infinity) < CHECK_EVERY_MS) return
  running = true
  try {
    const { restorePlayPlan } = await import('./playBilling')
    const answer = await restorePlayPlan()
    if (answer.kind === 'failed') {
      // Not marked as done, so the next return to the app tries again.
      console.warn('[playBilling] could not check Google Play purchases', answer.err)
      if (!reported.has(uid)) {
        reported.add(uid)
        capture('play_restore_failed', { message: String(answer.err?.message || answer.err || 'unverified').slice(0, 120) })
      }
      return
    }
    checkedAt.set(uid, now)
    if (answer.kind === 'active') unsettled = false
  } finally {
    running = false
  }
}
