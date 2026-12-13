import { useCallback, useEffect, useRef, useState } from 'react'
import { UNDO_WINDOW_MS, describeRemoval } from '../lib/removeUndo.js'

/**
 * Holds the one removal the Quiz Editor can still undo.
 *
 *   offer(step)  — record a removal and show the bar. Steps offered in the
 *                  same tick (bulk "Delete selected") join one undo; a later
 *                  removal REPLACES the pending one, which becomes final.
 *   take()       — hand back the pending steps and close the bar (Undo).
 *   clear()      — close the bar; the removal is final (a save, a dismiss).
 *   hold()/release() — stop/restart the countdown while the pointer or the
 *                  keyboard focus is on the bar, so it cannot vanish under a
 *                  finger that is on its way to Undo.
 *
 * `pendingRef` is the synchronous truth — autosave reads it to wait, and a
 * save clears it in the same tick, so Undo can never run after a save began.
 */
export function useRemoveUndo(durationMs = UNDO_WINDOW_MS) {
  const [pending, setPending] = useState(null)
  const pendingRef = useRef(null)
  const timerRef = useRef(null)
  const batchOpenRef = useRef(false)

  const stopTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const clear = useCallback(() => {
    stopTimer()
    batchOpenRef.current = false
    pendingRef.current = null
    setPending(null)
  }, [stopTimer])

  const startTimer = useCallback(() => {
    stopTimer()
    timerRef.current = setTimeout(clear, durationMs)
  }, [stopTimer, clear, durationMs])

  const offer = useCallback((step) => {
    if (!step) return
    const steps = batchOpenRef.current && pendingRef.current
      ? [...pendingRef.current.steps, step]
      : [step]
    const next = { steps, label: describeRemoval(steps) }
    pendingRef.current = next
    setPending(next)
    startTimer()
    if (!batchOpenRef.current) {
      batchOpenRef.current = true
      queueMicrotask(() => { batchOpenRef.current = false })
    }
  }, [startTimer])

  const take = useCallback(() => {
    const steps = pendingRef.current?.steps || null
    clear()
    return steps
  }, [clear])

  const hold = stopTimer
  const release = useCallback(() => {
    if (pendingRef.current) startTimer()
  }, [startTimer])

  useEffect(() => stopTimer, [stopTimer])

  return { pending, pendingRef, offer, take, clear, hold, release }
}
