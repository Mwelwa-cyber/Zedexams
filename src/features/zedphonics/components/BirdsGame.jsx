import { useCallback, useEffect, useRef, useState } from 'react'
import { deviceVoiceUsable } from '../../../utils/deviceVoice'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { SONG, sing, wakeSong } from '../lib/birdSong'
import { barsGone, flightOf, flockFit, flockOf, nextTurn, rowOf, startPart, tapBird, turnDone } from '../lib/birdsCore'
import { recordingFor } from '../lib/recordings'
import { wideOf } from '../lib/slideCore'
import { underStrip } from '../lib/stripFit'
import BarsLeft from './BarsLeft'
import FlyingBird from './FlyingBird'
import { CloseIcon, SpeakerIcon } from './Icons'
import { Note } from './LessonFrame'
import Points from './Points'
import { useStage } from './stageContext'

const PRAISE = ['Yes!', 'Great job!', 'Super!']
/** How long after the last tap, or the last time, what to find is said again. */
const AGAIN = 5000

const Cloud = () => (
  <svg className="zph-cloud" viewBox="0 0 80 36" aria-hidden="true"><path d="M16 34a14 14 0 0 1 2-28 20 20 0 0 1 36 2 13 13 0 0 1 8 26z" fill="#fff" opacity=".75" /></svg>
)

/** Birds too far off to carry anything: only two wings, and nothing to tap. */
const FarAway = () => (
  <div className="zph-far-birds" aria-hidden="true">
    {[0, 1, 2].map((i) => <svg key={i} viewBox="0 0 24 10"><path d="M1 3c4-3 8-2 11 4 3-6 7-7 11-4" fill="none" stroke="#7f93c4" strokeWidth="1.8" strokeLinecap="round" /></svg>)}
  </div>
)

/**
 * One bird and the letters it carries. The row takes it across; inside, it
 * climbs and glides, and its wings beat, each by a CSS animation of its own, so
 * a busy phone cannot make it stutter. The whole of it, and a little around
 * it, can be tapped.
 */
function Flyer({ text, tint, mood, flight, onTap }) {
  const got = mood === 'is-got'
  return (
    <div className="zph-lane" style={flight}>
      <div className="zph-climb">
        <button
          type="button" className={`zph-bird ${mood}`} aria-label={text} disabled={got} style={{ '--ems': wideOf(text) }}
          // A moving bird is caught as the finger lands. A click with no
          // finger or mouse behind it is a keyboard or a screen reader.
          onPointerDown={(e) => { if (!e.button) onTap() }}
          onClick={(e) => { if (!e.detail) onTap() }}
        >
          <span className="zph-bird-fly"><span className="zph-bird-turn"><span className="zph-bird-tilt"><FlyingBird tint={tint} /></span></span></span>
          <span className="zph-bird-says zph-reading">{text}</span>
          {got && <span className="zph-burst" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((k) => <i key={k} />)}<b>+1</b></span>}
        </button>
      </div>
    </div>
  )
}

/**
 * One part of the game: birds cross the sky with letters, and the child taps the
 * ones that were asked for. A voice says what to find, and says it again until
 * the birds are found. The letters are written only where nothing can say them:
 * a sound with no recording yet, a word on a phone with no voice.
 * A wrong tap costs one of the bars in the strip, and three right ones in a row win one back.
 * `points` were earned before this part, and
 * `where` says which part it is.
 */
