/**
 * checkoutRefusal — the server's own words when it refuses a purchase.
 *
 * `getUpgradeQuote` and `initiateLencoPayment` both refuse an under-18 learner
 * whose guardian has not approved the account (`assertLearnerCapability`).
 * The server's message is written for the child and says what to do next —
 * "Ask your parent or guardian to check their messages and approve your
 * account." The generic error mapping would replace it with "You don't have
 * permission to access this feature", and a quote failure would read as a
 * price problem with a Try again button that can never work.
 *
 * Only a `permission-denied` carries it: every other failure is a real fault
 * and keeps its ordinary wording. The one exception is a failure tagged
 * `details.code: 'payment-unclear'`: the server could not tell whether an
 * earlier mobile-money prompt is still live, and its message ("approve it if
 * it appears, otherwise wait a minute") is what stops a second charge. The
 * generic mapping would read it as a connection problem and invite a retry.
 */

const MAX_LENGTH = 300

// The Firebase SDK adds the HTTP status to every message, as in "… [503]".
const HTTP_SUFFIX = /\s*\[\d{1,3}\]\s*$/

/**
 * Did the start of a payment end without an answer? Then the phone may still
 * ring, so the screen must not say the payment failed. True for the server's
 * own `payment-unclear`, and for a request whose reply never reached us (no
 * connection, a timeout, the service not answering). A server that answered
 * "could not start" is a plain failure.
 */
export function isUnclearPaymentStart(err) {
  if (err?.details?.code === 'payment-unclear') return true
  const code = String(err?.code || '').replace(/^functions\//, '')
  if (code === 'unavailable' || code === 'deadline-exceeded') return true
  // The SDK reports a lost connection as a bare "internal".
  return code === 'internal' && /^internal$/i.test(String(err?.message || '').replace(HTTP_SUFFIX, '').trim())
}

/**
 * @param {unknown} err  whatever a callable rejected with
 * @returns {string} the server's message, or '' when this is not a refusal
 */
export function checkoutRefusalMessage(err) {
  const code = typeof err?.code === 'string' ? err.code : ''
  const unclearPayment = err?.details?.code === 'payment-unclear'
  if (!unclearPayment && code !== 'permission-denied' && code !== 'functions/permission-denied') return ''
  const message = typeof err?.message === 'string' ? err.message.replace(HTTP_SUFFIX, '').trim() : ''
  return message ? message.slice(0, MAX_LENGTH) : ''
}

export default checkoutRefusalMessage
