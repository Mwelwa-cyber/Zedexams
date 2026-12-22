import { useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { PICTURES, wordSlot } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import { SpeakerIcon } from '../Icons'
import Picture from '../Picture'

/** Step 1: the letter, large, and pictures whose names carry its sound, if any do. */
export default function HearStep({ letter, slot, pics, voice }) {
  const [lit, setLit] = useState('')
  const { later, stop } = useTimers()
  const tap = (id, say) => {
    stop()
    setLit(id)
    say()
    later(700, () => setLit(''))
  }
  return (
    <div className="zph-hear">
      <button
        type="button" className={`zph-card zph-hear-letter ${letter.length > 1 ? 'is-pair' : ''} ${lit === 'letter' ? 'is-lit' : ''}`}
        style={{ '--ems': wideOf(letter) }}
        aria-label={`Hear the sound ${letter}`} onClick={() => tap('letter', () => voice.sound(slot))}
      >
        <span className="zph-reading">{letter}</span>
        <span className="zph-badge"><SpeakerIcon size={28} /></span>
      </button>
      {pics.length > 0 && <div className="zph-hear-pics">
        {pics.map((name) => (
          <button
            key={name} type="button" className={`zph-card ${lit === name ? 'is-lit' : ''}`}
            aria-label={`Hear ${PICTURES[name].say}`}
            onClick={() => tap(name, () => voice.words(PICTURES[name].say, wordSlot(PICTURES[name].say)))}
          >
            <Picture name={name} />
          </button>
        ))}
      </div>}
    </div>
  )
}
