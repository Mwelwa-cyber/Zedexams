/**
 * The money a payment brought in. `amountZMW` is the PRICE; an admin who
 * confirms a payment of the wrong amount records what really arrived in
 * `amountReceivedZMW`; money given back is the `refund` map, which leaves the
 * payment's status alone. So every sum of money adds up `keptZMW`, never the
 * amount fields.
 *
 * The server's copy is functions/paymentMoneyCore.js, held to this one by
 * test:payment-money-mirror. Pure: no Firebase, no React.
 */

/** What arrived. */
export function arrivedZMW(payment) {
  return Number(payment?.amountReceivedZMW ?? payment?.amountZMW) || 0
}

/** What was given back. */
export function refundedZMW(payment) {
  return Number(payment?.refund?.amountZMW) || 0
}

/** What ZedExams kept. */
export function keptZMW(payment) {
  return Math.max(0, Math.round((arrivedZMW(payment) - refundedZMW(payment)) * 100) / 100)
}

/** Access an admin gave for nothing. Older hand-made records do not say. */
export function isFreeGrant(payment) {
  return payment?.provider === 'manual_grant' && payment.source === 'admin_grant'
}

/** Google Play marks its own refunds by status. */
export function isRefunded(payment) {
  return Boolean(payment?.refund) || payment?.status === 'refunded'
}

/** Paid, with money in it, and not given back yet: what the server will accept. */
export function canRefund(payment) {
  return (payment?.status === 'successful' || payment?.status === 'confirmed') &&
    !isRefunded(payment) && !isFreeGrant(payment) && arrivedZMW(payment) > 0
}

/** "Refunded" or "Part refunded", or null. */
export function refundLabel(payment) {
  if (!isRefunded(payment)) return null
  return payment.refund && payment.status !== 'refunded' && keptZMW(payment) > 0 ? 'Part refunded' : 'Refunded'
}
