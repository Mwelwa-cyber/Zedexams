/**
 * Handing in a live race — what the server's answer means.
 *
 * `submitDuelAnswers` refuses with `failed-precondition` and puts the reason
 * in the message (functions/duel/duelCore.js, settleMatch). Those three are
 * final answers; anything else is a connection or server failure, and the
 * answers are worth sending again.
 */

/** How long a match takes answers. Twin of MATCH_TTL_MS in functions/duel/duelCore.js. */
export const MATCH_TTL_MS = 10 * 60 * 1000

const REFUSALS = ['already_submitted', 'match_done', 'match_expired']

/** The server's final reason, or null when the hand-in can be tried again. */
export function handInRefusal(err) {
  const text = String(err?.message || '')
  return REFUSALS.find((reason) => text.includes(reason)) || null
}
