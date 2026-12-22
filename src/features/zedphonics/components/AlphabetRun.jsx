import { useCallback, useEffect, useRef, useState } from 'react'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { ALL_LETTERS, openLetter, openSound, slideLetter, soundDone } from '../lib/alphabetCore'
import { spotIn } from '../lib/stageFitCore'
import { ALPHABET, PICTURES, pictureUrl, soundLabel, soundSlot } from '../lib/zedphonicsContent'
import { BackIcon, CloseIcon, NextIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, Note, SoftButton } from './LessonFrame'
import LetterPair from './LetterPair'
import Picture from './Picture'
import { useStage } from './stageContext'

/**
 * The alphabet, one letter and one sound at a time, with its pictures on top.
 * The child listens, then slides a finger along the line. A letter with more
 * than one sound moves to the next one by itself. The last page has all 26.
 */
export default function AlphabetRun({ onLeave }) {
  const { up } = useStage()
  const voice = useVoice()
  const speech = useTimers()
  const turning = useTimers()
  const [state, setState] = useState(() => openLetter(0))
  const [lit, setLit] = useState(false)
  // The live state for pointer events, which can come faster than a render.
  const live = useRef(state)
  const drag = useRef(null)
  const slid = useRef(false)

  const put = useCallback((next) => { live.current = next; setState(next) }, [])
  // Only ever the letter's sound. Its name is not taught here.
  const listen = (i, n) => {
    const { letter, sounds } = ALPHABET[i]
    speech.stop()
    setLit(true)
    voice.sound(soundSlot(letter, sounds[n].kind))
    speech.later(900, () => setLit(false))
  }

  const toLetter = (i) => {
    turning.stop()
    speech.stop()
    setLit(false)
    drag.current = null
    const next = openLetter(i)
    put(next)
    if (next.i < ALL_LETTERS) listen(next.i, 0)
  }
  const toSound = (n) => {
    turning.stop()
    put(openSound(live.current, n))
    listen(live.current.i, n)
  }
  const slide = (p) => {
    const before = live.current
    const next = slideLetter(before, p)
    if (next === before) return
    put(next)
    if (!soundDone(next)) return
    drag.current = null
    listen(next.i, next.n)
    turning.stop()
    if (next.n + 1 < ALPHABET[next.i].sounds.length) turning.later(1300, () => toSound(next.n + 1))
  }

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button) return
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return
      d.moved = true
      slid.current = true
      e.currentTarget.setPointerCapture?.(d.id)
      put({ ...live.current, held: true })
    }
    slide(spotIn(e, e.currentTarget.querySelector('[data-line]').getBoundingClientRect(), up).x)
  }
  const lift = () => {
    drag.current = null
    if (live.current.held) put({ ...live.current, held: false })
    setTimeout(() => { slid.current = false }, 0)
  }
  const key = (e) => {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!dir) return
    e.preventDefault()
    slide(live.current.p + dir * 0.25)
  }

  const { i, n, p, held, begun } = state
  const all = i === ALL_LETTERS
  const where = all ? 'A to Z' : `Letter ${i + 1} of ${ALL_LETTERS}`
  const now = ALPHABET[Math.min(i, ALL_LETTERS - 1)]
  const done = soundDone(state)
  const at = `${Math.round(p * 100)}%`

  // The next letter's pictures are fetched while the child is on this one.
  const coming = all ? null : ALPHABET[i + 1]
  useEffect(() => {
    if (!coming || typeof Image === 'undefined') return
    coming.sounds.flatMap((s) => s.pics).forEach((name) => {
      if (PICTURES[name].file) new Image().src = pictureUrl(PICTURES[name].file)
    })
  }, [coming])

  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label="Leave the alphabet" onClick={onLeave}><CloseIcon /></button>
        </div>
        <h1 className="zph-title">The alphabet</h1>
        <div className="zph-far" aria-hidden="true"><span style={{ width: `${Math.min(ALL_LETTERS, i + 1) / ALL_LETTERS * 100}%` }} /></div>
        <span className="zph-where">{where}</span>
        {!all && (
          <button type="button" className="zph-big-say" aria-label="Listen to the sound" onClick={() => listen(i, n)}><SpeakerIcon size={44} /></button>
        )}
        <Note waiting={voice.waiting} />
      </div>
      {all ? (
        <div className="zph-mid zph-letters">
          {ALPHABET.map(({ letter }, k) => (
            <button key={letter} type="button" className="zph-reading" onClick={() => toLetter(k)}><LetterPair letter={letter} /></button>
          ))}
        </div>
      ) : (
        <div className="zph-mid zph-letter">
          <div
            className={`zph-card zph-letter-card ${done ? 'is-done' : ''} ${held ? 'is-held' : ''}`}
            role="slider" tabIndex={0} aria-label={`Slide under ${soundLabel(now.letter, now.sounds[n].kind)}`}
            aria-valuemin={0} aria-valuemax={1} aria-valuenow={Math.round(p * 10) / 10}
            onClick={() => { if (!slid.current) listen(i, n) }}
            onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onKeyDown={key}
          >
            <div className="zph-letter-pics" aria-hidden="true">
              {now.sounds[n].pics.map((name) => <Picture key={name} name={name} />)}
            </div>
            <span className={`zph-reading zph-letter-pair ${lit ? 'is-now' : ''}`}><LetterPair letter={now.letter} /></span>
            <span className="zph-letter-line">
              <span className="zph-track" data-line aria-hidden="true">
                <span className="zph-fill" style={{ width: at }} />
                <span className="zph-knob" style={{ left: at }}><span className={begun || done ? '' : 'is-nudging'}><NextIcon /></span></span>
              </span>
            </span>
            {done && <span className="zph-tick"><TickIcon size={24} /></span>}
          </div>
          {now.sounds.length > 1 && (
            <div className="zph-kinds">
              {now.sounds.map(({ kind }, k) => (
                <button
                  key={kind} type="button" aria-label={`Hear ${soundLabel(now.letter, kind)}`} aria-pressed={k === n}
                  className={state.ok.includes(k) ? 'is-done' : ''} onClick={() => toSound(k)}
                >
                  <SpeakerIcon size={20} />{kind}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="zph-rail">
        {!all && <SoftButton onClick={() => toLetter(i)}>Again</SoftButton>}
        {!all && <SoftButton onClick={() => toLetter(ALL_LETTERS)}>All letters</SoftButton>}
        <NextButton onClick={() => toLetter(all ? 0 : i + 1)}>{all ? 'Start at A' : 'Next'}</NextButton>
        {i > 0 && <button type="button" className="zph-round" aria-label="The letter before" onClick={() => toLetter(i - 1)}><BackIcon /></button>}
      </div>
    </>
  )
}
