/**
 * CircuitLab — the live circuit of the note reader (`circuitlab` blocks),
 * first used in Grade 7 Technology Studies 7.4 Energy.
 *
 * "The bulb lights when the circuit is closed" is the sentence learners
 * repeat and then get wrong in the exam, because they have never closed a
 * circuit. Here they do: tap the switch and the current (moving dots) runs
 * from the + of the cell, round through the load and back to the −; open it
 * and everything stops at once. The load is a bulb, a heater, a fan or a
 * bell, the four the syllabus names.
 *
 * The dots travel + to −, the direction the Grade 7 notes teach. With
 * reduced motion the dots stand still on the wire and the words carry the
 * state, so nothing is lost.
 */
import { useMemo, useState } from 'react'
import { InlineText } from './ReaderBlock'

const LOADS = {
  bulb: { name: 'bulb', on: 'the bulb lights', off: 'the bulb is off' },
  heater: { name: 'heater', on: 'the heater gets hot', off: 'the heater is cold' },
  fan: { name: 'fan', on: 'the fan turns', off: 'the fan is still' },
  bell: { name: 'bell', on: 'the bell rings', off: 'the bell is quiet' },
}

// The wire, drawn from the + of the cell round to the −.
const LOOP = 'M176 180 H280 V40 H40 V180 H144'
const INK = '#2b2f3a'
const LIVE = '#d2452f'

function Bulb({ on }) {
  return (
    <g>
      {on && [0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <line key={a} x1="160" y1="12" x2="160" y2="4" stroke="#f5b301" strokeWidth="3" strokeLinecap="round" transform={`rotate(${a} 160 40)`} className="lhx-cc-pulse" />
      ))}
      <circle cx="160" cy="40" r="17" fill={on ? '#ffe45c' : '#fff'} stroke={INK} strokeWidth="3" />
      <path d="M148 28 L172 52 M172 28 L148 52" stroke={INK} strokeWidth="2.5" />
    </g>
  )
}

function Heater({ on }) {
  return (
    <g>
      <rect x="118" y="24" width="84" height="32" rx="6" fill="#fff" stroke={INK} strokeWidth="3" />
      <path d="M124 40 l7 -9 l8 18 l8 -18 l8 18 l8 -18 l8 18 l8 -18 l8 18 l5 -9" fill="none" stroke={on ? '#e8421f' : '#8f98a6'} strokeWidth="4" strokeLinejoin="round" className={on ? 'lhx-cc-pulse' : ''} />
      {on && [134, 160, 186].map((x) => (
        <path key={x} d={`M${x} 18 q-5 -5 0 -9 q5 -4 0 -8`} fill="none" stroke="#e8421f" strokeWidth="2.5" strokeLinecap="round" className="lhx-cc-pulse" />
      ))}
    </g>
  )
}

function Fan({ on }) {
  return (
    <g>
      <circle cx="160" cy="40" r="25" fill="#fff" stroke={INK} strokeWidth="3" />
      <g className={on ? 'lhx-cc-spin' : ''} style={{ transformOrigin: '160px 40px' }}>
        {[0, 120, 240].map((a) => (
          <path key={a} d="M160 40 q-9 -12 0 -21 q9 9 0 21Z" fill="#5f86c4" stroke={INK} strokeWidth="2" transform={`rotate(${a} 160 40)`} />
        ))}
      </g>
      <circle cx="160" cy="40" r="4.5" fill={INK} />
    </g>
  )
}

function Bell({ on }) {
  return (
    <g>
      <rect x="128" y="28" width="34" height="24" rx="4" fill="#fff" stroke={INK} strokeWidth="3" />
      <path d="M134 34 h22 M134 40 h22 M134 46 h22" stroke="#b8703c" strokeWidth="3" />
      <g className={on ? 'lhx-cc-ring' : ''} style={{ transformOrigin: '162px 40px' }}>
        <line x1="162" y1="40" x2="181" y2="30" stroke={INK} strokeWidth="3" strokeLinecap="round" />
        <circle cx="183" cy="29" r="4.5" fill={INK} />
      </g>
      <circle cx="198" cy="20" r="11" fill="#f5c531" stroke={INK} strokeWidth="3" />
      {on && <path d="M214 12 q5 8 0 16 M221 8 q8 12 0 24" fill="none" stroke={LIVE} strokeWidth="2.5" strokeLinecap="round" className="lhx-cc-pulse" />}
    </g>
  )
}

const DRAW = { bulb: Bulb, heater: Heater, fan: Fan, bell: Bell }

