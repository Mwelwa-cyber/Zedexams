import { useEffect, useRef } from 'react'
import { createLamp } from '../lib/lamp'
import { theGuide } from '../lib/theGuide'

const MOVES = ['wheel', 'touchmove', 'keydown']

/** The one light, on what Puff is naming now. It lets every press through. */
export default function PuffSpot({ panel, done }) {
  const spot = useRef(null)
  useEffect(() => {
    const lamp = createLamp()
    let frame = 0
    let drawn = ''
    const place = () => {
      frame = requestAnimationFrame(place)
      const box = lamp.look(theGuide.lit(), panel.current)
      // On its way there is no light yet, only the dimmed page: a box of nothing.
      const style = !box ? 'display:none'
        : box === 'coming' ? 'left:50%;top:50%;width:0;height:0;border:0'
          : `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`
      if (style !== drawn) { spot.current.style.cssText = style; drawn = style }
    }
    const box = panel.current
    place()
    MOVES.forEach((how) => window.addEventListener(how, lamp.letGo, { passive: true, capture: true }))
    return () => {
      cancelAnimationFrame(frame)
      if (box) delete box.dataset.up
      MOVES.forEach((how) => window.removeEventListener(how, lamp.letGo, { capture: true }))
    }
  }, [panel])
  return <span ref={spot} className={`puff-spot${done ? ' is-done' : ''}`} style={{ display: 'none' }} aria-hidden="true" />
}
