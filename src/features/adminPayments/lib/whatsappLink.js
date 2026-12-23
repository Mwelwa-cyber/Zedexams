/**
 * wa.me link for a message to a CUSTOMER. `phone` is whatever the admin typed
 * or the account has on file. With no usable number the link carries only the
 * text, so WhatsApp asks the admin which contact to send it to.
 */
export function customerWhatsAppUrl(phone, text) {
  const raw = String(phone || '').trim()
  const digits = raw.replace(/\D/g, '')
  let number = ''
  if (raw.startsWith('+') && !digits.startsWith('260')) {
    if (digits.length >= 10 && digits.length <= 15) number = digits
  } else {
    // The whole number must match: one with a digit too many is not trimmed
    // into somebody else's.
    const national = digits.match(/^(?:260)?0?([79]\d{8})$/)
    if (national) number = `260${national[1]}`
  }
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}
