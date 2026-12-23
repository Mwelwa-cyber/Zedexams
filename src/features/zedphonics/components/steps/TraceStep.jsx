import { useMemo, useRef, useState } from 'react'
import { spotIn } from '../../lib/stageFitCore'
import { freshTrace, roomOf, spotAt, traceStep, traceStrokes, traceTo, tracedOf } from '../../lib/traceCore'
import { TRACE_LETTERS, writingLines } from '../../lib/traceLetters'
import { Pencil } from '../doors/DoorScenes'
import { useStage } from '../stageContext'

const DOTS = ['#0e7a3e', '#0c62ab', '#a4450c']
const CHEVRON = 'M-5 -8L4 0L-5 8'

/**
 * Step 2: trace the letter. The child drags the mark along the letter, from
 * number 1 on; it stays inside the letter whatever the finger does. A finger
 * put down anywhere else is shown where to start. `pencil` draws the mark as a
 * pencil, for writing outside a lesson; `onDone` hears that a letter is finished.
 */
export default function TraceStep({ letter, voice, onNote, onDone, pencil = false, children }) {
  const { up } = useStage()
  const shape = TRACE_LETTERS[letter]
  const strokes = useMemo(() => traceStrokes(shape), [shape])
  const room = roomOf(shape)
  const [vx, vy, vw, vh] = shape.view
  const [trace, setTrace] = useState(freshTrace)
  const [lost, setLost] = useState(false)
  // The live state for pointer events, which can come faster than a render.
  const live = useRef(trace)
  const finger = useRef(null)

  const put = (next, note) => {
    if (next.done && !live.current.done) onDone?.()
    live.current = next
    setTrace(next)
    setLost(Boolean(note))
    onNote(next.done ? 'You traced it!' : note)
  }

  // From the finger to the letter's own drawing, which sits in the middle at
  // the largest size that fits (preserveAspectRatio "meet").
  const point = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const at = spotIn(e, rect, up)
    const w = (up ? rect.height : rect.width) || 1
    const h = (up ? rect.width : rect.height) || 1
    const one = Math.min(w / vw, h / vh)
    return [(at.x - 0.5) * w / one + vx + vw / 2, (at.y - 0.5) * h / one + vy + vh / 2]
  }
  const start = (e) => {
    if ((e.pointerType === 'mouse' && e.button) || live.current.done || (finger.current && !e.isPrimary)) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const p = point(e)
    finger.current = { id: e.pointerId, p }
    const next = traceTo(live.current, p, p, strokes, room)
    if (next.on || next.done) { put(next, ''); return }
    const where = next.begun ? 'Carry on from the arrow' : `Start at number ${next.stroke + 1}`
    put(next, where)
    voice.words(where)
  }
  const move = (e) => {
    const f = finger.current
    if (!f || f.id !== e.pointerId || live.current.done) return
    const p = point(e)
    const before = live.current
    const next = traceTo(before, f.p, p, strokes, room)
    f.p = p
    if (next.on || next.done) put(next, '')
    // Off the letter: the mark waits where it is, and says so once.
    else if (before.on) put(next, next.begun ? 'Stay on the letter' : `Now go to number ${next.stroke + 1}`)
  }
  const end = (e) => {
    if (finger.current?.id !== e.pointerId) return
    finger.current = null
    if (!live.current.done) put({ ...live.current, on: false }, '')
  }
  const key = (e) => {
    if (e.key !== 'ArrowRight') return
    e.preventDefault()
    put(traceStep(live.current, strokes), '')
  }
  const again = () => { finger.current = null; put(freshTrace(), '') }

  const place = `translate(${shape.at[0]} ${shape.at[1]}) scale(${shape.scale})`
  const drawn = (props) => (
    <g transform={place} fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {shape.strokes.map((d) => <path key={d} d={d} />)}
    </g>
  )
  const spot = spotAt(strokes[trace.stroke], trace.at)
  const partly = trace.begun && !trace.done ? trace.at / strokes[trace.stroke].length : 0
  const ahead = spotAt(strokes[trace.stroke], trace.at + 34)
  const mark = shape.ink / 2 + 1

  const panel = (
    <div className="zph-card zph-trace">
      <svg
        viewBox={shape.view.join(' ')} role="slider" tabIndex={0} aria-label={`Trace the letter ${letter}, from number 1`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={tracedOf(trace, strokes)} data-traced={trace.done ? 'yes' : 'no'}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={key}
      >
        {writingLines(shape).map((y) => (
          <path key={y} d={`M${vx + 24} ${y}H${vx + vw - 24}`} stroke="#d5d9f3" strokeWidth="3" strokeDasharray="4 10" strokeLinecap="round" />
        ))}
        {drawn({ stroke: '#e4e7fb', strokeWidth: shape.guide / shape.scale })}
        <g transform={place} fill="none" stroke={trace.done ? '#2ec06a' : '#ff8a3d'} strokeWidth={shape.ink / shape.scale} strokeLinecap="round" strokeLinejoin="round">
          {shape.strokes.map((d, i) => {
            if (trace.done || i < trace.stroke) return <path key={d} data-ink d={d} />
            return i === trace.stroke && partly > 0 ? <path key={d} data-ink d={d} pathLength="1" strokeDasharray={`${partly} 2`} /> : null
          })}
        </g>
        {drawn({ stroke: '#7c81ad', strokeWidth: 4 / shape.scale, strokeDasharray: `${2 / shape.scale} ${13 / shape.scale}` })}
        {strokes.map((s, i) => {
          if (trace.done || i < trace.stroke || (i === trace.stroke && trace.begun)) return null
          const [x, y] = s.points[0]
          return (
            <g key={shape.strokes[i]} opacity={i === trace.stroke ? 1 : 0.45}>
              <circle cx={x} cy={y} r="17" fill={DOTS[i]} />
              <text x={x} y={y + 7} fill="#fff" fontFamily="Nunito, sans-serif" fontWeight="900" fontSize="20" textAnchor="middle">{i + 1}</text>
            </g>
          )
        })}
        {!trace.done && (
          <g data-mark transform={`translate(${spot.x} ${spot.y})`}>
            {!trace.on && <circle className={`zph-trace-here ${lost ? 'is-lost' : ''}`} r={mark + 6} fill="none" stroke="#ff5c39" strokeWidth="6" />}
            {pencil && <Pencil scale={1.15} />}
            {!pencil && trace.begun && <circle r={mark} fill="#ff5c39" stroke="#fff" strokeWidth="4" />}
            {!pencil && trace.begun && <path d={CHEVRON} transform={`rotate(${spot.turn})`} fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}
          </g>
        )}
        {!trace.done && !trace.begun && strokes[trace.stroke].length > 60 && (
          <path d={CHEVRON} transform={`translate(${ahead.x} ${ahead.y}) rotate(${ahead.turn})`} fill="none" stroke="#ff5c39" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    </div>
  )
  return children({ panel, again, begun: trace.done || trace.begun || trace.stroke > 0 })
}
