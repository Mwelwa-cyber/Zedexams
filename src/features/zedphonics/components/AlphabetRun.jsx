import { useCallback, useEffect, useRef, useState } from 'react'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { ALL_LETTERS, checkSound, openLetter, openSound, soundAfter, soundDone } from '../lib/alphabetCore'
import { recordingFor } from '../lib/recordings'
import { ALPHABET, PICTURES, pictureUrl, soundLabel, soundSlot } from '../lib/zedphonicsContent'
import { BackIcon, CloseIcon, SpeakerIcon, TickIcon } from './Icons'
import { NextButton, Note, SoftButton } from './LessonFrame'
import LetterPair from './LetterPair'
import Mouth from './Mouth'
import Picture from './Picture'

/**
 * The alphabet, one letter and one sound at a time, with its pictures on top.
 * The child listens, says it when the mouth shows, and hears it once more. There
 * is nothing to slide here, and no voice but the sounds: the owner's ask. A letter
 * with more than one sound moves to the next one by itself. The last page has all 26.
 *
 * In the quiet round the same letters come without their sound: the child says
 * it, then taps to check. Neither ever listens to the child or holds them up.
 */
// How long a sound has to itself, and how long the child has to say it.
const HEARD = 1500
const TURN = 3000

export default function AlphabetRun({ onLeave }) {
  const voice = useVoice()
  const speech = useTimers()
  const turning = useTimers()
  const turns = useTimers()
  const [mine, setMine] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [state, setState] = useState(() => openLetter(0))
  const [lit, setLit] = useState(false)
  // The live state for the timers, which come later than the render that set them.
  const live = useRef(state)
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
  // The sound to check with: the child has had this one, and a letter's next sound follows by itself.
  const check = (i, n) => {
    noTurn()
    turning.stop()
    listen(i, n)
    const after = soundAfter(live.current, ALPHABET[i].sounds.length)
    put(checkSound(live.current))
    if (after !== null) turning.later(HEARD, () => toSound(after))
  }
  // The sound, then the child's turn to say it, then the sound again to check. Without a recording there is nothing to copy.
  const teach = (i, n) => {
    const { letter, sounds } = ALPHABET[i]
    if (!recordingFor(soundSlot(letter, sounds[n].kind))) { check(i, n); return }
    noTurn()
    turning.stop()
    listen(i, n)
    turns.later(HEARD, () => setMine(true))
    turns.later(HEARD + TURN, () => check(i, n))
  }

  const toLetter = (i, hushed = quiet) => {
    turning.stop()
    speech.stop()
    voice.hush()
    noTurn()
    setLit(false)
    const next = openLetter(i)
    put(next)
    if (next.i < ALL_LETTERS && !hushed) teach(next.i, 0)
  }
  const toSound = (n) => {
    turning.stop()
    put(openSound(live.current, n))
    if (quiet) { voice.hush(); noTurn() } else teach(live.current.i, n)
  }
  // A small child presses for long, and a browser makes no click of that: the finger coming up is the tap.
  const lift = (e) => {
    if (e.button) return
    pressed.current = Date.now()
    check(i, n)
  }
  const click = () => { if (Date.now() - pressed.current > 800) check(i, n) }
  const turnQuiet = () => { setQuiet(!quiet); toLetter(live.current.i === ALL_LETTERS ? 0 : live.current.i, !quiet) }

  const { i, n } = state
  const all = i === ALL_LETTERS
  const where = all ? 'A to Z' : `Letter ${i + 1} of ${ALL_LETTERS}`
  const now = ALPHABET[Math.min(i, ALL_LETTERS - 1)]
  const done = soundDone(state)
  const mouth = mine || (quiet && !done)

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
          <button type="button" className={`zph-big-say ${mouth ? 'is-mouth' : ''}`} aria-label={mouth ? 'Your turn. Tap to check the sound' : 'Listen to the sound'} onClick={() => (mouth || quiet ? check : teach)(i, n)}>{mouth ? <Mouth /> : <SpeakerIcon size={28} />}</button>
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
          <button
            type="button" className={`zph-card zph-letter-card ${done ? 'is-done' : ''}`}
            aria-label={`Hear ${soundLabel(now.letter, now.sounds[n].kind)}`} onPointerUp={lift} onClick={click}
          >
            <span className="zph-letter-pics" aria-hidden="true">
              {now.sounds[n].pics.map((name) => <Picture key={name} name={name} />)}
            </span>
            <span className={`zph-reading zph-letter-pair ${lit ? 'is-now' : ''}`}><LetterPair letter={now.letter} /></span>
            {done && <span className="zph-tick"><TickIcon size={24} /></span>}
          </button>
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
