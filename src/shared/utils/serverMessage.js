/**
 * The server's own sentence from a failed call, ready to put on a screen.
 *
 * The Firebase SDK (12.19) writes the HTTP number after every callable's
 * message: "That is not the right email. [400]". It also sends bare code words
 * ("internal [500]") when the server never answered. A person should see
 * neither, so the number is taken off and a bare code word becomes '' — which
 * lets the caller's own `|| 'What to do next'` speak.
 */
const STATUS = /\s*\[\d{1,3}\]\s*$/
const CODE_WORD = /^(?:backend error status: )?[a-z]+(?:[-_][a-z]+)*$/i

/** Take only the HTTP number off a text. */
export function withoutStatus(text) {
  return String(text ?? '').replace(STATUS, '')
}

export function serverMessage(err) {
  const text = withoutStatus(err?.message).trim()
  return CODE_WORD.test(text) ? '' : text
}
