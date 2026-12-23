import { useRef, useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { mixedTiles, wordParts } from '../../lib/zedphonicsContent'
import { wideOf } from '../../lib/slideCore'
import { moveIn } from '../../lib/stageFitCore'
import PartText from '../PartText'
import { useStage } from '../stageContext'

/** Step 7: build the word from its letters, by dragging or tapping them. */
export default function MakeStep({ word, voice, onNote, onDone, children }) {
  const fit = useStage()
  const parts = wordParts(word)
  const tiles = mixedTiles(parts)
  const board = useRef(null)
  const start = useRef(null)
  const moved = useRef(false)
  const { later, stop } = useTimers()
  const [slots, setSlots] = useState(() => parts.map(() => null))
  const [drag, setDrag] = useState(null)
  const [hint, setHint] = useState(-1)
  const built = !slots.includes(null)

  const place = (tile, slot) => {
    stop()
    setDrag(null)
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

  const down = (e, i) => {
    if (e.pointerType === 'mouse' && e.button) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    moved.current = false
    start.current = { i, x: e.clientX, y: e.clientY }
  }
  const move = (e) => {
    const s = start.current
    if (!s) return
    const by = moveIn(e.clientX - s.x, e.clientY - s.y, fit)
    if (!moved.current && Math.hypot(by.x, by.y) < 8) return
    moved.current = true
    setDrag({ i: s.i, ...by })
  }
  // Dropped near a space: try it there. Dropped elsewhere: the letter goes home.
  const drop = (e) => {
    const s = start.current
    start.current = null
    if (!s || !moved.current) return
    setTimeout(() => { moved.current = false }, 60)
    const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2]
    const tile = e.currentTarget.getBoundingClientRect()
    const [cx, cy] = middle(tile)
    let best = -1
    let far = Infinity
    board.current.querySelectorAll('[data-slot]').forEach((el, n) => {
      const [x, y] = middle(el.getBoundingClientRect())
      const d = Math.hypot(x - cx, y - cy)
      if (d < far) { far = d; best = n }
    })
    if (best >= 0 && far < Math.max(tile.height, tile.width) * 0.8) place(s.i, best)
    else setDrag(null)
  }
  const cancel = () => { start.current = null; setDrag(null) }
  const tap = (i) => {
    if (moved.current) { moved.current = false; return }
    place(i, slots.indexOf(null))
  }
  const again = () => {
    stop()
    setSlots(parts.map(() => null))
    setDrag(null)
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
                  type="button" aria-label={`Letter ${t.text}`} onClick={() => tap(i)}
                  className={`zph-part zph-reading is-${t.tint} ${hint === i ? 'is-hint' : ''}`}
                  style={drag?.i === i ? { transform: `translate(${drag.x}px, ${drag.y}px)`, zIndex: 5 } : undefined}
                  onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={drop} onPointerCancel={cancel}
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
