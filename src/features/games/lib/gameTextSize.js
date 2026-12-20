// The games' text size: Normal, Large or Largest, chosen with the "Aa" button
// on a question and kept on this device, so a learner who needs bigger words
// sets it once for every game.
//
// It is a tiny store, not React state, because the button that changes it
// (GameTools) and the screens that follow it (every round, through
// GameTopBar) are different components in different engines.
//
// The size reaches the page as `data-lhx-text="1|2"` on <html>; gamesProto.css
// scales the reading text (question, answers, feedback, story) from there.
// Normal sets no attribute at all, so a learner who never touches the button
// gets exactly the page as it was.
import { useEffect, useSyncExternalStore } from 'react'

export const GAME_TEXT_SIZE_KEY = 'examprep:gameTextSize'
export const GAME_TEXT_SIZES = Object.freeze([
  Object.freeze({ label: 'Normal' }),
  Object.freeze({ label: 'Large' }),
  Object.freeze({ label: 'Largest' }),
])
export const GAME_TEXT_ATTR = 'data-lhx-text'

function clean(value) {
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 && n < GAME_TEXT_SIZES.length ? n : 0
}

function readStored() {
  try {
    return clean(window.localStorage.getItem(GAME_TEXT_SIZE_KEY))
  } catch {
    return 0
  }
}

let current = null
const listeners = new Set()

export function getGameTextSize() {
  if (current === null) current = typeof window === 'undefined' ? 0 : readStored()
  return current
}

export function setGameTextSize(value) {
  const next = clean(value)
  if (next === getGameTextSize()) return
  current = next
  try {
    window.localStorage.setItem(GAME_TEXT_SIZE_KEY, String(next))
  } catch {
    // Private mode or a full store: the choice still holds for this visit.
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** The current size, 0 to 2. Re-renders when the learner changes it. */
export function useGameTextSize() {
  return useSyncExternalStore(subscribe, getGameTextSize, () => 0)
}

/** Put the size on the page while a game round is on screen; take it off after. */
export function useGameTextSizeOnPage() {
  const size = useGameTextSize()
  useEffect(() => {
    const root = document.documentElement
    if (size) root.setAttribute(GAME_TEXT_ATTR, String(size))
    else root.removeAttribute(GAME_TEXT_ATTR)
    return () => root.removeAttribute(GAME_TEXT_ATTR)
  }, [size])
  return size
}

/** Specs only: forget the cached choice so the next read comes from storage. */
export function resetGameTextSizeForTests() {
  current = null
}
