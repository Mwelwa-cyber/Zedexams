import { useState } from 'react'

/** Motion is turned off on this device. */
export const still = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

const swing = (by, ms, times) => [ms, [{ transform: 'none' }, { transform: `rotate(${by}deg)`, offset: 0.25 }, { transform: `rotate(${-by}deg)`, offset: 0.75 }, { transform: 'none' }], times]
const away = 'translate(-30.5%, 13.5%) scale(.78)'

/** How a part answers a finger: how long, what it does, and how many times. */
const MOVES = {
  hop: [650, [{ transform: 'none' }, { transform: 'scale(1.1, .84)', offset: 0.14 }, { transform: 'translateY(-24%) scale(.95, 1.08) rotate(-5deg)', offset: 0.42 }, { transform: 'scale(1.07, .9)', offset: 0.7 }, { transform: 'none' }]],
  twirl: [900, [{ transform: 'none' }, { transform: 'translateY(-10%) rotate(200deg)', offset: 0.45 }, { transform: 'rotate(372deg)', offset: 0.8 }, { transform: 'rotate(360deg)' }]],
  // The tortoise ducks into its shell, waits, and pops out again.
  duck: [1500, [{ transform: 'none' }, { transform: 'translateY(5%) scale(1.05, .9)', offset: 0.2 }, { transform: 'translateY(5%) scale(1.05, .9)', offset: 0.55 }, { transform: 'translateY(-10%) scale(.96, 1.06)', offset: 0.72 }, { transform: 'none' }]],
  'tortoise-head': [1500, [{ transform: 'none' }, { transform: away, offset: 0.2 }, { transform: away, offset: 0.55 }, { transform: 'translate(3%, -5%) scale(1.08)', offset: 0.72 }, { transform: 'none' }]],
  'tortoise-far-front': [1500, [{ transform: 'none' }, { transform: 'translate(-10%, 0)', offset: 0.2 }, { transform: 'translate(-10%, 0)', offset: 0.55 }, { transform: 'none', offset: 0.7 }, { transform: 'none' }]],
  'tortoise-tail': swing(12, 300, 5),
  // The hare leaps, turns right over in the air, and lands running.
  leap: [1200, [{ transform: 'none' }, { transform: 'translateY(8%) scale(1.14, .8)', offset: 0.14 }, { transform: 'translate(4%, -48%) rotate(170deg)', offset: 0.42 }, { transform: 'translate(2%, -10%) rotate(345deg)', offset: 0.66 }, { transform: 'translateY(6%) scale(1.1, .86) rotate(360deg)', offset: 0.78 }, { transform: 'rotate(360deg)' }]],
  'hare-near-hind': swing(-16, 300, 4), 'hare-far-hind': swing(-20, 300, 4), 'hare-near-front': swing(14, 300, 4), 'hare-far-front': swing(14, 300, 4),
  'hare-near-ear': swing(8, 400, 3), 'hare-far-ear': swing(7, 400, 3), 'hare-tail': swing(9, 200, 6),
  // The robot waves with its whole arm, and Zed and Zara laugh.
  cheer: [1200, [{ transform: 'none' }, { transform: 'scale(1.07, .92)', offset: 0.1 }, { transform: 'translateY(-16%) rotate(-4deg)', offset: 0.28 }, { transform: 'scale(1.05, .95)', offset: 0.46 }, { transform: 'translateY(-9%) rotate(4deg)', offset: 0.64 }, { transform: 'scale(1.03, .97)', offset: 0.82 }, { transform: 'none' }]],
  'robot-arm': swing(-22, 400, 3),
  laugh: [1200, [{ transform: 'none' }, { transform: 'translateY(-7%) scale(.98, 1.04)', offset: 0.12 }, { transform: 'scale(1.04, .95)', offset: 0.26 }, { transform: 'translateY(-10%) rotate(-2.5deg)', offset: 0.42 }, { transform: 'scale(1.04, .95)', offset: 0.58 }, { transform: 'translateY(-6%) rotate(2.5deg)', offset: 0.74 }, { transform: 'scale(1.02, .98)', offset: 0.88 }, { transform: 'none' }]],
  'friends-ponytail': swing(13, 400, 3),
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
      const [duration, frames, iterations = 1] = MOVES[part.dataset.moves] || []
      if (frames) part.animate?.(frames, { duration, iterations, easing: 'ease-out' })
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
