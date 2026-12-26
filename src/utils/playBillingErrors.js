/**
 * What a failed or refused Google Play purchase means, and what we may say
 * about it. Pure, so `node src/utils/playBillingErrors.test.js` runs it.
 *
 * Read from the plugin's Android source (@capgo/native-purchases 8.6.2):
 *  - purchaseProduct() always says "Purchase is not purchased"; the reason is
 *    in `err.code` (USER_CANCELED, ITEM_ALREADY_OWNED, NETWORK_ERROR, …).
 *  - A billing connection that fails is rejected the other way round: the code
 *    is in `err.message` and the sentence is in `err.code`. So both are read.
 *
 * MONEY RULE: only a cancel is known to have cost nothing. For anything else
 * that happened with Google's window open we do not know, so we never say
 * "you were not charged".
 */

export const NOT_SURE_MESSAGE =
  'Google Play did not tell us how this payment ended. Do not buy again yet. Tap "Check my payment": if you paid, your plan opens.'

export const PENDING_MESSAGE =
  'Google Play is still working on your payment. Your plan opens by itself when it is done. No need to buy again.'

/** Why the plans could not be shown: `err.playReason` set by fetchPlayProducts. */
export const LOAD_MESSAGES = {
  no_play: 'Google Play is not ready on this phone. Open the Play Store, sign in with your Google account, then come back here.',
  offline: 'There is no internet. Turn on data or Wi-Fi, then try again.',
  prices: 'Google Play did not send the prices. Please try again in a few minutes.',
}

/**
 * 'cancelled'   the buyer closed Google's window
 * 'owned'       this Google account already has the plan: check it, do not sell
 * 'pending'     a slow payment method is still working
 * 'unavailable' no Play Store, or nobody signed in to it
 * 'item'        Google Play could not open this plan
 * 'unsure'      anything else. The payment may or may not have gone through
 */
export function classifyPurchaseError(err) {
  const code = String(err?.code || '')
  const text = `${code} ${err?.message || (err && typeof err !== 'object' ? err : '')}`
  if (/USER_CANCELL?ED/.test(text)) return 'cancelled'
  if (/ITEM_ALREADY_OWNED/.test(text)) return 'owned'
  if (/pending/i.test(text)) return 'pending'
  if (/BILLING_UNAVAILABLE|BILLING_SETUP|BILLING_INTERRUPTED|FEATURE_NOT_SUPPORTED|billing setup|billing is not available/i.test(text)) return 'unavailable'
  if (/ITEM_UNAVAILABLE|product not found|no subscription offer|offer token not found/i.test(text)) return 'item'
  return 'unsure'
}

/**
 * One answer from verifyGooglePlayPurchase, as the screen should show it.
 * `kind`: active | other_account | refused | waiting | ended | unverified.
 */
export function describePlayResult(result) {
  switch (result?.status) {
    case 'active':
      return { kind: 'active', result }
    // wrong_user: the payment already opened another account's plan.
    // account_mismatch: it was made for another account (issue #1596).
    case 'wrong_user':
    case 'account_mismatch':
      return {
        kind: 'other_account',
        message: 'This payment belongs to a different ZedExams account. Sign in with the account that paid, or contact support.',
      }
    // The guardian said no. Google took the money, but nobody accepted the
    // payment, so Google gives it back.
    case 'consent_denied':
      return {
        kind: 'refused',
        reason: result.reason || 'consent_denied',
        message: `${result.message || 'This account cannot buy a plan right now.'} If you were charged, Google Play refunds it automatically within 3 days.`,
      }
    // Another plan is still running. The server says what happens to the money.
    case 'cross_rail_conflict':
      return {
        kind: 'refused',
        reason: result.reason || 'cross_rail_conflict',
        message: result.message || 'You already have a plan that is still running. Please contact support about this payment.',
      }
    case 'expired':
    case 'not_found':
    case 'unknown_product':
      return { kind: 'ended', message: 'The last plan on this Google account has ended. You can get a new one here.' }
    // Google knows the payment but it opens no plan yet: still being paid, or a
    // renewal that failed. We cannot tell which, so we say only what we know.
    case 'noop':
      return {
        kind: 'waiting',
        message: 'We found a payment on this Google account, but Google Play has not finished it. If you have just paid, wait a few minutes and check again.',
      }
    default:
      return { kind: 'unverified' }
  }
}

// The best news first: an open plan beats a refusal, a refusal beats an old one.
const ORDER = ['active', 'refused', 'other_account', 'waiting', 'unverified', 'ended']

/** The one answer to show for everything a Google account owns. */
export function pickPlayResult(results) {
  const all = (Array.isArray(results) ? results : []).map(describePlayResult)
  if (!all.length) return { kind: 'unverified' }
  return ORDER.map((kind) => all.find((r) => r.kind === kind)).find(Boolean)
}
