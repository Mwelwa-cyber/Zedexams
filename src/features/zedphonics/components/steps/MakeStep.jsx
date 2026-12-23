import { useRef, useState } from 'react'
import useTileDrag, { nearestSpace } from '../../hooks/useTileDrag'
import useTimers from '../../hooks/useTimers'
import { mixedTiles, wordParts } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import PartText from '../PartText'
import { useStage } from '../stageContext'

/** Step 7: build the word from its letters, by dragging or tapping them. */
export default function MakeStep({ word, voice, onNote, onDone, children }) {
  const fit = useStage()
  const parts = wordParts(word)
  const tiles = mixedTiles(parts)
  const board = useRef(null)
  const { later, stop } = useTimers()
  const [slots, setSlots] = useState(() => parts.map(() => null))
  const [hint, setHint] = useState(-1)
  const built = !slots.includes(null)

  const place = (tile, slot) => {
    stop()
    home()
    if (slots[slot] !== null || tiles[tile].text !== parts[slot].text) {
      const want = parts[slots.indexOf(null)].text
      setHint(tiles.findIndex((t, i) => t.text === want && !slots.includes(i)))
      onNote('Try again')
      later(1800, () => { setHint(-1); onNote('') })
      return
    }
    const next = slots.map((s, i) => (i === slot ? tile : s))
    setSlots(next)
    setHint(-1)
    if (next.includes(null)) { onNote(''); voice.sound(parts[slot].slot); return }
    onNote(`You made ${word.text}!`)
    voice.words(word.text)
    onDone(true)
  }

  // Dropped near a space: try it there. Dropped elsewhere: the letter goes home.
  const { tile: held, home } = useTileDrag(fit, {
    onDrop: (i, rect) => {
      const slot = nearestSpace(rect, board.current.querySelectorAll('[data-slot]'))
      if (slot >= 0) place(i, slot); else home()
    },
    onTap: (i) => place(i, slots.indexOf(null)),
  })
  const again = () => {
    stop()
    setSlots(parts.map(() => null))
    home()
    setHint(-1)
    onNote('')
    onDone(false)
  }

  const panel = (
    <div
      className={`zph-make ${parts.some((p) => p.text.length > 1) ? 'has-pair' : ''} ${parts.length > 4 ? 'is-long' : ''}`} ref={board}
      style={{ '--parts': parts.length, '--ems': Math.max(...parts.map((p) => wideOf(p.text))) }}
    >
      <div className="zph-make-row">
        {slots.map((t, i) => (
          <div key={i} data-slot className={`zph-slot zph-reading ${t === null ? '' : `is-full is-${tiles[t].tint}`}`}>{t !== null && <PartText part={tiles[t]} />}</div>
        ))}
      </div>
      <div className="zph-make-row">
        {built
          ? <img className="zph-cheer" src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" />
          : tiles.map((t, i) => (
            <div key={`${t.text}${t.home}`} className="zph-tile-space">
              {!slots.includes(i) && (
                <button
                  type="button" aria-label={`Letter ${t.text}`} {...held(i)}
                  className={`zph-part zph-reading is-${t.tint} ${hint === i ? 'is-hint' : ''}`}
                >
                  <PartText part={t} />
                </button>
              )}
            </div>
          ))}
      </div>
    </div>
  )
  return children({ panel, again, built })
}
