import { useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { wordSlot } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import { SpeakerIcon } from '../Icons'

const widest = (texts) => Math.max(...texts.map(wideOf))

/**
 * One vowel sound and every way it is written, a card for each: ee in tree, ea
 * in sea, ie in chief. `at` says where the letters are when they come twice. The letters play the sound, the word below says itself.
 */
export default function SpellingsStep({ spellings, slot, voice }) {
  const [lit, setLit] = useState('')
  const { later, stop } = useTimers()
  const tap = (text, say) => {
    stop()
    setLit(text)
    say()
    later(900, () => setLit(''))
  }
  return (
    <div
      className="zph-spellings"
      style={{ '--cards': spellings.length, '--ems': widest(spellings.map((s) => s.text)), '--word-ems': widest(spellings.map((s) => s.word)) }}
    >
      {spellings.map(({ text, word, at = word.indexOf(text) }) => {
        return (
          <div key={text} className={`zph-card ${lit === text ? 'is-lit' : ''}`}>
            <button type="button" className="zph-spelling zph-reading" aria-label={`Hear the sound ${text}`} onClick={() => tap(text, () => voice.sound(slot))}>
              {text}
              <SpeakerIcon size={24} />
            </button>
            <button type="button" className="zph-spelling-word zph-reading" aria-label={`Hear ${word}`} onClick={() => tap(text, () => voice.words(word, wordSlot(word)))}>
              <span>{word.slice(0, at)}<b>{text}</b>{word.slice(at + text.length)}</span>
              <SpeakerIcon size={20} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