export default function BirdsGame({ part, where, back = 'Back to the groups', points, onPoint, onDone, onLeave }) {
  const fit = useStage()
  const voice = useVoice()
  const { later, stop } = useTimers()
  const { later: afterSong, stop: unsay } = useTimers()
  const { later: afterWait, stop: endWait } = useTimers()
  const sky = useRef(null)
  const [state, setState] = useState(() => startPart(part))
  const [note, setNote] = useState('')
  const [leaving, setLeaving] = useState(false)
  // The live state for taps, which can come faster than a render.
  const live = useRef(state)
  // What was asked for is about to be said again, once a bird has sung.
  const saying = useRef(false)
  const put = (next) => { live.current = next; setState(next) }

  const turn = state.turns[state.at]
  const { t, slot, like, word } = turn
  const { words, sound, tell, hush } = voice
  const recorded = Boolean(recordingFor(slot))
  // Can the child hear what to find? If not, the letters are written beside the button.
  const heard = recorded || (Boolean(word) && deviceVoiceUsable())
  /** Only the sound, or the word. */
  const hear = useCallback(() => { if (word) words(t, slot); else sound(slot) }, [t, slot, word, words, sound])
  /** The whole ask, at the start of a turn and when the child presses the button. A sound is never put into the device's own voice. */
  const ask = useCallback(() => {
    if (recorded) { tell('Tap on', slot); return }
    if (!word) sound(slot)
    words(word ? `Tap on ${t}` : `Tap on this one${like ? `, as in ${like}` : ''}`)
  }, [recorded, t, slot, like, word, words, sound, tell])
  useEffect(() => { ask() }, [state.at, state.round, ask])

  // Said again and again while there is something to find. A tap starts the wait anew.
  const [taps, setTaps] = useState(0)
  const found = turnDone(state) || barsGone(state)
  useEffect(() => {
    if (!heard || found) return undefined
    const again = () => { hear(); afterWait(AGAIN, again) }
    const wait = () => { endWait(); if (document.hidden) hush(); else afterWait(AGAIN, again) }
    wait()
    document.addEventListener('visibilitychange', wait)
    return () => { endWait(); document.removeEventListener('visibilitychange', wait) }
  }, [heard, found, taps, state.at, state.round, hear, hush, afterWait, endWait])

  // A phone may let sound start only as a finger lifts.
  useEffect(() => {
    const lifts = ['pointerup', 'touchend', 'click', 'keydown']
    lifts.forEach((e) => document.addEventListener(e, wakeSong, true))
    return () => lifts.forEach((e) => document.removeEventListener(e, wakeSong, true))
  }, [])

  /** The bird sings and nothing talks over it. What the child must hear comes after, also when the bird cut it short. */
  const answer = (i, right, thenHear) => {
    const cut = voice.hush()
    sing(i + live.current.at, right)
    if (!heard || (!thenHear && !cut && !saying.current)) return
    unsay()
    saying.current = true
    afterSong(SONG, () => { saying.current = false; hear() })
  }

  const say = (text, ms) => {
    stop()
    setNote(text)
    later(ms, () => { setNote(''); put({ ...live.current, near: -1 }) })
  }

  const tap = (i) => {
    const before = live.current
    const next = tapBird(before, i)
    if (next === before || leaving) return
    put(next)
    setTaps((n) => n + 1)
    if (barsGone(next)) {
      // The last bar is gone: the birds fly off, and the part starts again with every bar back. The points stay.
      voice.hush()
      unsay()
      saying.current = false
      sing(i + next.at, false)
      stop()
      setNote('Let\u2019s start again!')
      afterSong(SONG, () => words('Let\u2019s start again!'))
      later(1700, () => setLeaving(true))
      later(2600, () => { setNote(''); setLeaving(false); put(startPart(part, next.round + 1)) })
      return
    }
    if (next.points === before.points) {
      answer(i, false, next.misses === 2)
      say(next.misses === 2 ? 'Listen again' : 'Try again', next.misses === 2 ? 2200 : 1400)
      if (next.misses !== 2) return
      // Changing the animation itself would make every bird jump.
      sky.current?.getAnimations?.({ subtree: true }).forEach((a) => { if (a.animationName === 'zph-cross') a.updatePlaybackRate(0.5) })
      return
    }
    onPoint()
    answer(i, true, true)
    if (!turnDone(next)) return
    stop()
    setNote(PRAISE[next.at % PRAISE.length])
    later(1250, () => setLeaving(true))
    later(2100, () => {
      const after = nextTurn(live.current)
      setNote('')
      setLeaving(false)
      if (after) put(after); else onDone()
    })
  }

  const birds = flockOf(state)
  const room = underStrip(fit)
  const { rows, u } = flockFit(room)
  return (
    <div className="zph-game" data-find={t} style={{ '--strip': `${room.strip}px`, gap: `${room.gap}px` }}>
      <div className="zph-strip">
        <button type="button" className="zph-round" aria-label={back} onClick={onLeave}><CloseIcon /></button>
        <div className="zph-strip-ask">
          <button type="button" className="zph-big-say" aria-label="Hear what to tap" onClick={ask}><SpeakerIcon size={28} /></button>
          {/* The children who play cannot read yet: no words here, and the letters only where nothing can say them. */}
          <p className={heard ? 'sr-only' : 'zph-ask'}><span className="sr-only">Tap on </span><b className="zph-reading" style={{ '--ems': wideOf(t) }}>{t}</b></p>
        </div>
        <div className="zph-strip-where">
          {voice.waiting ? <Note text="Sound to come" /> : <span className="zph-where">{where}</span>}
          <div className="zph-bars" role="img" aria-label={`Turn ${state.at + 1} of ${state.turns.length}`}>
            {state.turns.map((_, i) => <span key={i} className={i < state.at ? 'is-done' : i === state.at ? 'is-now' : ''} />)}
          </div>
        </div>
        <BarsLeft left={state.bars} won={state.won} />
        <Points points={points} />
      </div>
      <div className="zph-sky" ref={sky} style={{ '--u': `${u}px` }}>
        <Cloud /><Cloud /><FarAway />
        <div key={`${state.round}-${state.at}`} className={`zph-flock ${leaving ? 'is-leaving' : ''}`}>
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className={`zph-birds-row ${row === 1 ? 'is-left' : ''}`} style={{ '--down': `${(row + 0.5) / rows * 100}%` }}>
              {birds.map((text, i) => {
                if (rowOf(i, rows) !== row) return null
                const mood = state.found.includes(i) ? 'is-got' : state.near === i ? 'is-near' : state.help && text === t ? 'is-glowing' : ''
                // A bird keeps its place in the flock for the whole turn.
                return <Flyer key={i} text={text} tint={i + state.at} mood={mood} flight={flightOf(i, birds.length, room)} onTap={() => tap(i)} />
              })}
            </div>
          ))}
        </div>
        <p className={`zph-sky-note ${note ? 'is-on' : ''}`} role="status">{note}</p>
      </div>
    </div>
  )
}
