import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { fitStage } from '../lib/stageFitCore'

const usesMouse = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
    : false

/**
 * Measures the box a child's screen is drawn in and keeps it fitted: on
 * rotate, on resize, and when a phone browser shows or hides its own bars.
 * Returns a ref for the box and the fit (see stageFitCore).
 */
export default function useStageFit({ rails = false } = {}) {
  const ref = useRef(null)
  const [fit, setFit] = useState(() => fitStage(800, 360))

  const measure = useCallback(() => {
    const el = ref.current
    // A box with no size is one not laid out yet; keep the last good fit.
    if (!el || !el.clientWidth || !el.clientHeight) return
    const next = fitStage(el.clientWidth, el.clientHeight, { mouse: usesMouse(), rails })
    setFit((old) => (old.W === next.W && old.H === next.H && old.up === next.up && old.wide === next.wide && old.midW === next.midW ? old : next))
  }, [rails])

  useLayoutEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    if (watcher && ref.current) watcher.observe(ref.current)
    return () => {
      window.removeEventListener('resize', measure)
      watcher?.disconnect()
    }
  }, [measure])

  return [ref, fit]
}
