import { useEffect, useRef } from 'react'
import { registerBackHandler } from '../utils/backHandlerCore'

/**
 * Take the Android back button while `active` is true.
 *
 * `handler` returns `false` to decline the press. Pass `{ overlay: true }`
 * from a pop-up that Escape cannot close; everything else is a page handler
 * and is only asked when no dialog is open. See backHandlerCore.js for the
 * order. A no-op on the web, where nothing calls the registry.
 */
export default function useBackHandler(active, handler, { overlay = false } = {}) {
  // Latest handler in a ref so an inline function does not re-register (and
  // lose its place in the stack) on every render.
  const ref = useRef(handler)
  useEffect(() => { ref.current = handler }, [handler])
  useEffect(() => {
    if (!active) return undefined
    return registerBackHandler(() => ref.current?.(), { overlay })
  }, [active, overlay])
}
