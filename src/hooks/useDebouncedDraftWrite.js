import { useCallback, useEffect, useRef } from 'react'

/**
 * Debounced draft write that cannot lose the last edit.
 *
 * A debounce means the newest keystrokes exist only in React state for `delay`
 * ms. A refresh, an app switch on a phone, or leaving the screen inside that
 * window used to discard them. This hook writes the pending payload
 * SYNCHRONOUSLY on `pagehide`, on `visibilitychange` → hidden (the only signal
 * mobile browsers reliably deliver), and on unmount.
 *
 * `payload` is whatever should be written, or `null` for "nothing worth saving"
 * (an untouched editor) — null drops anything pending. Memoise it: the effect
 * restarts the timer whenever its identity changes. `write(payload)` must be
 * synchronous and idempotent.
 *
 * Call `cancel()` BEFORE deleting the stored draft (after a real save, a
 * publish, a reset), or the unmount flush would write the draft straight back.
 *
 * Draft saving for the Universal Draft Manager studios is a separate, richer
 * mechanism (src/hooks/draft); this is the light one for editors that keep a
 * single localStorage draft.
 */
export function useDebouncedDraftWrite({ enabled = true, delay = 800, payload, write }) {
  const writeRef = useRef(write)
  writeRef.current = write
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const pendingRef = useRef(null)
  const timerRef = useRef(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const flush = useCallback(() => {
    clearTimer()
    const pending = pendingRef.current
    if (pending == null || !enabledRef.current) return
    pendingRef.current = null
    try { writeRef.current?.(pending) } catch { /* best effort — never break the editor */ }
  }, [clearTimer])

  const cancel = useCallback(() => {
    clearTimer()
    pendingRef.current = null
  }, [clearTimer])

  useEffect(() => {
    if (!enabled || payload == null) {
      cancel()
      return undefined
    }
    pendingRef.current = payload
    clearTimer()
    timerRef.current = setTimeout(flush, delay)
    // Only the TIMER is torn down here: the pending payload must survive so the
    // leave/unmount flush below can still write it.
    return clearTimer
  }, [enabled, payload, delay, flush, cancel, clearTimer])

  useEffect(() => {
    const onPageHide = () => flush()
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
      flush() // unmount: leaving the screen inside the SPA is the same hazard
    }
  }, [flush])

  return { flush, cancel }
}
