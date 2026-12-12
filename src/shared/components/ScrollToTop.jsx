/**
 * ScrollToTop — owns the window scroll position across client-side
 * navigation, and keeps the in-app history log that the back arrows read.
 *
 * React Router with BrowserRouter does NOT manage scroll: the app changes
 * URLs entirely in JS, so the browser never resets scrollY. Two rules:
 *
 *   • A NEW page (PUSH / REPLACE) opens at the top. Without this a route
 *     inherits the previous page's offset and opens partway down.
 *   • Going BACK or FORWARD (POP) returns to where the learner was. This
 *     component used to scroll to the top on every pathname change, back
 *     included, so returning from a note to a long list lost their place.
 *
 * Restoring is retried (up to RESTORE_WINDOW_MS), because the page being returned to
 * is usually lazy-loaded and fetches its data: at the first frame it is not
 * yet tall enough to scroll to the saved offset. The retry stops the moment
 * the learner touches, wheels or types — their scroll always wins.
 *
 * Positions are saved continuously (a passive scroll listener) under the
 * router's location key; the decisions are pure, in `navHistoryCore.js`.
 *
 * Must be rendered inside <BrowserRouter> so it can call useLocation().
 * Placed in App.jsx next to ThemeApplicator (same pattern — a render-null
 * component that runs a side-effect on location change).
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import {
  readHistoryIdx, recordHistoryEntry, rememberScroll, scrollTargetFor,
} from '../utils/navHistoryCore.js'

// How long to wait for the page being returned to to grow tall enough.
// Measured, not guessed: in a real browser the games hub took ~2.5s to regain
// its height after back, which a 2.5s window missed by a frame. On a slow
// connection it is longer. Waiting costs nothing — the loop stops the moment
// the position is reached or the learner touches the screen.
const RESTORE_WINDOW_MS = 10000

function jumpTo(y) {
  // 'instant' skips the smooth-scroll animation so there is no visible
  // jump. window.scrollTo(0, y) is the fallback for environments that
  // don't accept the behavior option (old Android WebViews).
  try {
    window.scrollTo({ top: y, behavior: 'instant' })
  } catch {
    window.scrollTo(0, y)
  }
}

export default function ScrollToTop() {
  const { pathname, key } = useLocation()
  const navigationType = useNavigationType()
  const keyRef = useRef(key)
  const typeRef = useRef(navigationType)
  typeRef.current = navigationType

  // The browser's own restoration fights ours on back/forward.
  useEffect(() => {
    try {
      if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
    } catch { /* ignore */ }
    const onScroll = () => rememberScroll(keyRef.current, window.scrollY)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Re-point the saver at the new entry before the browser can clamp the old
  // page's offset against the new page's height and file it under the old key.
  useLayoutEffect(() => {
    keyRef.current = key
  }, [key])

  useEffect(() => {
    recordHistoryEntry(readHistoryIdx(), pathname)
    const target = scrollTargetFor({ navigationType: typeRef.current, key: keyRef.current })
    jumpTo(target)
    if (target <= 0) return undefined

    // Going back to a page that is still loading: keep nudging until it is
    // tall enough, the window closes, or the learner takes over.
    let raf = 0
    let stopped = false
    const started = Date.now()
    const stop = () => {
      stopped = true
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('touchstart', stop)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('keydown', stop)
    }
    const tick = () => {
      if (stopped) return
      if (Math.abs(window.scrollY - target) <= 2 || Date.now() - started > RESTORE_WINDOW_MS) { stop(); return }
      jumpTo(target)
      raf = requestAnimationFrame(tick)
    }
    window.addEventListener('touchstart', stop, { passive: true })
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('keydown', stop)
    raf = requestAnimationFrame(tick)
    return stop
  }, [pathname])
  return null
}
