/**
 * ViewsLab — the drawing explorer card (`viewslab` blocks) for Grade 7
 * Technology Studies 7.1 Drawing.
 *
 * Learners fail this topic because the book shows the solid and the three
 * flat views as finished pictures and asks them to see how one becomes the
 * other. So here the solid TURNS until it is the flat view, the views MOVE
 * between first and third angle, and the sheet is drawn ONE LINE GROUP AT A
 * TIME with the words for each step beside it.
 *
 * solidViewsCore works out every line; this file only puts the shapes on
 * the page. The drawing always sits on white paper, in Midnight too, since
 * it stands for the learner's own sheet. Front faces are blue, end faces
 * orange and top faces green in every picture of the topic.
 *
 * Someone who has asked the phone for less motion gets the finished view at
 * once instead of the turn.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { InlineText } from './ReaderBlock'
import {
  VIEW_ANGLES, facePicture, flatPicture, getSolid, isoBuildSteps, isoPicture, sheet, sheetLayout, sheetSteps, viewOf, viewShapes,
} from './solidViewsCore'

const VIEW_NAMES = { front: 'Front view', end: 'End view', plan: 'Plan' }
const LETTERS = { front: 'F', end: 'E', plan: 'P' }
const VIEW_SAYS = {
  front: 'You stand at **F** and look straight at the front. This is the **front view**, or **front elevation**. You see only the **length** and the **height**.',
  end: 'You stand at **E** and look straight at the end. This is the **end view**, or **end elevation**. You see only the **width** and the **height**.',
  plan: 'You are at **P**, right above it, looking straight down. This is the **plan**. You see only the **length** and the **width**.',
}

function Shapes({ list, font, fresh = false }) {
  return list.map((s, i) => {
    const now = fresh ? ' is-new' : ''
    if (s.k === 'fill') return <path key={i} d={s.d} fillRule="evenodd" className={`lhx-vl-f-${s.tone}${now}`} />
    if (s.k === 'line') return <path key={i} d={s.d} className={`lhx-vl-l lhx-vl-l-${s.cls}${now}`} />
    return (
      <text
        key={i}
        x={s.x}
        y={s.y}
        fontSize={s.cls.startsWith('letter') ? font * 1.35 : font}
        textAnchor={s.anchor}
        dominantBaseline="central"
        transform={s.rot ? `rotate(${s.rot} ${s.x} ${s.y})` : undefined}
        className={`lhx-vl-t ${s.cls}${now}`}
      >{s.s}</text>
    )
  })
}

function Paper({ viewBox, label, children, className = '' }) {
  return (
    <svg className={`lhx-vl-paper ${className}`} viewBox={viewBox.join(' ')} role="img" aria-label={label}>{children}</svg>
  )
}

function Head({ tag, block, onWord }) {
  return (
    <>
      <div className="lhx-gs-tag">{tag}</div>
      {block.title ? <div className="lhx-fb-eq"><InlineText text={block.title} onWord={onWord} /></div> : null}
      {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}
    </>
  )
}

const wantsStill = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Turn the solid until it becomes a flat view. */
function Explore({ block, solid, onWord }) {
  const [spot, setSpot] = useState('iso')
  const [found, setFound] = useState([])
  const [angle, setAngle] = useState(VIEW_ANGLES.iso)
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const turnTo = (name) => {
    cancelAnimationFrame(frame.current)
    const from = angle
    const to = VIEW_ANGLES[name]
    setSpot(name)
    if (name !== 'iso') setFound((f) => (f.includes(name) ? f : [...f, name]))
    if (wantsStill() || typeof requestAnimationFrame !== 'function') { setAngle(to); return }
    let start = null
    const tick = (now) => {
      if (start == null) start = now
      const t = Math.min(1, (now - start) / 900)
      const k = t * t * (3 - 2 * t)
      const mix = (a, b) => a + (b - a) * k
      setAngle(t === 1 ? to : { az: mix(from.az, to.az), el: mix(from.el, to.el), scale: mix(from.scale, to.scale) })
      if (t < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  const still = angle === VIEW_ANGLES[spot]
  const iso = useMemo(() => isoPicture(solid, { arrows: ['F', 'E', 'P'] }), [solid])
  const view = useMemo(
    () => viewOf(solid, angle, { hidden: still && spot !== 'iso' && solid.hiddenIn.includes(spot) }),
    [solid, angle, still, spot],
  )
  // Keep the solid in the middle of the paper while it turns.
  const [vx, vy, vw, vh] = iso.viewBox
  const at = [-(view.box.x0 + view.box.x1) / 2, -(view.box.y0 + view.box.y1) / 2]
  const box = [-vw / 2, -vh / 2, vw, vh]

  return (
    <>
      <Head tag="🔄 TURN IT AND SEE" block={block} onWord={onWord} />
      {still && spot === 'iso' ? (
        <Paper viewBox={[vx, vy, vw, vh]} label={`${solid.name} drawn in isometric, with arrows F for the front, E for the end and P for the plan`}>
          <Shapes list={iso.shapes} font={iso.font} />
        </Paper>
      ) : (
        <Paper viewBox={box} label={spot === 'iso' ? solid.name : `${VIEW_NAMES[spot]} of the ${solid.name}`}>
          <Shapes list={viewShapes(view, at)} font={iso.font} />
        </Paper>
      )}
      <div className="lhx-vl-row" role="group" aria-label="Choose where to stand">
        {['front', 'end', 'plan'].map((n) => (
          <button key={n} type="button" className={`lhx-vl-go is-${n}${spot === n ? ' is-on' : ''}`} aria-pressed={spot === n} onClick={() => turnTo(n)}>
            <b>{LETTERS[n]}</b> {VIEW_NAMES[n]}{found.includes(n) ? ' ✓' : ''}
          </button>
        ))}
        <button type="button" className={`lhx-vl-go${spot === 'iso' ? ' is-on' : ''}`} aria-pressed={spot === 'iso'} onClick={() => turnTo('iso')}>↺ Turn back</button>
      </div>
      <p className="lhx-fb-say" role="status">
        <InlineText text={spot === 'iso' ? (block.ask || 'Tap **F**, **E** or **P** to walk round the solid.') : VIEW_SAYS[spot]} onWord={onWord} />
      </p>
      {found.length === 3 && <p className="lhx-try-fb is-ok">✓ You have found all three views!</p>}
    </>
  )
}

const KIND_SAYS = {
  iso: '**Isometric drawing:** one picture. You see three faces at the same time, and the slanting lines are at 30°.',
  ortho: '**Orthographic drawing:** separate flat views. You see one side at a time: the front elevation, the end elevation and the plan.',
}

/** The same solid drawn both ways, so the two names never get mixed up. */
function Compare({ block, solid, onWord }) {
  const [kind, setKind] = useState('iso')
  const iso = useMemo(() => isoPicture(solid), [solid])
  const made = useMemo(() => sheet(solid, block.angle === 'third' ? 'third' : 'first', { sizes: false }), [solid, block.angle])
  const ortho = kind === 'ortho'
  return (
    <>
      <Head tag="🔁 TWO WAYS TO DRAW ONE SOLID" block={block} onWord={onWord} />
      <div className="lhx-vl-row" role="group" aria-label="Choose the kind of drawing">
        <button type="button" className={`lhx-vl-go${!ortho ? ' is-on' : ''}`} aria-pressed={!ortho} onClick={() => setKind('iso')}>Isometric</button>
        <button type="button" className={`lhx-vl-go${ortho ? ' is-on' : ''}`} aria-pressed={ortho} onClick={() => setKind('ortho')}>Orthographic</button>
      </div>
      {ortho ? (
        <Paper viewBox={made.viewBox} label={`${solid.name} in an orthographic drawing: front view, end view and plan`}>
          {['front', 'plan', 'end', 'hidden', 'labels'].map((l) => <Shapes key={l} list={made.layers[l]} font={made.font} />)}
        </Paper>
      ) : (
        <Paper viewBox={iso.viewBox} label={`${solid.name} in an isometric drawing`}><Shapes list={iso.shapes} font={iso.font} /></Paper>
      )}
      <p className="lhx-fb-say" role="status"><InlineText text={KIND_SAYS[kind]} onWord={onWord} /></p>
    </>
  )
}

const FACE_NAMES = { front: 'front face', end: 'end face', plan: 'top face' }
const SIDE_NAMES = { left: 'Left-hand face', right: 'Right-hand face', top: 'Top face' }
const FACE_SAYS = {
  front: 'That is the **front face**. Arrow **F** points at it.',
  end: 'That is the **end face**. Arrow **E** points at it.',
  plan: 'That is the **top face**. Arrow **P** points down at it.',
}

/** Tap the face the question asks for. The solid starts white, because the colours would tell. */
function Faces({ block, solid, onWord }) {
  const pic = useMemo(() => facePicture(solid, { front: block.front, arrows: block.arrows !== false }), [solid, block.front, block.arrows])
  const asks = block.asks || []
  const [at, setAt] = useState(0)
  const [painted, setPainted] = useState([])
  const [wrong, setWrong] = useState(null)
  const ask = asks[at]
  const want = pic.faces.map((f, i) => (f.role === ask?.face ? i : -1)).filter((i) => i >= 0)
  const left = want.filter((i) => !painted.includes(i)).length
  const [won, setWon] = useState(false)

  const tap = (i) => {
    if (won) return
    const role = pic.faces[i].role
    if (role !== ask.face) { setWrong(role); return }
    setWrong(null)
    if (!ask.every) { setPainted((p) => [...new Set([...p, ...want])]); setWon(true); return }
    if (painted.includes(i)) return
    setPainted((p) => [...p, i])
    if (left === 1) setWon(true)
  }
  const next = () => {
    const wants = asks[at + 1]
    // A question that asks for every face of one kind starts with those faces white again.
    if (wants.every) setPainted((p) => p.filter((i) => pic.faces[i].role !== wants.face))
    setAt(at + 1); setWon(false); setWrong(null)
  }
  const again = () => { setAt(0); setPainted([]); setWon(false); setWrong(null) }
  if (!ask) return null
  const last = at === asks.length - 1

  return (
    <>
      <Head tag="👆 TAP THE FACE" block={block} onWord={onWord} />
      {asks.length > 1 && <div className="lhx-gs-num">QUESTION {at + 1} OF {asks.length}</div>}
      <div className="lhx-gs-ask"><InlineText text={ask.q} onWord={onWord} /></div>
      <svg className="lhx-vl-paper" viewBox={pic.viewBox.join(' ')} role="group" aria-label={`${solid.name}. Tap a face.`}>
        {pic.faces.map((f, i) => (
          <path
            key={i}
            d={f.d}
            fillRule="evenodd"
            role="button"
            tabIndex={0}
            aria-label={SIDE_NAMES[f.side]}
            aria-pressed={painted.includes(i)}
            className={`lhx-vl-face${painted.includes(i) ? ` lhx-vl-f-${f.role}` : ''}`}
            onClick={() => tap(i)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(i) } }}
          />
        ))}
        <g className="lhx-vl-over"><Shapes list={pic.shapes} font={pic.font} /></g>
      </svg>
      <p className={`lhx-try-fb${won ? ' is-ok' : wrong ? ' is-no' : ''}`} role="status">
        {won ? <InlineText text={ask.yes || `✓ Correct! That is the **${FACE_NAMES[ask.face]}**.`} onWord={onWord} /> : null}
        {!won && wrong ? <InlineText text={`${FACE_SAYS[wrong]} Look for the ${FACE_NAMES[ask.face]}.`} onWord={onWord} /> : null}
        {!won && !wrong && ask.every && left < want.length ? `Good. ${left} more to find.` : null}
      </p>
      {won && (
        <div className="lhx-fb-row">
          {last
            ? <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={again}>↺ Start again</button>
            : <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={next}>Next question →</button>}
        </div>
      )}
    </>
  )
}

/** First angle and third angle: the same views, moved. */
function Angles({ block, solid, onWord }) {
  const [angle, setAngle] = useState(block.angle === 'third' ? 'third' : 'first')
  const [lines, setLines] = useState(false)
  const iso = useMemo(() => isoPicture(solid, { arrows: ['F', 'E', 'P'] }), [solid])
  const both = useMemo(() => ({ first: sheet(solid, 'first', { sizes: false }), third: sheet(solid, 'third', { sizes: false }) }), [solid])
  const lay = useMemo(() => ({ first: sheetLayout(solid, 'first'), third: sheetLayout(solid, 'third') }), [solid])
  const now = both[angle]
  const third = angle === 'third'
  // The front view stays put in the middle; the other two move round it.
  const a = both.first.viewBox
  const b = both.third.viewBox
  const x0 = Math.min(a[0], b[0])
  const y0 = Math.min(a[1], b[1])
  const box = [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0]
  const font = box[2] * 0.036
  const base = { plan: lay.third.plan, end: lay.third.end }
  const move = (n) => ({ transform: `translate(${lay[angle][n][0] - base[n][0]}px, ${base[n][1] - lay[angle][n][1]}px)` })
  const layersAt3 = both.third.layers
  const dashes = (n) => viewShapes({ fills: [], marks: [], solid: [], dashed: both.third.views[n].dashed }, n === 'front' ? [0, 0] : base[n], { fill: false })

  return (
    <>
      <Head tag="🔀 FIRST ANGLE OR THIRD ANGLE" block={block} onWord={onWord} />
      <Paper viewBox={iso.viewBox} className="is-small" label={`${solid.name} with arrows F, E and P`}>
        <Shapes list={iso.shapes} font={iso.font} />
      </Paper>
      <div className="lhx-vl-row" role="group" aria-label="Choose the projection">
        <button type="button" className={`lhx-vl-go${!third ? ' is-on' : ''}`} aria-pressed={!third} onClick={() => setAngle('first')}>First angle</button>
        <button type="button" className={`lhx-vl-go${third ? ' is-on' : ''}`} aria-pressed={third} onClick={() => setAngle('third')}>Third angle</button>
        <button type="button" className={`lhx-vl-go${lines ? ' is-on' : ''}`} aria-pressed={lines} onClick={() => setLines((v) => !v)}>{lines ? 'Hide' : 'Show'} projection lines</button>
      </div>
      <Paper
        viewBox={box}
        label={third
          ? 'Third angle: the plan is above the front view and the end view is on the right'
          : 'First angle: the plan is below the front view and the end view is on the left'}
      >
        {lines && <Shapes list={[...now.layers.up, ...now.layers.across, ...now.layers.fold, ...now.layers.carry]} font={font} />}
        <Shapes list={[...layersAt3.front, ...dashes('front')]} font={font} />
        <g className="lhx-vl-move" style={move('plan')}><Shapes list={[...layersAt3.plan, ...dashes('plan')]} font={font} /></g>
        <g className="lhx-vl-move" style={move('end')}><Shapes list={[...layersAt3.end, ...dashes('end')]} font={font} /></g>
        <Shapes list={now.layers.labels} font={font} />
      </Paper>
      <p className="lhx-fb-say" role="status">
        <InlineText
          text={third
            ? '**Third angle: views STAY.** The top view stays on top. The view from the right stays on the right.'
            : '**First angle: views FLIP.** The top view flips to the bottom. The view from the right flips to the left.'}
          onWord={onWord}
        />
      </p>
    </>
  )
}

/** A drawing built one step at a time, with Back and Next. */
function Stepper({ steps, render, onWord }) {
  const [i, setI] = useState(0)
  const last = steps.length - 1
  return (
    <>
      {render(i)}
      <div className="lhx-gs-num" style={{ marginTop: 10 }}>STEP {i + 1} OF {steps.length}</div>
      <p className="lhx-fb-say lhx-vl-say" role="status" style={{ marginTop: 0 }}><InlineText text={steps[i].say} onWord={onWord} /></p>
      <div className="lhx-fb-row">
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" disabled={i === 0} onClick={() => setI(i - 1)}>← Back</button>
        {i < last
          ? <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => setI(i + 1)}>Next step →</button>
          : <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setI(0)}>↺ Start again</button>}
      </div>
    </>
  )
}

