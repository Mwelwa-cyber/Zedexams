/**
 * What "Check again" adds to a payment request after a start that gave no clear
 * answer. It tells the server to look for the payment already made before it
 * may start another. The time is sent as a length, not a clock reading, so a
 * phone with the wrong time still finds it.
 *
 * @param {number} firstTapMs  Date.now() when Pay was first tapped
 */
export function checkAgainPayload(firstTapMs, nowMs = Date.now()) {
  return { checkAgain: true, startedAgoMs: Math.max(0, nowMs - firstTapMs) }
}
