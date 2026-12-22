import { useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { wordParts, wordSlot } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import { SpeakerIcon } from '../Icons'
import PartText from '../PartText'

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
  // Letters that go together need a wider card, and room for it from the others.
  const shares = parts.map((p) => (p.text.length > 1 ? Math.max(1, wideOf(p.text)) : 0.75))
  const pair = parts.some((p) => p.text.length > 1)
  const panel = (
    <div className="zph-listen" style={{ '--ems': wideOf(word.text), '--shares': shares.reduce((a, b) => a + b, 0) }}>
      <div className={`zph-listen-parts ${pair ? 'has-pair' : ''}`}>
        {parts.map((p, i) => (
          <button
            key={`${p.text}${i}`} type="button" aria-label={`Hear ${p.text}`} onClick={() => tapPart(i)}
            style={pair ? { flexGrow: shares[i] } : undefined}
            className={`zph-part zph-reading is-${p.tint} ${lit === i ? 'is-lit' : ''}`}
          >
            <PartText part={p} />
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
