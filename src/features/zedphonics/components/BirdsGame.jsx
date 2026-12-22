import { useEffect, useRef, useState } from 'react'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { askFor } from '../lib/birds'
import { birdScale, crossingOf, flockOf, nextTurn, startPart, tapBird, turnDone } from '../lib/birdsCore'
import { wideOf } from '../lib/slideCore'
import Bird from './Bird'
import { CloseIcon, SpeakerIcon } from './Icons'
import { Note } from './LessonFrame'
import Points from './Points'
import { useStage } from './stageContext'

const PRAISE = ['Yes!', 'Great job!', 'Super!']

const Cloud = () => (
  <svg className="zph-cloud" viewBox="0 0 80 36" aria-hidden="true"><path d="M16 34a14 14 0 0 1 2-28 20 20 0 0 1 36 2 13 13 0 0 1 8 26z" fill="#fff" opacity=".75" /></svg>
)

/**
 * One part of a group: birds cross the sky with letters, and the child taps the
 * ones that were asked for. The letters to find stay on the screen, because
 * most sounds have no recording yet. `points` were earned before this part.
 */
export default function BirdsGame({ group, at, points, onPoint, onDone, onLeave }) {
  const fit = useStage()
  const voice = useVoice()
  const { later, stop } = useTimers()
  const sky = useRef(null)
  const [state, setState] = useState(() => startPart(group.parts[at]))
  const [note, setNote] = useState('')
  const [leaving, setLeaving] = useState(false)
  // The live state for taps, which can come faster than a render.
  const live = useRef(state)
  const put = (next) => { live.current = next; setState(next) }

  const turn = state.turns[state.at]
  const { t, slot, like, word } = turn
  const hear = () => (word ? voice.words(t, slot) : voice.sound(slot))
  // Said once at the start of each turn; after that when the child asks.
  const { words, sound } = voice
  useEffect(() => { if (word) words(t, slot); else sound(slot) }, [state.at, t, slot, word, words, sound])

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
    if (next.points === before.points) {
      say(next.misses === 2 ? 'Listen again' : 'Try again', next.misses === 2 ? 2200 : 1400)
      if (next.misses !== 2) return
      hear()
      // Changing the animation itself would make every bird jump.
      sky.current?.getAnimations?.({ subtree: true }).forEach((a) => { if (a.animationName === 'zph-cross') a.updatePlaybackRate(0.5) })
      return
    }
    onPoint()
    hear()
    if (!turnDone(next)) return
    stop()
    setNote(PRAISE[next.at % PRAISE.length])
    later(1100, () => setLeaving(true))
    later(2000, () => {
      const after = nextTurn(live.current)
      setNote('')
      setLeaving(false)
      if (after) put(after); else onDone()
    })
  }

  const birds = flockOf(state)
  const size = birdScale(fit)
  return (
    <>
      <div className="zph-rail">
        <button type="button" className="zph-round" aria-label="Back to the groups" onClick={onLeave}><CloseIcon /></button>
        <button type="button" className="zph-big-say" aria-label="Hear what to tap" onClick={hear}><SpeakerIcon size={38} /></button>
        <p className="zph-ask">{askFor(turn)} <b className="zph-reading">{t}</b>{like && <span>as in {like}</span>}</p>
        <Note waiting={voice.waiting} />
      </div>
      <div className="zph-mid zph-sky" ref={sky} style={{ '--u': `${size}px` }}>
        <Cloud /><Cloud />
        <div key={state.at} className={`zph-flock ${turn.few ? 'is-fewer' : ''} ${leaving ? 'is-leaving' : ''}`}>
          {birds.map((text, i) => {
            const got = state.found.includes(i)
            const mood = got ? 'is-got' : state.near === i ? 'is-near' : state.help && text === t ? 'is-glowing' : ''
            return (
              // A bird keeps its place in the flock for the whole turn.
              <div key={i} className={`zph-lane ${i % 2 ? 'is-low' : ''}`} style={crossingOf(i, birds.length, fit)}>
                <button
                  type="button" className={`zph-bird zph-reading ${mood}`} aria-label={text} disabled={got}
                  style={{ '--ems': wideOf(text) }}
                  // A moving bird is caught as the finger lands. A click with no
                  // finger or mouse behind it is a keyboard or a screen reader.
                  onPointerDown={(e) => { if (!e.button) tap(i) }}
                  onClick={(e) => { if (!e.detail) tap(i) }}
                >
                  <span className="zph-bird-fly"><Bird tint={i + state.at} /></span>
                  <span className="zph-bird-says">{text}</span>
                  {got && <span className="zph-plus" aria-hidden="true">+1</span>}
                </button>
              </div>
            )
          })}
        </div>
        <p className={`zph-sky-note ${note ? 'is-on' : ''}`} role="status">{note}</p>
      </div>
      <div className="zph-rail">
        <Points points={points} />
        <span className="zph-where">Group {group.n}{group.parts.length > 1 && `, part ${at + 1} of ${group.parts.length}`}</span>
        <div className="zph-bars" role="img" aria-label={`Turn ${state.at + 1} of ${state.turns.length}`}>
          {state.turns.map((_, i) => <span key={i} className={i < state.at ? 'is-done' : i === state.at ? 'is-now' : ''} />)}
        </div>
      </div>
    </>
  )
}