const ORDER = ['up', 'across', 'fold', 'carry', 'front', 'plan', 'end', 'hidden', 'sizes', 'labels']

function Build({ block, solid, onWord }) {
  const angle = block.angle === 'third' ? 'third' : 'first'
  const made = useMemo(() => sheet(solid, angle), [solid, angle])
  const steps = useMemo(() => sheetSteps(solid, angle), [solid, angle])
  const iso = useMemo(() => isoPicture(solid, { dims: true, letters: true }), [solid])
  return (
    <>
      <Head tag={`✍️ ORTHOGRAPHIC, STEP BY STEP · ${angle === 'third' ? 'THIRD' : 'FIRST'} ANGLE`} block={block} onWord={onWord} />
      <Paper viewBox={iso.viewBox} className="is-small" label={`${solid.name} in isometric with its sizes`}><Shapes list={iso.shapes} font={iso.font} /></Paper>
      <Stepper
        steps={steps}
        onWord={onWord}
        render={(i) => {
          const on = steps.slice(0, i + 1).flatMap((s) => s.add)
          return (
            <Paper viewBox={made.viewBox} label={`The sheet after step ${i + 1}`}>
              {ORDER.filter((l) => on.includes(l)).map((l) => (
                <Shapes key={l} list={made.layers[l]} font={made.font} fresh={steps[i].add.includes(l) && i < steps.length - 1} />
              ))}
            </Paper>
          )
        }}
      />
    </>
  )
}

