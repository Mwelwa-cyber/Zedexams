/**
 * ColourLab: the live colour card of the note reader (`colourlab` blocks),
 * first used in Grade 7 Expressive Arts 1.1 Colour.
 *
 * Paint is dear and many classes have none, so the card lets a learner do
 * what the note talks about. Three modes:
 *
 *   wheel: the twelve colours in a circle. Tap one, and a line runs straight
 *          across to its opposite (its complementary colour).
 *   mix:   six paint pots. Tap two and see the mixture.
 *   tone:  one colour. Add white for a tint, black for a shade.
 *
 * colourCore holds the rules and the words; this file only shows them. Every
 * colour is also a button with its name on it, so the card works from a
 * keyboard, with a screen reader, and for a learner who does not see all
 * colours. Paint keeps its own colours in Midnight, on white like the pictures.
 */
import { useState } from 'react'
import { LabFoot, LabHead } from './LabParts'
import useAskFlow from './useAskFlow'
import {
  COLOURS, COLOUR_NAMES, POTS, TONE_STEPS, cap, hexOf, kindOf, mixPots, oppositeOf, toneHex, toneKind, toneStrip, toneWords, wheelWords,
} from './colourCore'

const INK = '#1d2440'
const MARKS = { primary: 'P', secondary: 'S', tertiary: 'T' }
const DARK_TEXT = ['orange', 'yellow-orange', 'yellow', 'yellow-green']
const MID = 150

const polar = (r, deg) => [MID + r * Math.cos((deg * Math.PI) / 180), MID + r * Math.sin((deg * Math.PI) / 180)].map((v) => Number(v.toFixed(1)))
/** One of the twelve parts, between radius r1 and r2; part 0 is at the top. */
function partPath(i, r1, r2) {
  const a0 = i * 30 - 105
  const a1 = i * 30 - 75
  return `M${polar(r1, a0).join(' ')}L${polar(r2, a0).join(' ')}A${r2} ${r2} 0 0 1 ${polar(r2, a1).join(' ')}L${polar(r1, a1).join(' ')}A${r1} ${r1} 0 0 0 ${polar(r1, a0).join(' ')}Z`
}

