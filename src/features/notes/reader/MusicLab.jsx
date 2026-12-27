/**
 * MusicLab: the live music card of the note reader (`musiclab` blocks), with
 * sound, first used in Grade 7 Expressive Arts 3.1 to 3.5.
 *
 * Staff notation is a picture of a sound, and a learner who has never heard
 * the sound can only learn the picture by heart. Here every note is heard.
 * Four modes:
 *
 *   keys:   a keyboard under a staff. Tap a key: it sounds, and its note is
 *           written on the staff with its letter and sol-fa name.
 *   staff:  a big empty staff. Tap a line or a space and hear that note.
 *   tune:   written tunes with a Play button. Each note lights as it sounds.
 *   rhythm: the same with claps on one line.
 *
 * musicCore places every note and knows every name, and musicSound makes the
 * tones on the phone itself. A muted or very old phone still shows and lights
 * everything, and the card says in words that there is no sound. The lit note
 * only changes colour, so nothing moves for a learner who asked for less motion.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useSoundEffects from '../../../hooks/useSoundEffects'
import { LabFoot, LabHead } from './LabParts'
import useAskFlow from './useAskFlow'
import { canMakeSound, playEvents, playNote } from './musicSound'
import {
  INK, RANGE, SLOW_TEMPO, TEMPO, blackAfter, clefShapes, freqOf, headShape, inRange, keyName, keyWords, keysFor, layoutTune, ledgerShapes,
  letterWords, noteY, pitchAt, pitchesBetween, schedule, solfaOf, staffLines, staffWords, stepOf, tuneWords,
} from './musicCore'

const LIT = '#d2452f'
const clefOf = (clef) => (clef === 'bass' ? 'bass' : 'treble')

/** Draws the shapes musicCore lays out. Shapes of the note `lit` are drawn in red. */
function Shapes({ shapes, lit = null }) {
  return shapes.map((s, i) => {
    const on = lit != null && s.note === lit
    const pen = (c) => (on && c && c !== '#fff' ? LIT : c)
    const ends = s.round ? { strokeLinecap: 'round', strokeLinejoin: 'round' } : null
    switch (s.t) {
      case 'line': return <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={pen(s.stroke)} strokeWidth={s.width} />
      case 'path': return <path key={i} d={s.d} transform={s.transform} fill="none" stroke={pen(s.stroke)} strokeWidth={s.width} {...ends} />
      case 'circle': return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} transform={s.transform} fill={pen(s.fill)} />
      case 'rect': return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={pen(s.fill)} />
      case 'ellipse': return <ellipse key={i} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} transform={s.transform} fill={on && s.hollow ? '#ffe3a3' : pen(s.fill)} stroke={pen(s.stroke)} strokeWidth={s.width} data-lit={on || undefined} />
      default: return <text key={i} x={s.x} y={s.y} fontSize={s.size} fontWeight={s.weight} textAnchor="middle" fill={pen(s.fill)}>{s.s}</text>
    }
  })
}

/** Says so when the phone will stay quiet, and gives the one tap that turns the sound on. */
function SoundLine() {
  const { isMuted, toggleMute } = useSoundEffects()
  if (!canMakeSound()) return <p className="lhx-ml-quiet">This phone cannot play the sounds. You can still see the notes and their names.</p>
  if (!isMuted) return null
  return (
    <div className="lhx-ml-quiet">
      <span>🔇 The sound is off, so you will not hear the notes.</span>
      <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={toggleMute}>Turn the sound on</button>
    </div>
  )
}

/** Strikes one note at a time, and goes quiet when the card leaves the page. */
function useStrike() {
  const stop = useRef(null)
  useEffect(() => () => stop.current?.(), [])
  return useCallback((pitch) => { stop.current = playNote(freqOf(pitch)) }, [])
}

/* ── keys ── */

