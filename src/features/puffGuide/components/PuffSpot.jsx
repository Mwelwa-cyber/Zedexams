import { useEffect, useRef } from 'react'
import { theGuide } from '../lib/theGuide'

/** The light round the part Puff speaks of. It lets every press through. */
export default function PuffSpot({ panel, done }) {
  const spot = useRef(null)
  useEffect(() => {
    let frame = 0
    let drawn = ''
    const place = () => {
      frame = requestAnimationFrame(place)
      const el = theGuide.lit()
      const box = el?.isConnected ? el.getBoundingClientRect() : null
      const low = panel.current?.offsetHeight && window.innerWidth < 1024 ? panel.current.getBoundingClientRect().top : window.innerHeight
      const inPanel = box && box.top < low - 24 && box.bottom > 0
      const top = inPanel ? Math.max(4, box.top - 5) : 0
      const style = inPanel
        ? `left:${Math.max(4, box.left - 5)}px;top:${top}px;width:${Math.min(box.width + 10, window.innerWidth - 8)}px;height:${Math.max(36, Math.min(box.bottom + 5, low - 6) - top)}px`
        : 'display:none'
      if (style !== drawn) { spot.current.style.cssText = style; drawn = style }
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [panel])
  return <span ref={spot} className={`puff-spot${done ? ' is-done' : ''}`} style={{ display: 'none' }} aria-hidden="true" />
}
