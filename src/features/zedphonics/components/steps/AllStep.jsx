import { useState } from 'react'
import { wordSlot } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import Picture from '../Picture'
import { TickIcon } from '../Icons'

/**
 * The words of a lesson together, once each has been read alone. The child
 * reads one and taps it: only then is it said, and its picture opens.
 */
export default function AllStep({ words, voice, onNote }) {
  const [read, setRead] = useState([])
  const tap = ({ text }) => {
    voice.words(text, wordSlot(text))
    const next = read.includes(text) ? read : [...read, text]
    setRead(next)
    onNote(next.length === words.length ? 'You read them all!' : '')
  }
  return (
    <div
      className={`zph-find zph-all ${words.length < 3 ? 'is-two' : words.length > 4 ? 'is-six' : ''}`}
      style={{ '--ems': Math.max(...words.map((w) => wideOf(w.text))), '--room': words.some((w) => w.pic) ? 0.26 : 0.32 }}
    >
      {words.map((word) => {
        const on = read.includes(word.text)
        return (
          <button
            key={word.text} type="button" aria-label={on ? `${word.text}, read` : `Read ${word.text}`}
            className={`zph-card ${on ? 'is-right' : ''}`} onClick={() => tap(word)}
          >
            <span className="zph-reading">{word.text}</span>
            {on && word.pic && <Picture name={word.pic} />}
            {on && <span className="zph-tick"><TickIcon /></span>}
          </button>
        )
      })}
    </div>
  )
}
