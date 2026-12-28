/**
 * Screens with nothing on them to lose: no typing, no progress, only a way out
 * (the card in LearnerOnlyRoute). While one is up, a new version may be loaded
 * at once instead of on the next page change (hooks/pwaAutoReload.js).
 *
 * Why: a phone opens on its saved copy of the site, so the first page after a
 * deploy is the previous version. A teacher sat on a card the live site had
 * already stopped showing, with nothing to move them off it.
 *
 * Never mark a screen where somebody can type, answer or choose something.
 */
let count = 0
const listeners = new Set()

/** Mark the screen while it is mounted: `useEffect(holdNothingToLose, [])`. */
export function holdNothingToLose() {
  count += 1
  listeners.forEach((cb) => cb())
  let released = false
  return () => {
    if (released) return
    released = true
    count -= 1
    listeners.forEach((cb) => cb())
  }
}

export const isNothingToLose = () => count > 0

export function subscribeNothingToLose(cb) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}
