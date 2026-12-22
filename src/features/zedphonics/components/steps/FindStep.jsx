import { useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { PICTURES, findCards, wordSlot } from '../../lib/zedphonicsContent'
import { TickIcon } from '../Icons'
import Picture from '../Picture'

/** Step 3: tap the two pictures that start with the sound. A miss only says try again. */
export default function FindStep({ find, voice, onNote }) {
  const cards = findCards(find)
  const [found, setFound] = useState([])
  const [near, setNear] = useState('')
  const { later, stop } = useTimers()

  const pick = ({ pic, right }) => {
    stop()
    voice.words(PICTURES[pic].say, wordSlot(PICTURES[pic].say))
    if (right) {
      const next = found.includes(pic) ? found : [...found, pic]
      setFound(next)
      setNear('')
      onNote(next.length === 2 ? 'You found them!' : '')
      return
    }
    setNear(pic)
    onNote('Try again')
    later(1500, () => { setNear(''); onNote('') })
  }
  return (
    <div className="zph-find">
      {cards.map((card) => {
        const on = found.includes(card.pic)
        return (
          <button
            key={card.pic} type="button" aria-label={PICTURES[card.pic].say} aria-pressed={on}
            className={`zph-card ${on ? 'is-right' : near === card.pic ? 'is-near' : ''}`} onClick={() => pick(card)}
          >
            <Picture name={card.pic} />
            {on && <span className="zph-tick"><TickIcon /></span>}
          </button>
        )
      })}
    </div>
  )
}
