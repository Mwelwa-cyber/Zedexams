import { useCallback, useEffect, useRef } from 'react'

/** Timeouts that end with the screen. `later` adds one, `stop` clears them all. */
export default function useTimers() {
  const ids = useRef([])
  const stop = useCallback(() => {
    ids.current.forEach(clearTimeout)
    ids.current = []
  }, [])
  const later = useCallback((ms, run) => { ids.current.push(setTimeout(run, ms)) }, [])
  useEffect(() => stop, [stop])
  return { later, stop }
}