function IsoBuild({ block, solid, onWord }) {
  const made = useMemo(() => isoBuildSteps(solid.w, solid.d, solid.h), [solid])
  return (
    <>
      <Head tag="✍️ DRAW IT STEP BY STEP · ISOMETRIC" block={block} onWord={onWord} />
      <Stepper
        steps={made.steps}
        onWord={onWord}
        render={(i) => (
          <Paper viewBox={made.viewBox} label={`The isometric box after step ${i + 1}`}>
            {made.steps.slice(0, i + 1).map((s, j) => <Shapes key={j} list={s.shapes} font={made.font} fresh={j === i && i < made.steps.length - 1} />)}
          </Paper>
        )}
      />
    </>
  )
}

/** Which of these drawings is the view from the arrow? */
function Spot({ block, solid, onWord }) {
  const [picked, setPicked] = useState({})
  const [last, setLast] = useState(null)
  const iso = useMemo(() => isoPicture(solid, { arrows: [LETTERS[block.view]] }), [solid, block.view])
  const cards = useMemo(() => (block.options || []).map((o) => {
    const s = getSolid(o.solid)
    return s ? { ...o, pic: flatPicture(s, o.view, { mirror: o.mirror, hidden: o.hidden, fill: false }) } : null
  }).filter(Boolean), [block.options])
  // One scale for every drawing, so a longer shape looks longer.
  const w = Math.max(...cards.map((c) => c.pic.viewBox[2]))
  const h = Math.max(...cards.map((c) => c.pic.viewBox[3]))
  const won = last != null && cards[last]?.correct
  const pick = (i) => {
    if (won) return
    setPicked((p) => ({ ...p, [i]: true }))
    setLast(i)
  }
  return (
    <>
      <Head tag="👀 SPOT THE VIEW" block={block} onWord={onWord} />
      <Paper viewBox={iso.viewBox} className="is-small" label={`${solid.name} with arrow ${LETTERS[block.view]}`}><Shapes list={iso.shapes} font={iso.font} /></Paper>
      <div className="lhx-gs-ask"><InlineText text={block.ask || `Which drawing is the **${VIEW_NAMES[block.view].toLowerCase()}** (from ${LETTERS[block.view]})?`} onWord={onWord} /></div>
      <div className="lhx-vl-cards">
        {cards.map((c, i) => {
          const [x, y, cw, ch] = c.pic.viewBox
          const state = picked[i] ? (c.correct ? ' is-ok' : ' is-no') : ''
          return (
            <button key={i} type="button" className={`lhx-vl-card${state}`} disabled={won} onClick={() => pick(i)} aria-label={`Drawing ${'ABCD'[i]}`}>
              <span aria-hidden="true">{'ABCD'[i]}</span>
              <svg viewBox={`${x - (w - cw) / 2} ${y - (h - ch) / 2} ${w} ${h}`} aria-hidden="true"><Shapes list={c.pic.shapes} font={5} /></svg>
            </button>
          )
        })}
      </div>
      {last != null && (
        <p className={`lhx-try-fb ${won ? 'is-ok' : 'is-no'}`} role="status">
          <InlineText text={won ? (block.correctNote || '✓ Correct!') : (cards[last]?.hint || 'Not that one. Look along the arrow and try again.')} onWord={onWord} />
        </p>
      )}
    </>
  )
}

