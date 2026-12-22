import { useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { wordParts, wordSlot } from '../../lib/zedphonicsContent'
import { SpeakerIcon } from '../Icons'

/** Step 4: the word sounded out. `play` is handed to the frame's big button. */
export default function ListenStep({ word, voice, children }) {
  const parts = wordParts(word)
  const [lit, setLit] = useState(-1)
  const [whole, setWhole] = useState(false)
  const { later, stop } = useTimers()

  const sayWord = () => {
    stop()
    setLit(-1)
    setWhole(true)
    voice.words(word.text, wordSlot(word.text))
    later(900, () => setWhole(false))
  }
  const tapPart = (i) => {
    stop()
    setWhole(false)
    setLit(i)
    voice.sound(parts[i].slot)
    later(700, () => setLit(-1))
  }
  const play = () => {
    stop()
    setWhole(false)
    parts.forEach((p, i) => later(i * 800, () => { setLit(i); voice.sound(p.slot) }))
    later(parts.length * 800, sayWord)
  }
  const panel = (
    <div className="zph-listen">
      <div className="zph-listen-parts">
        {parts.map((p, i) => (
          <button
            key={`${p.text}${i}`} type="button" aria-label={`Hear ${p.text}`} onClick={() => tapPart(i)}
            className={`zph-part zph-reading is-${p.tint} ${p.text.length > 1 ? 'is-pair' : ''} ${lit === i ? 'is-lit' : ''}`}
          >
            {p.text}
          </button>
        ))}
      </div>
      <div className={`zph-card zph-listen-word ${whole ? 'is-lit' : ''}`}>
        <span className="zph-reading">{word.text}</span>
        <button type="button" className="zph-round is-say" aria-label={`Hear ${word.text}`} onClick={sayWord}><SpeakerIcon size={28} /></button>
      </div>
    </div>
  )
  const button = (
    <button type="button" className="zph-big-say" aria-label={`Hear ${parts.map((p) => p.text).join(', ')}, then ${word.text}`} onClick={play}>
      <SpeakerIcon size={44} />
    </button>
  )
  return children({ panel, button })
}
