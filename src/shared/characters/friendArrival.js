/**
 * When a friend (Blop, Puff) may appear on a page, so that it costs the page
 * nothing it is waiting for: only once the page has loaded and gone quiet, and
 * the friend's own place is near the screen.
 */
import { useEffect, useState } from 'react'

const NEAR = '300px'

/** Someone who asked for less movement, is saving data, or is on a very slow link. */
export function staysStill() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return true
  const line = navigator.connection
  return Boolean(line?.saveData || /2g/.test(line?.effectiveType ?? ''))
}

/** Calls back once the page has loaded and has nothing better to do. */
function whenPageIsQuiet(callback) {
  let cancelIdle = () => {}
  const wait = () => {
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(callback, { timeout: 3000 })
      cancelIdle = () => window.cancelIdleCallback(id)
    } else {
      const id = setTimeout(callback, 600)
      cancelIdle = () => clearTimeout(id)
    }
  }
  if (document.readyState === 'complete') wait()
  else window.addEventListener('load', wait, { once: true })
  return () => { window.removeEventListener('load', wait); cancelIdle() }
}

/** True from the first time the friend's place is near the screen on a quiet page. */
export function useComesNear(box) {
  const [near, setNear] = useState(false)
  // A box that is not shown at all (the other screen size's copy) is never near.
  useEffect(() => {
    // The build's own browser takes the picture of the main page that is sent
    // before the app starts. That picture must not carry a friend with it.
    if (navigator.webdriver || !window.IntersectionObserver) return undefined
    let watcher = null
    const cancel = whenPageIsQuiet(() => {
      watcher = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        watcher.disconnect()
        setNear(true)
      }, { rootMargin: NEAR })
      watcher.observe(box.current)
    })
    return () => { cancel(); watcher?.disconnect() }
  }, [box])
  return near
}

/**
 * Plays a friend while at least half of it is on screen, and tells it when it
 * has left the screen altogether. Returns the way to stop.
 */
export function playInView(box, friend) {
  const watcher = new IntersectionObserver((entries) => {
    const { intersectionRatio } = entries[entries.length - 1]
    if (intersectionRatio >= 0.5) friend.play()
    else friend.pause()
    if (intersectionRatio === 0) friend.leave?.()
  }, { threshold: [0, 0.5] })
  watcher.observe(box)
  return () => watcher.disconnect()
}