function Keys({ block, onWord }) {
  const flow = useAskFlow(block)
  const clef = clefOf(block.clef)
  const keys = useMemo(() => keysFor(clef, flow.asks.map((a) => a.want)), [clef, flow.asks])
  const [on, setOn] = useState(null)
  const strike = useStrike()
  const tap = (p) => { setOn(p); strike(p); flow.answer(p) }
  const clear = () => setOn(null)

  const gap = 15
  const top = 36
  const x = 205
  const shapes = [...staffLines(6, top, 308, gap), ...clefShapes(clef, 6 + gap * 1.9, top, gap)]
  if (on) shapes.push(...ledgerShapes(on, clef, x, top, gap), headShape(x, noteY(on, clef, top, gap), gap, 4))
  const want = flow.ask?.want
  const hint = on && want ? `Not yet. Look further to the ${stepOf(want) > stepOf(on) ? 'right, where the notes are higher' : 'left, where the notes are lower'}.` : ''
  return (
    <div className="lhx-gs-card">
      <LabHead tag="🎹 PLAY THE KEYS" block={block} flow={flow} onWord={onWord} />
      <SoundLine />
      <div className="lhx-cc-pic lhx-ml-pic">
        <svg viewBox="0 0 320 156" role="img" aria-label={`A staff with the ${clef} clef. ${on ? staffWords(on, clef) : 'No note is written yet.'}`}>
          <rect width="320" height="156" fill="#fff" />
          <Shapes shapes={shapes} />
          {on && <text x="262" y={top + gap * 2 + 6} fontSize="17" fontWeight="800" textAnchor="middle" fill="#1f5fa8" stroke="#fff" strokeWidth="6" paintOrder="stroke">{on[0]} ({solfaOf(on, clef)})</text>}
        </svg>
      </div>
      <p className="lhx-cc-state" role="status">{on ? keyWords(on, clef) : 'Tap a white key.'}</p>
      <div className="lhx-ml-keys">
        <div role="group" aria-label="Piano keys" style={{ minWidth: keys.length * 29 }}>
          {keys.map((p, i) => (
            <span key={p} className="lhx-ml-key">
              <button type="button" data-pitch={p} aria-label={keyName(p, clef)} aria-pressed={on === p} className={on === p ? 'is-on' : ''} onClick={() => tap(p)}>{p[0]}</button>
              {i < keys.length - 1 && blackAfter(p) && <i aria-hidden="true" />}
            </span>
          ))}
        </div>
      </div>
      <LabFoot block={block} flow={flow} onWord={onWord} hint={hint} onAgain={clear} onNext={clear} />
    </div>
  )
}

/* ── staff ── */

const STEP = 28 // one line or space of the big staff: 24 px on a 360 px phone
const BIG = 290

function Staff({ block, onWord }) {
  const flow = useAskFlow(block)
  const clef = clefOf(block.clef)
  const [lo, hi] = RANGE[clef]
  const all = useMemo(() => pitchesBetween(lo, hi), [lo, hi])
  const [on, setOn] = useState(null)
  const strike = useStrike()
  const put = (p) => { setOn(p); strike(p); flow.answer(p) }
  const clear = () => setOn(null)
  // The first tap on Up or Down puts a note on the middle line.
  const middle = pitchAt(stepOf(lo) + 6)
  const move = (by) => put(on ? pitchAt(Math.min(stepOf(hi), Math.max(stepOf(lo), stepOf(on) + by))) : middle)

  const gap = STEP * 2
  const top = STEP * 3
  const height = STEP * (all.length + 1)
  const x = 214
  const shapes = [...staffLines(0, top, BIG, gap).map((s) => ({ ...s, width: 3 })), ...clefShapes(clef, clef === 'treble' ? 74 : 62, top, gap)]
  const want = flow.ask?.want
  const hint = on && want ? `Not yet. Look ${stepOf(want) > stepOf(on) ? 'higher' : 'lower'} on the staff.` : ''
  return (
    <div className="lhx-gs-card">
      <LabHead tag="🎼 TAP THE STAFF" block={block} flow={flow} onWord={onWord} />
      <SoundLine />
      <div className="lhx-cc-pic lhx-ml-pic">
        <svg viewBox={`0 0 ${BIG} ${height}`} role="img" aria-label={`A big staff with the ${clef} clef. ${on ? staffWords(on, clef) : 'No note is written yet.'}`}>
          <rect width={BIG} height={height} fill="#fff" />
          <Shapes shapes={shapes} />
          {on && (
            <g>
              {ledgerShapes(on, clef, x, top, gap).map((s, i) => <line key={i} x1={x - 48} x2={x + 48} y1={s.y1} y2={s.y2} stroke={s.stroke} strokeWidth="3" />)}
              <ellipse cx={x} cy={noteY(on, clef, top, gap)} rx="32" ry="21" transform={`rotate(-20 ${x} ${noteY(on, clef, top, gap)})`} fill="#ffe3a3" stroke={INK} strokeWidth="7" />
              <text x={x} y={noteY(on, clef, top, gap) + 8} fontSize="22" fontWeight="900" textAnchor="middle" fill={INK}>{on[0]}</text>
            </g>
          )}
          {all.map((p) => <rect key={p} data-pitch={p} className="lhx-ml-tap" x="0" y={noteY(p, clef, top, gap) - STEP / 2} width={BIG} height={STEP} fill="transparent" onClick={() => put(p)} />)}
        </svg>
      </div>
      <p className="lhx-cc-state" role="status">{on ? staffWords(on, clef) : 'Tap a line or a space.'}</p>
      <div className="lhx-fb-row lhx-ml-row">
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => move(1)}>↑ Up</button>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => move(-1)}>↓ Down</button>
        {on && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => strike(on)}>🔊 Hear {letterWords(on)} again</button>}
      </div>
      <LabFoot block={block} flow={flow} onWord={onWord} hint={hint} onAgain={clear} onNext={clear} />
    </div>
  )
}

