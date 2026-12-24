/**
 * useTapGuard: a double tap must never answer, skip or finish anything.
 *
 * On a phone the second tap of a double tap lands on whatever the first one
 * brought up. "Start" then answered question 1, and "Next" then answered or
 * skipped question 2. So a page ignores taps for a short moment after a new
 * question (or a new button) is on the screen.
 *
 *   const ready = useTapGuard(question.id)
 *   const choose = (i) => { if (!ready()) return; … }
 *
 * `key` is anything that changes when what is under the finger changes. Nothing
 * is greyed out and nothing re-renders: the tap is simply not counted.
 */
import { useCallback, useLayoutEffect, useRef } from 'react'

/** Longer than a double tap (about 300 ms), shorter than reading a question. */
export const TAP_GUARD_MS = 400

/** The clock, on its own so a test can move it. */
export const tapClock = { now: () => performance.now() }

export default function useTapGuard(key, ms = TAP_GUARD_MS) {
  const shownAt = useRef(-Infinity)
  useLayoutEffect(() => {
    shownAt.current = tapClock.now()
    // Counted again from the paint, which on a slow phone comes later.
    const frame = requestAnimationFrame(() => { shownAt.current = tapClock.now() })
    return () => cancelAnimationFrame(frame)
  }, [key])
  return useCallback(() => {
    if (tapClock.now() - shownAt.current >= ms) return true
    // A mouse's double click also marks the words under it blue.
    globalThis.getSelection?.()?.removeAllRanges?.()
    return false
  }, [ms])
}
