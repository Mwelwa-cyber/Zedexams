import { useRef, useState } from 'react'
import useTimers from '../../hooks/useTimers'
import { sentenceWords, wordSlot } from '../../lib/zedphonicsContent'
import { freshRead, readShare, readStep, readTo, readUp, wordAt } from '../../lib/sentenceCore'
import { plainWord } from '../../lib/sentences'
import { moveIn, pathOf, spotIn } from '../../lib/stageFitCore'
import { NextIcon } from '../Icons'
import Picture from '../Picture'
import { useStage } from '../stageContext'

/** Where each word sits on the line, measured in the layout's own pixels. */
const measure = (box) => ({
  marks: [...box.querySelectorAll('[data-word]')].map((w) => ({ l: w.offsetLeft, r: w.offsetLeft + w.offsetWidth })),
  wide: box.offsetWidth,
})

/**
 * A short sentence on one line. The child slides a finger under the words and
 * the line moves along with it. It is said, and its picture opens, only once it
 * has been read. A tap on a word says that word. A `bare` sentence, in a story,
 * has no lesson of its own: the story shows it, with its picture, once it is read.
 * `room` is how wide its card is, when that is not the middle of the stage.
 */
export default function ReadStep({ text, lesson = {}, bare = false, room, voice, children }) {
  const fit = useStage()
  const { words, pic } = sentenceWords(text, lesson)
  const [read, setRead] = useState(freshRead)
  const [marks, setMarks] = useState(null)
  const [lit, setLit] = useState(-1)
  const { later, stop } = useTimers()
  // The live state for pointer events, which can come faster than a render.
  const live = useRef(read)
  const drag = useRef(null)
  const slid = useRef(false)

  const put = (next) => {
    const before = live.current
    if (next === before) return
    live.current = next
    setRead(next)
    if (!next.done || before.done) return
    drag.current = null
    voice.words(text)
  }
  const down = (e) => {
    if (live.current.done || (e.pointerType === 'mouse' && e.button)) return
    const box = e.currentTarget
    const room = measure(box)
    const { at, off } = live.current
    drag.current = { room, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, from: { off, knob: at - off }, touch: spotIn(e, box.getBoundingClientRect(), fit.up).x * room.wide }
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    const dx = moveIn(e.clientX - d.x, e.clientY - d.y, fit).x
    if (!d.moved) {
      if (Math.abs(dx) < 8) return
      d.moved = true
      stop()
      setLit(-1)
      setMarks(d.room.marks)
      e.currentTarget.setPointerCapture?.(d.id)
      // A finger that comes down on the word being read takes the marker with it.
      const now = d.room.marks[wordAt(live.current.at, d.room.marks)]
      if (now && d.from.off + d.touch >= now.l - 40 && d.from.off + d.touch <= now.r + 20) d.from.knob = d.touch
    }
    pathOf(e).forEach((p) => put(readTo(live.current, moveIn(p.clientX - d.x, p.clientY - d.y, fit).x, d.from, d.room)))
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    // The tap that ends a slide is not a tap on the word under it.
    slid.current = true
    setTimeout(() => { slid.current = false }, 0)
    put(readUp(live.current, d.room))
  }
  const key = (e) => {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!dir) return
    e.preventDefault()
    const room = measure(e.currentTarget)
    setMarks(room.marks)
    put(readStep(live.current, dir, room))
  }
  const hear = (i) => {
    if (slid.current) return
    const word = plainWord(words[i].text)
    stop()
    setLit(i)
    voice.words(word, wordSlot(word))
    later(800, () => setLit(-1))
  }
  const again = () => {
    stop()
    setLit(-1)
    live.current = freshRead()
    setRead(live.current)
  }

  const { at, off, held, begun, done } = read
  // Small enough that a short sentence mostly shows at once.
  const size = Math.round(Math.max(44, Math.min(fit.wide ? 104 : 72, (room || fit.midW) / 9.2)))
  const now = lit >= 0 ? lit : held && marks ? wordAt(at, marks) : -1

  const panel = done ? (
    <div className="zph-card zph-read is-done" role="status" style={{ '--longest': Math.max(...words.map((w) => w.text.length)) }}>
      {pic && !bare && <Picture name={pic} />}
      <span className="zph-reading">{text}</span>
    </div>
  ) : (
    <div
      className={`zph-card zph-read ${held ? 'is-held' : ''}`} style={{ '--size': `${size}px` }}
      role="slider" tabIndex={0} aria-label={`Slide and read: ${text}`}
      aria-valuemin={0} aria-valuemax={words.length} aria-valuenow={marks && begun ? Math.min(words.length, wordAt(at, marks)) : 0}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
    >
      <div className="zph-read-line" style={{ transform: `translateX(${-off}px)` }}>
        {words.map(({ text: word, from, to }, i) => (
          <div key={i} className="zph-read-word" data-word>
            <button type="button" tabIndex={-1} aria-label={`Hear ${plainWord(word)}`} className={`zph-reading ${now === i ? 'is-lit' : ''}`} onClick={() => hear(i)}>
              {to ? <>{word.slice(0, from)}<b>{word.slice(from, to)}</b>{word.slice(to)}</> : word}
            </button>
            <span className="zph-track" aria-hidden="true"><span className="zph-fill" style={{ width: `${Math.round(readShare(read, i, marks) * 100)}%` }} /></span>
          </div>
        ))}
        <span className="zph-read-knob" aria-hidden="true" style={{ left: at }}><span className={begun ? '' : 'is-nudging'}><NextIcon size={28} /></span></span>
      </div>
    </div>
  )
  return children({ panel, again, done })
}
