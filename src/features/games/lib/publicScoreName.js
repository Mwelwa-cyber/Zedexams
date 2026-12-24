/**
 * publicScoreName — the only form of a learner's name a score may carry.
 *
 * `scores.displayName` used to be the full name from the account, and score
 * rows can be read by other signed-in learners. It is now the same short name
 * the weekly board prints: "Chanda Mwale" → "Chanda M.".
 *
 * A mirror of `publicLearnerName` in functions/gamesLeaderboard/
 * gamesLeaderboardCore.js (a CommonJS module the browser cannot import).
 * publicScoreName.test.js runs both over the same names and fails if they
 * ever answer differently.
 */
const FALLBACK = 'Learner'

function stripIdentifiers(raw) {
  return String(raw || '')
    .replace(/\S+@\S+/g, ' ')
    .replace(/\S+\s+at\s+\S+\.[a-z]{2,}/gi, ' ')
    .replace(/\S+\.[a-z]{2,}(\b|$)/gi, ' ')
    .replace(/[0-9]+/g, '')
    .replace(/[_]+/g, ' ')
    .replace(/[^\p{L}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function looksLikeIdentifier(word) {
  const transitions = (word.match(/\p{Ll}\p{Lu}/gu) || []).length
  return transitions >= 2 || (transitions >= 1 && word.length >= 12)
}

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1)

/**
 * @param {string} raw the name on the account
 * @param {{hidden?: boolean}} [options] a learner hidden from leaderboards
 *   gives no name at all.
 */
export function publicScoreName(raw, { hidden = false } = {}) {
  if (hidden) return FALLBACK
  const words = stripIdentifiers(raw).split(' ').filter((w) => w && !looksLikeIdentifier(w))
  if (!words.length) return FALLBACK
  const first = capital(words[0]).slice(0, 18)
  if (words.length === 1) return first
  return `${first} ${capital(words[words.length - 1]).charAt(0)}.`
}
