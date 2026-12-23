import { useCallback, useEffect, useRef, useState } from 'react'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { ALL_LETTERS, YOUR_TURN, openLetter, openSound, slideHome, slideLetter, soundDone } from '../lib/alphabetCore'
import { recordingFor } from '../lib/recordings'
import { pathOf, spotIn } from '../lib/stageFitCore'
import { ALPHABET, PICTURES, pictureUrl, soundLabel, soundSlot } from '../lib/zedphonicsContent'
import { BackIcon, CloseIcon, NextIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, Note, SoftButton } from './LessonFrame'
import LetterPair from './LetterPair'
import Mouth from './Mouth'
import Picture from './Picture'
import { useStage } from './stageContext'

/**
 * The alphabet, one letter and one sound at a time, with its pictures on top.
 * The child listens, says it when the mouth shows, hears it once more, and slides
 * a finger along the line. A letter with more than one sound moves to the next
 * one by itself. The last page has all 26.
 *
 * In the quiet round the same letters come without their sound: the child says
 * it, then taps to check. Neither ever listens to the child or holds them up.
 */
// How long the sound has to itself, how long "Your turn!" takes, and how long the child has.
const HEARD = 1500
const CALL = 1300
const TURN = 3000

export default function AlphabetRun({ onLeave }) {
  const { up } = useStage()
  const voice = useVoice()
  const speech = useTimers()
  const turning = useTimers()
  const turns = useTimers()
  const [mine, setMine] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [state, setState] = useState(() => openLetter(0))
  const [lit, setLit] = useState(false)
  // The live state for pointer events, which can come faster than a render.
  const live = useRef(state)
  const drag = useRef(null)
  const slid = useRef(false)
  const pressed = useRef(0)

  const put = useCallback((next) => { live.current = next; setState(next) }, [])
  // Only ever the letter's sound. Its name is not taught here.
  const listen = (i, n) => {
    const { letter, sounds } = ALPHABET[i]
    speech.stop()
    setLit(true)
    voice.sound(soundSlot(letter, sounds[n].kind))
    speech.later(900, () => setLit(false))
  }

  // The child does something else: their turn is over, and nothing waits for it.
  const noTurn = () => { turns.stop(); setMine(false) }
  const hear = (i, n) => { noTurn(); listen(i, n) }
  // The sound, then the child's turn to say it, then the sound again to check. Without a recording there is nothing to copy.
  const teach = (i, n) => {
    hear(i, n)
    const { letter, sounds } = ALPHABET[i]
    if (!recordingFor(soundSlot(letter, sounds[n].kind))) return
    turns.later(HEARD, () => { setMine(true); voice.words('Your turn!', YOUR_TURN) })
    turns.later(HEARD + CALL + TURN, () => { setMine(false); listen(i, n) })
  }

  const toLetter = (i, hushed = quiet) => {
    turning.stop()
    speech.stop()
    voice.hush()
    noTurn()
    setLit(false)
    drag.current = null
    const next = openLetter(i)
    put(next)
    if (next.i < ALL_LETTERS && !hushed) teach(next.i, 0)
  }
  const toSound = (n) => {
    turning.stop()
    put(openSound(live.current, n))
    if (quiet) { voice.hush(); noTurn() } else teach(live.current.i, n)
  }
  const slide = (p) => {
    const before = live.current
    const next = slideLetter(before, p)
    put(next)
    if (next.p < 1 || before.p === 1) return
    drag.current = null
    hear(next.i, next.n)
    turning.stop()
    if (next.n + 1 < ALPHABET[next.i].sounds.length && !next.ok.includes(next.n + 1)) turning.later(1300, () => toSound(next.n + 1))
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
      turning.stop()
      noTurn()
      e.currentTarget.setPointerCapture?.(d.id)
      put({ ...live.current, held: true })
    }
    const line = e.currentTarget.querySelector('[data-line]').getBoundingClientRect()
    // Once it is at the end, the rest of this slide is over.
    for (const p of pathOf(e)) if (drag.current) slide(spotIn(p, line, up).x)
  }
  // A small child presses for long, and a browser makes no click of that: the finger coming up is the tap.
  const lift = (e) => {
    if (e.type === 'pointerup' && drag.current && !drag.current.moved) { tap(e); pressed.current = Date.now() }
    drag.current = null
    if (live.current.held) put({ ...live.current, held: false })
    setTimeout(() => { slid.current = false }, 0)
  }
  const key = (e) => {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!dir) return
    e.preventDefault()
    turning.stop()
    noTurn()
    slide(live.current.p + dir * 0.25)
  }

  // A tap on the line once the arrow is at its end brings the arrow home. A tap anywhere else is the sound.
  const tap = (e) => {
    if (slid.current) return
    if (live.current.p === 1 && e.target.closest('.zph-letter-line')) { turning.stop(); noTurn(); put(slideHome(live.current)) } else hear(i, n)
  }
  const turnQuiet = () => { setQuiet(!quiet); toLetter(live.current.i === ALL_LETTERS ? 0 : live.current.i, !quiet) }

  const { i, n, p, held, begun } = state
  const all = i === ALL_LETTERS
  const where = all ? 'A to Z' : `Letter ${i + 1} of ${ALL_LETTERS}`
  const now = ALPHABET[Math.min(i, ALL_LETTERS - 1)]
  const done = soundDone(state)
  const atEnd = p === 1
  const mouth = mine || (quiet && !done)
  const at = `${Math.round(p * 100)}%`

  // The next letter's pictures are fetched while the child is on this one.
  const coming = all ? null : ALPHABET[i + 1]
  useEffect(() => {
    if (!coming || typeof Image === 'undefined') return
    coming.sounds.flatMap((s) => s.pics).forEach((name) => {
      if (PICTURES[name].file) new Image().src = pictureUrl(PICTURES[name].file)
    })
  }, [coming])

  // The first letter speaks by itself too, once a tap has let the page make a sound.
  const start = useRef(teach)
  useEffect(() => { if (navigator.userActivation?.hasBeenActive) start.current(0, 0) }, [])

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
          <button type="button" className={`zph-big-say ${mouth ? 'is-mouth' : ''}`} aria-label={mouth ? 'Your turn. Tap to check the sound' : 'Listen to the sound'} onClick={() => (mouth || quiet ? hear : teach)(i, n)}>{mouth ? <Mouth /> : <SpeakerIcon size={28} />}</button>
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
            onClick={(e) => { if (Date.now() - pressed.current > 800) tap(e) }}
            onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onKeyDown={key}
          >
            <div className="zph-letter-pics" aria-hidden="true">
              {now.sounds[n].pics.map((name) => <Picture key={name} name={name} />)}
            </div>
            <span className={`zph-reading zph-letter-pair ${lit ? 'is-now' : ''}`}><LetterPair letter={now.letter} /></span>
            <span className="zph-letter-line">
              <span className="zph-track" data-line aria-hidden="true">
                <span className="zph-fill" style={{ width: at }} />
                <span className="zph-knob" style={{ left: at }}><span className={begun || done ? '' : 'is-nudging'}>{atEnd ? <BackIcon /> : <NextIcon />}</span></span>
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
        <button type="button" className={`zph-soft zph-hush ${quiet ? 'is-on' : ''}`} aria-pressed={quiet} aria-label="Quiet round" onClick={turnQuiet}><Mouth />Quiet</button>
        <NextButton onClick={() => toLetter(all ? 0 : i + 1)}>{all ? 'Start at A' : 'Next'}</NextButton>
        {i > 0 && <button type="button" className="zph-round" aria-label="The letter before" onClick={() => toLetter(i - 1)}><BackIcon /></button>}
      </div>
    </>
  )
}
