import { Link } from 'react-router-dom'
import { partsOf, wordOf } from '../lib/teacher/parts'
import '../zedphonics.css'
import { BackIcon } from './Icons'

/** A teacher's page: upright, it scrolls, and the first thing on it says the way back in words. `side` stands beside the title. */
export default function Desk({ back, backTo, onBack, title, about, side, children }) {
  const inside = <><BackIcon size={18} />{back}</>
  return (
    <main className="zph-desk">
      <div className="zph-desk-page">
        {onBack
          ? <button type="button" className="zph-desk-go zph-desk-back" onClick={onBack}>{inside}</button>
          : <Link className="zph-desk-go zph-desk-back" to={backTo}>{inside}</Link>}
        {title && <header className="zph-desk-top"><div><h1>{title}</h1><p>{about}</p></div>{side}</header>}
        {children}
      </div>
    </main>
  )
}

/** A word in its coloured parts. `apart` leaves room between them; `cut` gives them all one colour. */
export const PartWord = ({ word, apart, cut }) => (
  <span className={`zph-parts${apart ? ' is-apart' : ''}`} role="img" aria-label={apart ? partsOf(word).map((p) => p.text).join(', ') : wordOf(word)}>
    {partsOf(word).map(({ text, tint }, i) => <span key={i} className={`is-${cut ? 'vowel' : tint}`}>{text}</span>)}
  </span>
)

export const PartWords = ({ words, cut }) => (
  <div className="zph-parts-row">{words.split(' ').map((w) => <PartWord key={w} word={w} apart={cut} cut={cut} />)}</div>
)