/** Draw it on paper first, then open the finished sheet. */
function Reveal({ block, solid, onWord }) {
  const [open, setOpen] = useState(false)
  const angle = block.angle === 'third' ? 'third' : 'first'
  const iso = useMemo(() => isoPicture(solid, { dims: true, letters: true }), [solid])
  const made = useMemo(() => sheet(solid, angle), [solid, angle])
  return (
    <>
      <Head tag="📝 DRAW IT YOURSELF" block={block} onWord={onWord} />
      <Paper viewBox={iso.viewBox} label={`${solid.name} in isometric with its sizes`}><Shapes list={iso.shapes} font={iso.font} /></Paper>
      <p className="lhx-fb-say"><InlineText text={block.ask || `Draw the front view, end view and plan in **${angle} angle** on paper. Then check your drawing.`} onWord={onWord} /></p>
      {!open
        ? <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => setOpen(true)}>I have drawn it. Show the answer</button></div>
        : (
          <>
            <Paper viewBox={made.viewBox} label={`The finished ${angle} angle drawing of the ${solid.name}`}>
              {ORDER.map((l) => <Shapes key={l} list={made.layers[l]} font={made.font} />)}
            </Paper>
            {block.correctNote ? <p className="lhx-fb-say"><InlineText text={block.correctNote} onWord={onWord} /></p> : null}
          </>
        )}
    </>
  )
}

const MODES = { explore: Explore, angle: Angles, build: Build, isobuild: IsoBuild, spot: Spot, reveal: Reveal, faces: Faces, compare: Compare }

export default function ViewsLab({ block, onWord }) {
  const solid = getSolid(block?.solid)
  const Mode = MODES[block?.mode]
  if (!solid || !Mode) return null
  return (
    <div className="lhx-gs-card lhx-vl-card-wrap">
      <Mode block={block} solid={solid} onWord={onWord} />
    </div>
  )
}