function Wheel({ block, onWord }) {
  const flow = useAskFlow(block)
  const [on, setOn] = useState(null)
  const other = on ? oppositeOf(on) : null
  const tap = (name) => { setOn(name); flow.answer(name) }
  const pair = on ? [COLOUR_NAMES.indexOf(on), COLOUR_NAMES.indexOf(other)] : []
  return (
    <div className="lhx-gs-card">
      <LabHead tag="🎨 THE COLOUR WHEEL" block={block} flow={flow} onWord={onWord} />
      <div className="lhx-cc-pic lhx-co-wheel">
        <svg viewBox="0 0 300 300" role="img" aria-label={`A colour wheel with 12 colours. ${on ? `${cap(on)} is marked, and a line goes straight across to ${other}.` : 'Red is at the top.'}`}>
          <rect width="300" height="300" fill="#fff" />
          {COLOURS.map(({ name, hex }, i) => {
            const [x, y] = polar(97, i * 30 - 90)
            return (
              <g key={name} className="lhx-co-part" data-colour={name} onClick={() => tap(name)}>
                <path d={partPath(i, 62, pair.includes(i) ? 140 : 132)} fill={hex} stroke="#fff" strokeWidth="2.5" />
                <text x={x} y={y + 6} fontSize="16" fontWeight="800" textAnchor="middle" fill={DARK_TEXT.includes(name) ? INK : '#fff'}>{MARKS[kindOf(name)]}</text>
              </g>
            )
          })}
          {pair.map((i, k) => <path key={k} d={partPath(i, 62, 140)} fill="none" stroke={INK} strokeWidth={k ? 3 : 5} strokeDasharray={k ? '7 5' : undefined} strokeLinejoin="round" pointerEvents="none" />)}
          {on && (() => {
            const a = pair[0] * 30 - 90
            const [x1, y1] = polar(60, a)
            const [x2, y2] = polar(46, a + 180)
            const [hx, hy] = polar(59, a + 180)
            const [lx, ly] = polar(45, a + 170)
            const [rx, ry] = polar(45, a + 190)
            return (
              <g className="lhx-co-line" pointerEvents="none">
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth="4" strokeLinecap="round" />
                <path d={`M${hx} ${hy}L${lx} ${ly}L${rx} ${ry}Z`} fill={INK} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
              </g>
            )
          })()}
        </svg>
      </div>
      <p className="lhx-co-key">P = primary, S = secondary, T = tertiary</p>
      <p className="lhx-cc-state" role="status">{on ? wheelWords(on) : 'Tap a colour on the wheel, or its name below.'}</p>
      {/* Before the names, so the answer shows beside the wheel and not a screen lower. */}
      <LabFoot block={block} flow={flow} onWord={onWord} hint="Not this one. Look at the wheel again and tap another colour." onAgain={() => setOn(null)} onNext={() => setOn(null)} />
      <div className="lhx-co-chips is-three" role="group" aria-label="The twelve colours">
        {COLOURS.map(({ name, hex }) => (
          <button key={name} type="button" aria-pressed={on === name} className={on === name ? 'is-on' : ''} onClick={() => tap(name)}>
            <i style={{ background: hex }} aria-hidden="true" /><span>{name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

const BLOB = 'M10 50C10 14 35 22 50 18C74 10 90 34 88 54C90 78 62 80 46 78C22 84 10 70 10 50Z'
function Paint({ hex, name }) {
  return (
    <span className="lhx-co-paint">
      <svg viewBox="0 0 100 92" aria-hidden="true">
        <path d={BLOB} fill={hex || '#fff'} stroke={hex ? '#2b2f3a' : '#8b93a3'} strokeWidth="3" strokeDasharray={hex ? undefined : '6 5'} />
        {!hex && <text x="49" y="60" fontSize="28" fontWeight="800" textAnchor="middle" fill="#6b7280">?</text>}
      </svg>
      <b>{name || '\u00a0'}</b>
    </span>
  )
}

const RESULT_NAMES = { brown: 'brown', muted: 'dull colour' }

function Mix({ block, onWord }) {
  const flow = useAskFlow(block)
  const [picked, setPicked] = useState([])
  const mix = picked.length === 2 ? mixPots(...picked) : null
  const tap = (name) => {
    // After a mixture the next pot starts a new one. The same pot twice is put back.
    const next = picked.length === 2 ? [name] : picked[0] === name ? [] : [...picked, name]
    setPicked(next)
    if (next.length === 2) flow.answer(mixPots(...next).result)
  }
  const clear = () => setPicked([])
  const words = mix ? mix.words : picked.length ? `You took ${picked[0]}. Now tap a different pot.` : 'Tap two pots to mix them.'
  return (
    <div className="lhx-gs-card">
      <LabHead tag="🎨 MIX THE PAINT" block={block} flow={flow} onWord={onWord} />
      <div className="lhx-co-chips is-pots" role="group" aria-label="Six paint pots">
        {POTS.map((name) => (
          <button key={name} type="button" aria-pressed={picked.includes(name)} className={picked.includes(name) ? 'is-on' : ''} onClick={() => tap(name)}>
            <svg viewBox="0 0 80 66" aria-hidden="true">
              <path d="M8 18L13 54Q40 68 67 54L72 18Z" fill="#e9edf3" stroke="#2b2f3a" strokeWidth="2.5" strokeLinejoin="round" />
              <ellipse cx="40" cy="18" rx="32" ry="12" fill={hexOf(name)} stroke="#2b2f3a" strokeWidth="2.5" />
            </svg>
            <span>{name}</span>
          </button>
        ))}
      </div>
      <div className="lhx-cc-pic lhx-co-mix" role="img" aria-label={mix ? `The mixture is ${RESULT_NAMES[mix.result] || mix.result}.` : 'Nothing is mixed yet.'}>
        <Paint hex={picked[0] && hexOf(picked[0])} name={picked[0]} />
        <em aria-hidden="true">+</em>
        <Paint hex={picked[1] && hexOf(picked[1])} name={picked[1]} />
        <em aria-hidden="true">=</em>
        <Paint key={picked.join()} hex={mix?.hex} name={mix && (RESULT_NAMES[mix.result] || mix.result)} />
      </div>
      <p className="lhx-cc-state" role="status">{words}</p>
      {picked.length > 0 && (
        <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={clear}>{mix ? 'Mix again' : 'Put it back'}</button></div>
      )}
      <LabFoot block={block} flow={flow} onWord={onWord} hint="Not yet. Try two other pots." onAgain={clear} onNext={clear} />
    </div>
  )
}

function Tone({ block, onWord }) {
  const flow = useAskFlow(block)
  const base = POTS.includes(block.base) ? block.base : 'blue'
  const [paint, setPaint] = useState({ level: 0, added: null, stuck: false })
  const { level, added, stuck } = paint
  const add = (what) => {
    const to = level + (what === 'white' ? 1 : -1)
    const over = Math.abs(to) > TONE_STEPS
    const next = over ? level : to
    setPaint({ level: next, added: what, stuck: over })
    flow.answer(toneKind(next))
  }
  const clear = () => setPaint({ level: 0, added: null, stuck: false })
  const want = flow.ask?.want
  const hint = want === 'tint' ? `Not yet. The colour must be lighter than pure ${base}. Add white.` : `Not yet. The colour must be darker than pure ${base}. Add black.`
  const words = toneWords(base, level, added, stuck)
  return (
    <div className="lhx-gs-card">
      <LabHead tag="🎨 LIGHTER OR DARKER" block={block} flow={flow} onWord={onWord} />
      <div className="lhx-cc-pic lhx-co-tone" role="img" aria-label={`Your paint now. ${words}`}>
        <div className="lhx-co-now" style={{ background: toneHex(base, level) }} />
        <div className="lhx-co-strip">
          {toneStrip(base).map((s) => <i key={s.level} className={s.level === level ? 'is-on' : ''} style={{ background: s.hex }} />)}
        </div>
        <div className="lhx-co-ends"><span>tints</span><span>{base}</span><span>shades</span></div>
      </div>
      <p className="lhx-cc-state" role="status">{words}</p>
      <div className="lhx-fb-row lhx-co-adds">
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => add('white')}><i style={{ background: '#fff' }} aria-hidden="true" />Add white</button>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => add('black')}><i style={{ background: '#15171f' }} aria-hidden="true" />Add black</button>
        {level !== 0 && !(flow.done && flow.asks.length > 0) && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={clear}>Start again with {base}</button>}
      </div>
      <LabFoot block={block} flow={flow} onWord={onWord} hint={hint} onAgain={clear} />
    </div>
  )
}

export default function ColourLab({ block, onWord }) {
  if (block?.mode === 'mix') return <Mix block={block} onWord={onWord} />
  if (block?.mode === 'tone') return <Tone block={block} onWord={onWord} />
  return <Wheel block={block} onWord={onWord} />
}
