import { useEffect, useState } from 'react'
import { deviceVoiceUsable } from '../../../utils/deviceVoice'
import useTimers from '../hooks/useTimers'
import { nextWord, optionsOf, startWords, tapWord } from '../lib/everydayCore'
import { recordingFor } from '../lib/recordings'
import { wideOf } from '../lib/slideCore'
import { wordSlot } from '../lib/zedphonicsContent'
import { CloseIcon, SpeakerIcon } from './Icons'
import { SoftButton } from './LessonFrame'
import Robot from './look/Robot'

const TITLE = 'Listen. Tap the word'

/** Each of today's words is said, and the child taps it. A miss only says try again. */
export default function EverydayTap({ words, day, voice, onDone, onLeave }) {
  const { later, stop } = useTimers()
  const [state, setState] = useState(() => startWords(words, day))
  const [note, setNote] = useState('')
  const { queue, at, show, near } = state
  const { word } = queue[at]
  const slot = wordSlot(word)
  const { words: say } = voice
  useEffect(() => { say(word, slot) }, [at, say, word, slot])
  // A phone with no voice of its own can't say the word, so a grown-up reads it out.
  const silent = !recordingFor(slot) && !deviceVoiceUsable()

  const goOn = (from) => {
    const next = nextWord(from)
    setNote('')
    if (next) setState(next); else onDone(from.missed)
  }
  const tap = (i) => {
    const next = tapWord(state, i)
    if (next === state) return
    stop()
    setState(next)
    if (next.show >= 0) {
      setNote(i < 0 ? 'It is this one.' : 'Yes!')
      if (i < 0) say(word, slot)
      later(i < 0 ? 1600 : 800, () => goOn(next))
      return
    }
    setNote('Try again')
    later(1200, () => { setNote(''); setState({ ...next, near: -1 }) })
  }
  const opts = optionsOf(state)
  return (
    <>
      <div className="zph-rail">
        <div className="zph-rail-top">
          <button type="button" className="zph-round" aria-label="Back to today's words" onClick={onLeave}><CloseIcon /></button>
          <button type="button" className="zph-round is-say" aria-label={`Hear: ${TITLE}`} onClick={() => say(TITLE)}><SpeakerIcon /></button>
          <h1 className="zph-title">{TITLE}</h1>
        </div>
        <div className="zph-bars" role="img" aria-label={`Word ${at + 1} of ${queue.length}`}>
          {queue.map((_, i) => <span key={i} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} />)}
        </div>
        <Robot happy={note === 'Yes!'} />
      </div>
      <div className="zph-mid zph-day-picks" style={{ '--ems': Math.max(...opts.map(wideOf)) }}>
        {opts.map((text, i) => (
          <button key={`${at}-${text}`} type="button" className={`zph-card zph-reading ${show === i ? 'is-right' : near === i ? 'is-near' : ''}`} onClick={() => tap(i)}>{text}</button>
        ))}
      </div>
      <div className="zph-rail">
        <button type="button" className="zph-big-say" aria-label="Hear the word" onClick={() => say(word, slot)}><SpeakerIcon size={38} /></button>
        {silent && <p className="zph-ask">Grown-up, say: <b className="zph-reading">{word}</b></p>}
        <p className="zph-note zph-day-note" role="status">{note}</p>
        <SoftButton onClick={() => tap(-1)}>I don&rsquo;t know yet</SoftButton>
      </div>
    </>
  )
}
