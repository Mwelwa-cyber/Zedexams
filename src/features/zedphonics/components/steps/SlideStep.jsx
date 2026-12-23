import { useEffect, useRef, useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { PICTURES, pictureUrl, wordParts, wordSlot } from '../../lib/zedphonicsContent'
import { freshSlide, partAt, partNow, slideStep, slideTo, slideUp, wordSize } from '../../lib/slideCore'
import { pathOf, spotIn } from '../../lib/stageFitCore'
import { TickIcon } from '../Icons'
import PartText from '../PartText'
import Picture from '../Picture'
import { useStage } from '../stageContext'

/**
 * Steps 5 and 6: the child slides a finger under the word. Slowly with the
 * tortoise, one line for each sound; then fast with the hare, one line for the
 * whole word. The word's picture opens only once the fast slide is done.
 */
export default function SlideStep({ word, fast, voice, children }) {
  const fit = useStage()
  const parts = wordParts(word)
  const lines = fast ? [{ text: word.text, tint: 'none' }] : parts
  const how = { parts: parts.length, fast }

  const [slide, setSlide] = useState(freshSlide)
  const [lit, setLit] = useState(-1)
  const [shown, setShown] = useState(false)
  const { later, stop } = useTimers()
  // The live state for pointer events, which can come faster than a render.
  const live = useRef(slide)
  const drag = useRef(null)
  const slid = useRef(false)

  const put = (next) => {
    const before = live.current
    if (next === before) return
    live.current = next
    setSlide(next)
    if (next.done && !before.done) {
      if (fast) voice.words(word.text, wordSlot(word.text))
      return
    }
    const now = partNow(next, lines.length)
    if (!fast && now >= 0 && now !== partNow(before, lines.length)) voice.sound(parts[now].slot)
  }
  const hush = () => { stop(); setLit(-1); setShown(false) }

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button) return
    const marks = [...e.currentTarget.querySelectorAll('[data-part]')].map((p) => ({ l: p.offsetLeft, r: p.offsetLeft + p.offsetWidth }))
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, marks }
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return
      d.moved = true
      hush()
      if (live.current.done) put(freshSlide())
      e.currentTarget.setPointerCapture?.(d.id)
    }
    const row = e.currentTarget.querySelector('[data-row]')
    const box = row.getBoundingClientRect()
    const part = (clientX, clientY) => partAt(spotIn({ clientX, clientY }, box, fit.up).x * (row.offsetWidth || 1), d.marks)
    const from = part(d.x, d.y)
    pathOf(e).forEach((p) => put(slideTo(live.current, part(p.clientX, p.clientY), { ...how, from })))
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    // The tap that ends a slide is not a tap on the letter under it.
    slid.current = true
    setTimeout(() => { slid.current = false }, 0)
    put(slideUp(live.current, how))
  }
  const key = (e) => {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!dir) return
    e.preventDefault()
    hush()
    put(slideStep(live.current, dir, how))
  }
  const hear = (i) => {
    if (slid.current) return
    stop()
    if (fast) { voice.words(word.text, wordSlot(word.text)); return }
    setLit(i)
    voice.sound(parts[i].slot)
    later(700, () => setLit(-1))
  }
  // At the end the animal can be dragged back, or tapped to run home and be slid once more.
  const home = () => { if (live.current.done && !slid.current) { hush(); put(freshSlide()) } }
  const again = () => {
    hush()
    put(freshSlide())
    if (fast) {
      setShown(true)
      voice.words(word.text, wordSlot(word.text))
      later(900, () => setShown(false))
      return
    }
    parts.forEach((p, i) => later(i * 800, () => { setLit(i); voice.sound(p.slot) }))
    later(parts.length * 800, () => setLit(-1))
  }

  // The picture is fetched early so it opens at once, but never drawn early.
  const file = fast && word.pic ? PICTURES[word.pic].file : null
  useEffect(() => {
    if (file && typeof Image !== 'undefined') new Image().src = pictureUrl(file)
  }, [file])

  const { at, begun, held, done } = slide
  const count = lines.length
  const size = wordSize(lines.map((l) => l.text), fit.midW * (fast ? 0.72 : 1), fit.midH, fit.wide ? 420 : 240)
  const now = lit >= 0 ? lit : partNow(slide, count)
  const here = Math.min(count - 1, Math.floor(at))
  const pct = (i) => `${Math.round(Math.max(0, Math.min(1, at - i)) * 100)}%`
  const pull = -Math.round(34 + 28 * Math.min(1, at / count))

  // On the fast slide each letter colours as the finger passes it.
  const inked = [...word.text].map((c, i) => ({
    c, ink: done ? 'is-read' : shown || (begun && at >= i / word.text.length) ? 'is-now' : '',
  }))

  const panel = (
    <div className="zph-slide">
      <div
        className={`zph-card zph-line ${done ? 'is-done' : ''} ${held ? 'is-held' : ''}`}
        role="slider" tabIndex={0} aria-label={`${fast ? 'Slide fast and say it' : 'Slide slowly'}: ${word.text}`}
        aria-valuemin={0} aria-valuemax={count} aria-valuenow={Math.round(at * 10) / 10}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
      >
        <div className="zph-row" data-row style={{ '--size': `${size}px` }}>
          {lines.map((line, i) => (
            <div key={`${line.text}${i}`} className="zph-line-part" data-part>
              <button
                type="button" tabIndex={-1} aria-label={`Hear ${line.text}`} onClick={() => hear(i)}
                className={`zph-reading is-${line.tint} ${!fast && now === i ? 'is-lit' : !fast && (done || (begun && at >= i + 1)) ? 'is-read' : ''}`}
              >
                {fast ? inked.map(({ c, ink }, n) => <span key={n} className={ink}>{c}</span>) : <PartText part={line} />}
              </button>
              <span className="zph-track" aria-hidden="true">
                <span className="zph-fill" style={{ width: pct(i) }} />
                {here === i && (
                  <span className={`zph-runner ${done ? 'is-home' : ''}`} style={{ left: pct(i), marginLeft: pull }} onClick={home}>
                    <img
                      className={`zph-animal ${fast ? 'is-hare' : 'is-tortoise'} ${begun ? '' : 'is-nudging'}`}
                      src={pictureUrl(fast ? 'hare' : 'tortoise')} alt="" draggable="false"
                    />
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
      {fast && (
        <div className={`zph-reveal ${done ? 'is-open' : ''}`} data-reveal={done ? 'open' : 'shut'} role="status">
          {done
            ? <>{word.pic && <Picture name={word.pic} />}<span className="zph-tick"><TickIcon size={26} /></span><span className="sr-only">You read {word.text}</span></>
            : <span aria-hidden="true">?</span>}
        </div>
      )}
    </div>
  )
  return children({ panel, again })
}