/* ── tune and rhythm ── */

/** The width of an element, 0 until it is known. */
function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, width]
}

/** A pitch the clef cannot show is left out of the drawing by turning it into a rest. */
function cleanTune(tune) {
  const clef = tune?.clef === 'treble' || tune?.clef === 'bass' ? tune.clef : 'none'
  const notes = (Array.isArray(tune?.notes) ? tune.notes : []).filter((n) => n && n.b > 0)
    .map((n) => (clef === 'none' ? (n.n === 'r' ? n : { ...n, n: 'x' }) : n.n === 'r' || inRange(n.n, clef) ? n : { ...n, n: 'r' }))
  return { name: tune?.name || '', clef, notes }
}

function Tune({ tune, labels, wide, lit, playing, onPlay }) {
  const short = useMemo(() => layoutTune(tune, { perLine: 2, w: 280, labels, labelSize: 13.5 }), [tune, labels])
  // A tablet or computer has room for four bars a line; a tune of one line stays as it is.
  const long = wide && short.length > 1
  const w = long ? 600 : 280
  const lines = useMemo(() => (long ? layoutTune(tune, { perLine: 4, w: 600, labels, labelSize: 13.5 }) : short), [tune, labels, long, short])
  if (!lines.length) return null
  return (
    <section className="lhx-ml-tune">
      <div className="lhx-ml-name">
        <b>{tune.name}</b>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" aria-label={`${playing ? 'Stop' : 'Play'} ${tune.name}`} onClick={onPlay}>{playing ? '■ Stop' : '▶ Play'}</button>
      </div>
      <div className={`lhx-cc-pic lhx-ml-pic${long ? ' is-long' : ''}`} role="img" aria-label={`${tune.name}. ${tuneWords(tune)}`}>
        {lines.map((l, i) => (
          <svg key={i} viewBox={`-3 ${l.top - 7} ${w + 7} ${l.bottom - l.top + 14}`} aria-hidden="true">
            <Shapes shapes={l.shapes} lit={lit} />
          </svg>
        ))}
      </div>
    </section>
  )
}

function Tunes({ block, onWord }) {
  const rhythm = block.mode === 'rhythm'
  const flow = useAskFlow(null)
  const tunes = useMemo(() => (Array.isArray(block.tunes) ? block.tunes.map(cleanTune) : []), [block.tunes])
  const [box, width] = useWidth()
  const [slow, setSlow] = useState(false)
  const [now, setNow] = useState({ tune: null, note: null })
  const stop = useRef(null)
  useEffect(() => () => stop.current?.(), [])

  const play = (i, tempo = slow ? SLOW_TEMPO : TEMPO) => {
    stop.current?.()
    setNow({ tune: i, note: null })
    let mine = null
    mine = playEvents(schedule(tunes[i].notes, tempo), {
      onNote: (k) => setNow({ tune: i, note: k }),
      onEnd: () => { if (!mine || stop.current === mine) setNow({ tune: null, note: null }) },
    })
    stop.current = mine
  }
  const halt = () => stop.current?.()
  const speed = () => {
    setSlow(!slow)
    // A tune that is playing starts again at the new speed.
    if (now.tune != null) play(now.tune, slow ? TEMPO : SLOW_TEMPO)
  }
  const name = now.tune != null ? tunes[now.tune]?.name : ''
  return (
    <div className="lhx-gs-card" ref={box}>
      <LabHead tag={rhythm ? '👏 PLAY AND CLAP' : '🎵 PLAY THE TUNE'} block={block} onWord={onWord} />
      <SoundLine />
      {tunes.map((t, i) => (
        <Tune
          key={i}
          tune={t}
          labels={rhythm ? 'none' : block.labels}
          wide={width >= 480}
          lit={now.tune === i && now.note >= 0 ? now.note : null}
          playing={now.tune === i}
          onPlay={() => (now.tune === i ? halt() : play(i))}
        />
      ))}
      <div className="lhx-fb-row">
        <button type="button" aria-pressed={slow} className={`lhx-btn lhx-btn-second lhx-btn-sm${slow ? ' lhx-ml-on' : ''}`} onClick={speed}>🐢 Slower{slow ? ' ✓' : ''}</button>
      </div>
      <p className="lhx-cc-state lhx-ml-now" role="status">{name ? `Playing: ${name}` : `Tap Play to ${rhythm ? 'hear the claps' : 'listen'}.`}</p>
      <LabFoot block={block} flow={flow} onWord={onWord} />
    </div>
  )
}

export default function MusicLab({ block, onWord }) {
  if (block?.mode === 'tune' || block?.mode === 'rhythm') return <Tunes block={block} onWord={onWord} />
  if (block?.mode === 'staff') return <Staff block={block} onWord={onWord} />
  return <Keys block={block} onWord={onWord} />
}
