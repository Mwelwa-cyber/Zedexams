import { useRef } from 'react'
import { spotIn } from '../../lib/stageFitCore'
import { TRACE_LETTERS, strokeStart, writingLines } from '../../lib/traceLetters'
import { useStage } from '../stageContext'

const DOTS = ['#0e7a3e', '#0c62ab', '#a4450c']

/**
 * Step 2: trace the letter with a finger. `ink` is the drawn path; it belongs
 * to the lesson so the Again button in the frame can clear it.
 */
export default function TraceStep({ letter, ink, onInk }) {
  const { up } = useStage()
  const down = useRef(false)
  const shape = TRACE_LETTERS[letter]
  const [vx, vy, vw, vh] = shape.view

  // From the finger to the letter's own drawing, which sits in the middle at
  // the largest size that fits (preserveAspectRatio "meet").
  const point = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const at = spotIn(e, rect, up)
    const w = (up ? rect.height : rect.width) || 1
    const h = (up ? rect.width : rect.height) || 1
    const one = Math.min(w / vw, h / vh)
    return `${Math.round((at.x - 0.5) * w / one + vx + vw / 2)} ${Math.round((at.y - 0.5) * h / one + vy + vh / 2)}`
  }
  const start = (e) => {
    if (e.pointerType === 'mouse' && e.button) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    down.current = true
    const p = point(e)
    onInk((old) => `${old} M${p} L${p}`.trim())
  }
  const draw = (e) => {
    if (!down.current) return
    const p = point(e)
    onInk((old) => `${old} L${p}`)
  }
  const end = () => { down.current = false }

  const place = `translate(${shape.at[0]} ${shape.at[1]}) scale(${shape.scale})`
  const strokes = (props) => (
    <g transform={place} fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {shape.strokes.map((d) => <path key={d} d={d} />)}
    </g>
  )
  return (
    <div className="zph-card zph-trace">
      <svg
        viewBox={shape.view.join(' ')} role="img" aria-label={`A large dotted letter ${letter}, with a numbered dot where each stroke starts`}
        onPointerDown={start} onPointerMove={draw} onPointerUp={end} onPointerCancel={end}
      >
        {writingLines(shape).map((y) => (
          <path key={y} d={`M${vx + 24} ${y}H${vx + vw - 24}`} stroke="#d5d9f3" strokeWidth="3" strokeDasharray="4 10" strokeLinecap="round" />
        ))}
        {strokes({ stroke: '#e4e7fb', strokeWidth: shape.guide / shape.scale })}
        {ink && <path data-ink d={ink} fill="none" stroke="#ff8a3d" strokeWidth={shape.ink} strokeLinecap="round" strokeLinejoin="round" />}
        {strokes({ stroke: '#7c81ad', strokeWidth: 4 / shape.scale, strokeDasharray: `${2 / shape.scale} ${13 / shape.scale}` })}
        {shape.strokes.map((d, i) => {
          const [x, y] = strokeStart(shape, d)
          return (
            <g key={d}>
              <circle cx={x} cy={y} r="17" fill={DOTS[i]} />
              <text x={x} y={y + 7} fill="#fff" fontFamily="Nunito, sans-serif" fontWeight="900" fontSize="20" textAnchor="middle">{i + 1}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
