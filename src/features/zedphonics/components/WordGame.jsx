import { useCallback, useEffect, useRef, useState } from 'react'
import { deviceVoiceUsable } from '../../../utils/deviceVoice'
import { playRight, playWrong, unlockOnFirstTap } from '../../../utils/soundEffects'
import useTileDrag from '../hooks/useTileDrag'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { recordingFor } from '../lib/recordings'
import { cheerFor } from '../lib/roundCore'
import { wideOf } from '../lib/slideCore'
import { askSound, built, glowing, nextBuild, placeTile, startBuild } from '../lib/wordGame'
import GameFrame, { Stars } from './GameFrame'
import Picture from './Picture'
import { useStage } from './stageContext'

const AFTER_CUE = 500
/** How long each tile is lit as the word is sounded out. */
const A_SOUND = 600

/**
 * A word is said, and the child finds its sounds one by one: the first, the
 * next, the last, each letter dragged or tapped into its box. Then the tiles
 * light up in turn, the word is said and a cheer follows. A single sound is only
 * ever a recording: until there is one its tile lights up in silence.
 */
export default function WordGame({ items, where, points, onPoint, onMatch, onDone, onLeave }) {
  const fit = useStage()
  const { words: say, sound } = useVoice()
  const { later, stop } = useTimers()
  const boxes = useRef(null)
  const [state, setState] = useState(() => startBuild(items))
  const [note, setNote] = useState('')
  const [near, setNear] = useState(-1)
  const [lit, setLit] = useState(-1)
  const live = useRef(state)
  const put = (next) => { live.current = next; setState(next) }
  useEffect(unlockOnFirstTap, [])

  const { item } = state.turns[state.at]
  const { text, parts, tiles } = item
  const whole = built(state)
  const box = state.filled.length
  const hint = glowing(state)
  const ask = whole ? text : askSound(item, box)
  const question = useCallback(() => say(ask), [say, ask])
  // Each new word asks for its first sound at once; the next ones wait for the chime.
  useEffect(() => { say(askSound(item, 0)) }, [state.at, item, say])

  const place = (i) => {
    home()
    const before = live.current
    const next = placeTile(before, i)
    if (next === before) return
    stop()
    put(next)
    if (next.filled.length === before.filled.length) {
      const shown = next.misses >= 2
      playWrong()
      setNear(i)
      setNote(shown ? 'It is this one.' : 'Try again')
      later(AFTER_CUE, () => say(shown ? askSound(item, next.filled.length) : 'Try again'))
      later(700, () => setNear(-1))
      later(2000, () => setNote(''))
      return
    }
    playRight()
    setNear(-1)
    setNote('')
    if (!built(next)) { later(AFTER_CUE, () => say(askSound(item, next.filled.length))); return }
    const cheer = cheerFor(next.at + points)
    if (next.stars > before.stars) { onPoint(); onMatch(item.id) }
    parts.forEach((part, k) => later(AFTER_CUE + k * A_SOUND, () => { setLit(k); if (recordingFor(part.slot)) sound(part.slot) }))
    const end = AFTER_CUE + parts.length * A_SOUND
    // One breath: the cheer never talks over the word.
    later(end, () => { setLit(parts.length); setNote(cheer); say(`${text}. ${cheer}`) })
    later(end + 2500, () => {
      const after = nextBuild(live.current)
      setNote('')
      setLit(-1)
      if (after) put(after); else onDone()
    })
  }

  const { tile, home } = useTileDrag(fit, {
    // Let go over the boxes, it goes into the next empty one.
    onDrop: (i, r) => {
      const b = boxes.current.getBoundingClientRect()
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]
      if (x > b.left && x < b.right && y > b.top && y < b.bottom) place(i); else home()
    },
    onTap: place,
  })

  const silent = !recordingFor(item.slot) && !deviceVoiceUsable()
  return (
    <GameFrame
      ask={ask} say={question} note={note} where={where} at={state.at} of={state.turns.length} points={points} onLeave={onLeave}
      // A phone with no voice of its own can't say the word, so a grown-up reads it out.
      beside={silent && <p className="zph-ask">Grown-up, say: <b className="zph-reading" style={{ '--ems': wideOf(text) }}>{text}</b></p>}
    >
      <div key={state.at} className="zph-make zph-word-game has-pair" style={{ '--parts': tiles.length, '--ems': Math.max(1, ...tiles.map((t) => wideOf(t.text))) }}>
        <div className="zph-make-row" ref={boxes}>
          {parts.map((part, k) => {
            const full = k < box
            const look = full ? `is-full is-${part.tint}` : k === box ? 'is-asked' : ''
            return (
              <button
                key={k} type="button" data-slot className={`zph-slot zph-reading ${look} ${lit === k || lit === parts.length ? 'is-sung' : ''}`}
                aria-label={full ? `Box ${k + 1}: ${part.text}` : `Box ${k + 1}, empty`} onClick={question}
              >
                {full && part.text}
              </button>
            )
          })}
        </div>
        <div className="zph-make-row">
          {whole ? (
            <div className="zph-word-built">
              {item.pic && lit === parts.length && <span className="zph-card"><Picture name={item.pic} /></span>}
              <img className="zph-cheer" src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" />
              <Stars more={!state.helped} />
            </div>
          ) : tiles.map((t, i) => (
            <div key={i} className="zph-tile-space">
              {!state.filled.includes(i) && (
                <button type="button" aria-label={`Letter ${t.text}`} {...tile(i)} className={`zph-part zph-reading ${hint === i ? 'is-hint' : ''} ${near === i ? 'is-near' : ''}`}>{t.text}</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </GameFrame>
  )
}