export default function CircuitLab({ block, onWord }) {
  const load = LOADS[block?.load] ? block.load : 'bulb'
  const asks = useMemo(() => (Array.isArray(block?.asks) ? block.asks.filter((a) => a && a.q) : []), [block])
  const [on, setOn] = useState(false)
  const [at, setAt] = useState(0)
  const [touched, setTouched] = useState(false)
  const still = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches, [])

  const ask = asks[at]
  const done = at >= asks.length
  const right = !!ask && touched && on === (ask.want === 'on')
  const flip = () => { setOn((v) => !v); setTouched(true) }
  const next = () => { setAt(at + 1); setTouched(false) }
  const again = () => { setAt(0); setOn(false); setTouched(false) }
  const Load = DRAW[load]
  const words = on
    ? `Switch ON. The circuit is closed, so ${LOADS[load].on}.`
    : `Switch OFF. The circuit is open, so ${LOADS[load].off}.`

  return (
    <div className="lhx-gs-card">
      <div className="lhx-gs-tag">⚡ WORK THE SWITCH</div>
      {block.title ? <div className="lhx-fb-eq"><InlineText text={block.title} onWord={onWord} /></div> : null}
      {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}
      {asks.length > 0 && !done && (
        <>
          <div className="lhx-gs-num">{at + 1} OF {asks.length}</div>
          <div className="lhx-gs-ask"><InlineText text={ask.q} onWord={onWord} /></div>
        </>
      )}
      <div className="lhx-cc-pic">
        <svg viewBox="0 0 320 220" role="img" aria-label={`A circuit with a cell, a switch and a ${LOADS[load].name}. ${words}`}>
          <rect width="320" height="220" fill="#fff" />
          <path d={LOOP} fill="none" stroke={on ? LIVE : INK} strokeWidth="4" strokeLinejoin="round" />
          {/* the gap in the wire where the switch sits */}
          <line x1="280" y1="90" x2="280" y2="134" stroke="#fff" strokeWidth="8" />
          {/* cell: long thin line is +, short thick line is − */}
          <line x1="176" y1="162" x2="176" y2="198" stroke={INK} strokeWidth="3" />
          <line x1="144" y1="170" x2="144" y2="190" stroke={INK} strokeWidth="7" />
          <rect x="146" y="176" width="28" height="8" fill="#fff" />
          <text x="186" y="170" fontSize="15" fontWeight="800" fill={LIVE}>+</text>
          <text x="126" y="170" fontSize="17" fontWeight="800" fill={INK}>−</text>
          <text x="160" y="214" fontSize="12" fontWeight="700" textAnchor="middle" fill={INK}>cell</text>
          <rect x="122" y="14" width="76" height="52" fill="#fff" />
          <Load on={on} />
          <text x="160" y="84" fontSize="12" fontWeight="700" textAnchor="middle" fill={INK}>{LOADS[load].name}</text>
          {/* current: dots from + round to − */}
          {on && [0, 1, 2, 3, 4, 5].map((k) => (
            still
              ? <circle key={k} r="5" fill="#f5b301" stroke={INK} strokeWidth="1" cx={[230, 280, 230, 90, 40, 90][k]} cy={[180, 70, 40, 40, 110, 180][k]} />
              : (
                <circle key={k} r="5" fill="#f5b301" stroke={INK} strokeWidth="1">
                  <animateMotion dur="4.8s" begin={`${-k * 0.8}s`} repeatCount="indefinite" path={LOOP} />
                </circle>
              )
          ))}
          {/* switch */}
          <g className="lhx-cc-switch" onClick={flip} aria-hidden="true">
            <rect x="248" y="78" width="64" height="68" fill="transparent" />
            <line x1="280" y1="134" x2={on ? 280 : 304} y2={on ? 90 : 98} stroke={on ? LIVE : INK} strokeWidth="5" strokeLinecap="round" />
            <circle cx="280" cy="134" r="5.5" fill="#fff" stroke={INK} strokeWidth="3" />
            <circle cx="280" cy="90" r="5.5" fill="#fff" stroke={INK} strokeWidth="3" />
            <text x="270" y="116" fontSize="12" fontWeight="700" textAnchor="end" fill={INK}>switch</text>
          </g>
        </svg>
      </div>
      <p className={`lhx-cc-state ${on ? 'is-on' : ''}`} role="status">{words}</p>
      <div className="lhx-fb-row">
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={flip}>{on ? 'Open the switch' : 'Close the switch'}</button>
        {right && at < asks.length - 1 && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={next}>Next →</button>}
        {right && at === asks.length - 1 && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={next}>Finish</button>}
        {done && asks.length > 0 && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={again}>↺ Start again</button>}
      </div>
      {right && <p className="lhx-try-fb is-ok"><InlineText text={ask.yes || '✓ Correct!'} onWord={onWord} /></p>}
      {done && block.end ? <p className="lhx-fb-say"><InlineText text={block.end} onWord={onWord} /></p> : null}
    </div>
  )
}
