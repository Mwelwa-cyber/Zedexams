import { useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { wordSlot } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import { NextIcon, SpeakerIcon } from '../Icons'

/** The word with a cap on its e, and an arrow from the e to the vowel it changes. */
function MagicWord({ word, vowel }) {
  const at = word.lastIndexOf(vowel, word.length - 2)
  return (
    <span className="zph-magic">
      {word.slice(0, at)}
      <span className="zph-magic-end">
        <svg className="zph-magic-arrow" viewBox="0 0 100 40" preserveAspectRatio="none" fill="none" aria-hidden="true">
          <path d="M86 22C74 0 26 0 14 36M5 27l9 10 9-9" stroke="#ff5c39" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <b>{vowel}</b>
        {word.slice(at + 1, -1)}
        <span className="zph-magic-e">
          <svg viewBox="0 0 28 17" fill="none" aria-hidden="true">
            <path d="M4 14a10 10 0 0 1 20 0z" fill="#ef5a5f" stroke="#2b2d51" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M20 14h7" stroke="#2b2d51" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="14" cy="4" r="1.8" fill="#2b2d51" />
          </svg>
          <b>e</b>
        </span>
      </span>
    </span>
  )
}

/** The word with the letter the rule is about, and the one after it that changes its sound. */
const SoftWord = ({ word, letter }) => {
  const at = word.indexOf(letter)
  return <>{word.slice(0, at)}<b>{letter}</b><u>{word[at + 1]}</u>{word.slice(at + 2)}</>
}

/** The word with what changed in it marked: the part put on, or the letters that came or went. */
const GrownWord = ({ word, mark, front }) => {
  const at = front ? 0 : word.lastIndexOf(mark)
  return <>{word.slice(0, at)}<b>{mark}</b>{word.slice(at + mark.length)}</>
}

/**
 * A rule on one pair of words that stay side by side: magic e in cap and cape,
 * soft c in cat and city, where the letter after it changes its sound, or jump
 * and jumping, with a `note` on what the ending does.
 */
export default function RuleStep({ rule: { before, after, letter, says, often, mark, front, note }, vowel, voice }) {
  const [lit, setLit] = useState('')
  const { later, stop } = useTimers()
  const tap = (word) => {
    stop()
    setLit(word)
    voice.words(word, wordSlot(word))
    later(900, () => setLit(''))
  }
  const card = (word, body) => (
    <button
      type="button" aria-label={`Hear ${word}`} onClick={() => tap(word)} style={{ flexGrow: wideOf(word) }}
      className={`zph-card ${word === after ? 'is-after' : ''} ${lit === word ? 'is-lit' : ''}`}
    >
      <span className="zph-reading">{body}</span>
      <span className="zph-rule-say"><SpeakerIcon size={22} /></span>
    </button>
  )
  return (
    <div className="zph-rule" style={{ '--ems': wideOf(before) + wideOf(after) }}>
      <div className="zph-rule-words">
        {card(before, before)}
        <NextIcon size={34} />
        {card(after, note ? <GrownWord word={after} mark={mark} front={front} /> : letter ? <SoftWord word={after} letter={letter} /> : <MagicWord word={after} vowel={vowel} />)}
      </div>
      {note ? <p>{note}</p> : letter
        ? <p><b className="zph-reading">{letter}</b> {often}says <b className="zph-reading">{says}</b> when <b className="zph-reading">e</b>, <b className="zph-reading">i</b> or <b className="zph-reading">y</b> comes next.{often && ' If the word sounds wrong, try both sounds.'}</p>
        : <p>The <b className="zph-reading">e</b> at the end is quiet. It tells <b className="zph-reading">{vowel}</b> to say its long sound.</p>}
    </div>
  )
}
