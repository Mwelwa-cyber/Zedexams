import { useEffect, useRef } from 'react'

/**
 * Run `onLeave` when the teacher is about to leave the page: the tab is closed
 * or hidden (the only signal a phone gives reliably), or another page opens.
 * Used beside an autosave that waits for typing to stop, so the last words are
 * sent at once instead of being lost with the timer.
 *
 * `onLeave` decides whether there is anything to save.
 */
export function useFlushOnLeave(onLeave) {
  const ref = useRef(onLeave)
  ref.current = onLeave

  useEffect(() => {
    const run = () => { ref.current?.() }
    const onVisibility = () => { if (document.visibilityState === 'hidden') run() }
    window.addEventListener('pagehide', run)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', run)
      document.removeEventListener('visibilitychange', onVisibility)
      run()
    }
  }, [])
}
