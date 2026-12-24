import { useEffect, useRef } from 'react'
import { handleBackPress, registerBackHandler } from '../utils/backHandlerCore'
import { holdPopupEntry, setPopGuard } from '../utils/navHistoryCore.js'
import { isNativePlatform } from '../../utils/runtime.js'

// The website's Back goes through one guard, held for as long as anything on
// the page wants it. In the Android app the shell already offers every press to
// the registry, so there it is never set.
let holders = 0
let clearGuard = null

function holdBrowserBack() {
  if (isNativePlatform()) return undefined
  holders += 1
  clearGuard ??= setPopGuard((goOn) => {
    if (handleBackPress({ web: true })) return
    // Nothing took it, so nobody is held on the page: go where Back was going.
    clearGuard = null
    goOn()
  })
  return () => {
    holders -= 1
    if (holders > 0) return
    clearGuard?.()
    clearGuard = null
  }
}

/**
 * Take the Android back button while `active` is true.
 *
 * `handler` returns `false` to decline the press. Pass `{ overlay: true }`
 * from a pop-up that Escape cannot close; everything else is a page handler
 * and is only asked when no dialog is open. See backHandlerCore.js for the
 * order.
 *
 * On the website the handler is asked only with `{ web: true }`: then the
 * browser's own Back is stopped, the page stays, and the handler runs (open the
 * "Leave?" question there). Use it only while something would be lost. To
 * leave, go through `useGoUp` / `useGoBack` / `useBackTo`, or a push or
 * replace; before a bare `navigate(-1)` call `allowNextPop()`, or the same
 * question is asked again.
 */
export default function useBackHandler(active, handler, { overlay = false, web = false } = {}) {
  // Latest handler in a ref so an inline function does not re-register (and
  // lose its place in the stack) on every render.
  const ref = useRef(handler)
  useEffect(() => { ref.current = handler }, [handler])
  useEffect(() => {
    if (!active) return undefined
    return registerBackHandler(() => ref.current?.(), { overlay, web })
  }, [active, overlay, web])
  useEffect(() => (active && web ? holdBrowserBack() : undefined), [active, web])
}

/**
 * Website: while a pop-up is open, the browser's Back closes it instead of
 * leaving the page. Nothing to do in the Android app, which already does this.
 *
 * The pop-up must have `aria-modal="true"` and close on Escape: Back is handed
 * to it as an Escape, exactly as the Android button is. One that ignores Escape
 * (a payment still going through) keeps the page for one press, not two.
 *
 * It also works on the first page of a visit, where nothing is behind the page
 * for Back to go to: see `holdPopupEntry`.
 */
export function useBackClosesPopup(open) {
  useEffect(() => {
    if (!open || isNativePlatform()) return undefined
    const letGo = holdPopupEntry()
    const release = holdBrowserBack()
    return () => { release(); letGo() }
  }, [open])
}
