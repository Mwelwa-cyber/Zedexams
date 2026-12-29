/**
 * Blop, the green friend, standing where the page puts it. It waves when it
 * comes into view and then stands still, and again if someone comes back to it.
 *
 * Purely decorative, so it is aria-hidden, takes no taps, and costs the page
 * nothing it is waiting for:
 *   • nothing is asked for until the page itself has loaded and gone quiet, and
 *     only once Blop's place is near the screen;
 *   • a small still picture comes first, then the parts that move;
 *   • only the still picture is shown to someone who has asked for less
 *     movement, is saving data, or is on a very slow link;
 *   • it stops when it is scrolled away.
 *
 * The caller gives it a box of its own (className), so nothing on the page
 * shifts when it arrives.
 */
import { useEffect, useRef, useState } from 'react'
import { useDataSaver } from '../../contexts/DataSaverContext'

// Each is the first picture of the move it stands in for, in the same box, so
// the moving Blop takes its place without a jump.
const STILLS = {
  photo: '/images/characters/friends/blop-photo.webp',
  page: '/images/characters/friends/blop-page.webp',
}
const NEAR = '300px'

function staysStill() {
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

/** @param {'photo'|'page'} props.look  in the main page photo, or on a page. */
export default function BlopFriend({ look = 'page', className = '' }) {
  const box = useRef(null)
  const stage = useRef(null)
  const { dataSaver } = useDataSaver()
  const [near, setNear] = useState(false)
  const [moving, setMoving] = useState(false)

  // A box that is not shown at all (the other screen size's copy) is never near.
  useEffect(() => {
    // The build's own browser takes the picture of the main page that is sent
    // before the app starts. That picture must not carry Blop with it.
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
  }, [])

  useEffect(() => {
    if (!near || dataSaver || staysStill()) return undefined
    let gone = false
    let blop = null
    let watcher = null
    import('./blop/blopPlayer.js')
      .then(({ createBlop }) => createBlop(stage.current, look))
      .then((made) => {
        if (gone) { made.destroy(); return }
        blop = made
        setMoving(true)
        watcher = new IntersectionObserver((entries) => {
          if (entries[entries.length - 1].intersectionRatio >= 0.5) blop.play()
          else blop.pause()
        }, { threshold: [0, 0.5] })
        watcher.observe(box.current)
      })
      .catch(() => { /* the still picture stays */ })
    return () => { gone = true; watcher?.disconnect(); blop?.destroy(); setMoving(false) }
  }, [near, dataSaver, look])

  return (
    <span ref={box} className={`blop-friend ${near ? 'is-here' : ''} ${className}`.trim()} aria-hidden="true">
      {near && !moving && <img src={STILLS[look]} alt="" decoding="async" fetchPriority="low" draggable="false" />}
      <span ref={stage} className="blop-friend-stage" />
    </span>
  )
}
