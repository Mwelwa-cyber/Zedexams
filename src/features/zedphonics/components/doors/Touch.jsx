import { useState } from 'react'

/** Motion is turned off on this device. */
export const still = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

/** How a part answers a finger: what it does, and for how long. */
const MOVES = {
  hop: [650, [{ transform: 'none' }, { transform: 'scale(1.1, .84)', offset: 0.14 }, { transform: 'translateY(-24%) scale(.95, 1.08) rotate(-5deg)', offset: 0.42 }, { transform: 'scale(1.07, .9)', offset: 0.7 }, { transform: 'none' }]],
  shake: [800, [{ transform: 'none' }, { transform: 'rotate(-9deg) scale(1.06)', offset: 0.2 }, { transform: 'rotate(8deg) scale(1.08)', offset: 0.45 }, { transform: 'rotate(-5deg) scale(1.04)', offset: 0.7 }, { transform: 'none' }]],
  beat: [500, [{ transform: 'none' }, { transform: 'scale(1.22)', offset: 0.3 }, { transform: 'scale(.94)', offset: 0.6 }, { transform: 'none' }]],
  open: [1000, [{ transform: 'none' }, { transform: 'rotateY(-38deg)', offset: 0.45 }, { transform: 'rotateY(-38deg)', offset: 0.7 }, { transform: 'none' }]],
}
const COLOURS = ['#ff5c39', '#ffffff', '#2ec06a', '#ffc531', '#ff7fb0', '#4f56bd', '#ffffff', '#ff9057']

/** Eight dots that fly out from where a finger landed, `far` layout pixels. */
function Burst({ far, onEnd }) {
  return (
    <span className="zph-dots-out" aria-hidden="true" onAnimationEnd={onEnd}>
      {COLOURS.map((colour, i) => {
        const turn = (17 + i * 45) * Math.PI / 180
        return <i key={turn} style={{ '--x': (far * Math.cos(turn)).toFixed(0), '--y': (far * Math.sin(turn)).toFixed(0), background: colour }} />
      })}
    </span>
  )
}

/**
 * A button or link that answers the moment it is touched: the parts inside
 * marked `data-moves="hop"` do that, and dots fly out. With motion turned off
 * on the device it only does its job.
 */
export default function Touch({ as: Tag = 'button', far = 60, className = '', onClick, children, ...rest }) {
  const [touched, setTouched] = useState(0)
  const answer = (el) => {
    if (still()) return
    setTouched((n) => n + 1)
    for (const part of el.querySelectorAll('[data-moves]')) {
      const [duration, frames] = MOVES[part.dataset.moves]
      part.animate?.(frames, { duration, easing: 'ease-out' })
    }
  }
  return (
    <Tag
      {...(Tag === 'button' && { type: 'button' })} className={`zph-touch ${className}`} {...rest}
      onPointerDown={(e) => answer(e.currentTarget)}
      // A key press has no finger before it.
      onClick={(e) => { if (!e.detail) answer(e.currentTarget); onClick?.(e) }}
    >
      {children}
      {touched > 0 && <Burst key={touched} far={far} onEnd={() => setTouched(0)} />}
    </Tag>
  )
}
