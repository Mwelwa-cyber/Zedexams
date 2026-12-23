import { useRef, useState } from 'react'
import { moveIn } from '../lib/stageFitCore'

/**
 * Letter tiles a finger can drag or just tap. `onDrop(i, rect)` is told where
 * tile i was let go, and calls `home()` if it stays nowhere; `onTap(i)` is a tap,
 * also from a keyboard or a screen reader.
 */
export default function useTileDrag(fit, { onDrop, onTap }) {
  const start = useRef(null)
  const moved = useRef(false)
  const [drag, setDrag] = useState(null)
  const home = () => setDrag(null)
  const tile = (i) => ({
    style: drag?.i === i ? { transform: `translate(${drag.x}px, ${drag.y}px)`, transition: 'none', zIndex: 5 } : undefined,
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button) return
      e.currentTarget.setPointerCapture?.(e.pointerId)
      moved.current = false
      start.current = { i, x: e.clientX, y: e.clientY }
    },
    onPointerMove: (e) => {
      const s = start.current
      if (!s) return
      const by = moveIn(e.clientX - s.x, e.clientY - s.y, fit)
      if (!moved.current && Math.hypot(by.x, by.y) < 8) return
      moved.current = true
      setDrag({ i: s.i, ...by })
    },
    onPointerUp: (e) => {
      const s = start.current
      start.current = null
      if (!s || !moved.current) return
      setTimeout(() => { moved.current = false }, 60)
      onDrop(s.i, e.currentTarget.getBoundingClientRect())
    },
    onPointerCancel: () => { start.current = null; home() },
    onClick: () => { if (moved.current) { moved.current = false; return } onTap(i) },
  })
  return { tile, home }
}

const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2]

/** The space nearest to where a tile was let go, or -1 when none is near. */
export function nearestSpace(rect, spaces) {
  const [cx, cy] = middle(rect)
  const far = [...spaces].map((el) => { const [x, y] = middle(el.getBoundingClientRect()); return Math.hypot(x - cx, y - cy) })
  const best = far.indexOf(Math.min(...far))
  return best >= 0 && far[best] < Math.max(rect.height, rect.width) * 0.8 ? best : -1
}
