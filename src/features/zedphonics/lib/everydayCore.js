/**
 * A day of everyday words, as plain steps so its rules can be tested.
 *
 * Five words a day: the ones missed last time come back first, then the next
 * ones not known yet. A word earns a star for being right first time, one a
 * day, and is known at three. A word that was missed starts its stars again.
 */
import { EVERYDAY_WORDS } from './everydayWords.js'

export const A_DAY = 5
export const KNOWN = 3

/** What is kept: stars per word, the last day's words and misses, and how many days were finished. */
export const NO_DAYS = Object.freeze({ stars: {}, missed: [], words: [], days: 0, last: '' })

/** A date as the child's own calendar has it: 2026-12-22. */
export const dayKey = (date = new Date()) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')

/** Today's five words. Once the day is finished they stay the same until tomorrow. */
export function wordsOn(saved, today) {
  if (saved.last === today) return saved.words
  const fresh = EVERYDAY_WORDS.filter((w) => !saved.missed.includes(w))
  const known = (w) => (saved.stars[w] || 0) >= KNOWN
  // With nearly every word known, known ones fill the day, others each time.
  const old = fresh.filter(known)
  const from = old.length ? (saved.days * A_DAY) % old.length : 0
  return [...saved.missed, ...fresh.filter((w) => !known(w)), ...old.slice(from), ...old.slice(0, from)].slice(0, A_DAY)
}

/** Which day this is, counting the days that were finished. */
export const dayNumber = (saved, today) => saved.days + (saved.last === today ? 0 : 1)

export const startWords = (words, day) => ({
  words, day, queue: words.map((word) => ({ word, again: false })), at: 0, slip: false, near: -1, show: -1, missed: [],
})

/** The three words to choose from, the right one in a different place each time. */
export function optionsOf({ words, day, queue, at }) {
  const { word } = queue[at]
  const others = words.filter((w) => w !== word)
  const opts = [0, 1].map((i) => others[(at + day + i) % others.length])
  opts.splice((at * 2 + day) % 3, 0, word)
  return opts
}

/** A tap on word i, or -1 for "I don't know yet". `show` is the right one, once it is out. */
export function tapWord(state, i) {
  const { queue, at, show, missed } = state
  if (show >= 0) return state
  const { word } = queue[at]
  const right = optionsOf(state).indexOf(word)
  if (i === right) return { ...state, show: right, near: -1 }
  const slipped = { ...state, slip: true, missed: missed.includes(word) ? missed : [...missed, word] }
  return i < 0 ? { ...slipped, show: right, near: -1 } : { ...slipped, near: i }
}

/** The next word, or null at the end. A missed word comes round once more first. */
export function nextWord({ words, day, queue, at, slip, missed }) {
  const { word, again } = queue[at]
  const all = slip && !again ? [...queue, { word, again: true }] : queue
  return at + 1 < all.length ? { words, day, queue: all, at: at + 1, slip: false, near: -1, show: -1, missed } : null
}

/** The day is done. Practising again on the same day adds no stars; a new miss still comes back tomorrow. */
export function finishDay(saved, { words, missed }, today) {
  if (saved.last === today) return { ...saved, missed: words.filter((w) => saved.missed.includes(w) || missed.includes(w)) }
  const stars = { ...saved.stars }
  for (const w of words) stars[w] = missed.includes(w) ? 0 : Math.min(KNOWN, (stars[w] || 0) + 1)
  return { stars, missed: words.filter((w) => missed.includes(w)), words, days: saved.days + 1, last: today }
}
