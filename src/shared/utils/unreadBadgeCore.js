/**
 * The text inside a bell's unread badge, shared by every learner and teacher
 * bell so they all read the same.
 *
 * A badge sits on a 36-40px icon button, so it holds at most two characters:
 * anything over the cap reads "9+". The exact count still goes to assistive
 * tech through the button's aria-label, which callers build from the raw
 * number, not from this text.
 *
 * Returns null when nothing is unread (or the count is not a usable number),
 * so callers render no badge at all rather than a "0".
 */
export const UNREAD_BADGE_CAP = 9

export function formatUnreadBadge(count, cap = UNREAD_BADGE_CAP) {
  const n = Math.floor(Number(count))
  if (!Number.isFinite(n) || n <= 0) return null
  return n > cap ? `${cap}+` : String(n)
}
