import { useRef, useState } from 'react'
import useTimers from '../hooks/useTimers'
import { wideOf } from '../lib/slideCore'
import { spotIn } from '../lib/stageFitCore'
import { wordParts } from '../lib/zedphonicsContent'
import PartText from './PartText'
import { useStage } from './stageContext'

/**
 * A word on its sounds, one line under each, as the lessons show it. The child
 * touches along the lines to work it out: the letters of a sound light up, and
 * its recording plays once there is one. The word itself is never said here.
 * `w` and `h` are the room it has, in layout pixels.
 */
export default function WordMap({ word, w, h, right, sound }) {
  const { up } = useStage()
  const parts = wordParts(word)
  const [lit, setLit] = useState(-1)
  const { later, stop } = useTimers()
  const now = useRef(-1) // the part under the finger, -1 when it is up or between two

  const light = (i) => {
    stop()
    setLit(i)
    if (!right) sound(parts[i].slot)
  }
  const fade = () => later(500, () => setLit(-1))
  const point = (e) => {
    const row = e.currentTarget
    const x = spotIn(e, row.getBoundingClientRect(), up).x * row.offsetWidth
    const i = [...row.children].findIndex((p) => x >= p.offsetLeft && x <= p.offsetLeft + p.offsetWidth)
    if (i >= 0 && i !== now.current) { now.current = i; light(i) }
  }
  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    now.current = -1
    point(e)
    if (now.current < 0) now.current = parts.length
  }
  const lift = () => { if (now.current >= 0) { now.current = -1; fade() } }

  const n = parts.length
  const ems = parts.reduce((sum, p) => sum + Math.max(0.6, wideOf(p.text)), 0)
  const size = Math.round(Math.min(h * 0.28, (h * 0.42 - 32) / 1.2, (w - 40 - n * 20 - (n - 1) * 8) / ems))
  return (
    <div className={`zph-card zph-map ${right ? 'is-right' : ''}`} role="group" aria-label={`The word: ${word.text}`} data-word={word.text}>
      <div className="zph-row" style={{ '--size': `${size}px` }} onPointerDown={down} onPointerMove={(e) => { if (now.current >= 0) point(e) }} onPointerUp={lift} onPointerCancel={lift}>
        {parts.map((p, i) => (
          <div key={`${p.text}${i}`} className="zph-line-part">
            <button
              type="button" aria-label={`The sound ${p.text}`} className={`zph-reading is-${p.tint} ${lit === i ? 'is-lit' : ''}`}
              // A finger is read by the row; this is the keyboard and a screen reader.
              onClick={(e) => { if (!e.detail) { light(i); fade() } }}
            >
              <PartText part={p} />
            </button>
            <span className="zph-track" aria-hidden="true"><span className="zph-fill" style={{ width: lit === i || right ? '100%' : 0 }} /></span>
          </div>
        ))}
      </div>
    </div>
  )
}
