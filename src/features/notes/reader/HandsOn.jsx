/**
 * HandsOn — the hands-on cards of the note reader (`handson` blocks), first
 * used in Grade 7 Technology Studies, Construction.
 *
 * Making a joint or burning bricks is a job, and a list of twelve steps in a
 * book does not teach a job. So here the learner WATCHES it one picture at a
 * time (steps), SORTS things by what they do (sort), puts the job in the
 * right ORDER (order), or taps the right PLACE on a picture (spot).
 *
 * Everything shown comes from the block, so any subject can use these. A
 * wrong tap never ends a card: it says why, and the learner tries again.
 */
import { useMemo, useState } from 'react'
import { InlineText } from './ReaderBlock'
import NoteImage from '../components/NoteImage'

function Head({ tag, block, onWord }) {
  return (
    <>
      <div className="lhx-gs-tag">{tag}</div>
      {block.title ? <div className="lhx-fb-eq"><InlineText text={block.title} onWord={onWord} /></div> : null}
      {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}
    </>
  )
}

function Feedback({ fb, onWord }) {
  if (!fb) return null
  return <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} onWord={onWord} /></p>
}

function Steps({ block, onWord }) {
  const [i, setI] = useState(0)
  const frames = block.frames || []
  const last = frames.length - 1
  const f = frames[i]
  return (
    <>
      <Head tag="🎬 WATCH IT BEING MADE" block={block} onWord={onWord} />
      <div className="lhx-ho-pic"><NoteImage src={f.url} alt={f.alt || `Step ${i + 1}`} /></div>
      <div className="lhx-ho-dots" aria-hidden="true">{frames.map((_, k) => <i key={k} className={k <= i ? 'is-on' : ''} />)}</div>
      <div className="lhx-gs-num">STEP {i + 1} OF {frames.length}</div>
      <p className="lhx-fb-say lhx-ho-say" role="status" style={{ marginTop: 0 }}><InlineText text={f.say} onWord={onWord} /></p>
      <div className="lhx-fb-row">
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" disabled={i === 0} onClick={() => setI(i - 1)}>← Back</button>
        {i < last
          ? <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => setI(i + 1)}>Next step →</button>
          : <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setI(0)}>↺ Start again</button>}
      </div>
    </>
  )
}

function Sort({ block, onWord }) {
  const items = block.items || []
  const [at, setAt] = useState(0)
  const [fb, setFb] = useState(null)
  const done = at >= items.length
  const pick = (g) => {
    const it = items[at]
    if (g === it.group) {
      setAt(at + 1)
      setFb({ ok: true, text: `✓ Yes. ${it.text}: ${block.groups[g]}.` })
    } else setFb({ ok: false, text: it.hint || 'Not that group. Think about what it does and try again.' })
  }
  return (
    <>
      <Head tag="🗂️ SORT THEM" block={block} onWord={onWord} />
      {done ? null : (
        <>
          <div className="lhx-gs-num">{at + 1} OF {items.length}</div>
          <div className="lhx-ho-item"><InlineText text={items[at].text} /></div>
          <div className="lhx-try-chips">
            {block.groups.map((g, k) => <button key={g} type="button" onClick={() => pick(k)}>{g}</button>)}
          </div>
        </>
      )}
      <Feedback fb={done ? { ok: true, text: block.correctNote || '✓ All sorted. Well done!' } : fb} onWord={onWord} />
      {at > 0 && (
        <div className="lhx-ho-bins">
          {block.groups.map((g, k) => (
            <div key={g} className="lhx-ho-bin"><b>{g}</b><ul>{items.slice(0, at).filter((it) => it.group === k).map((it) => <li key={it.text}><InlineText text={it.text} /></li>)}</ul></div>
          ))}
        </div>
      )}
      {done && <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => { setAt(0); setFb(null) }}>↺ Start again</button></div>}
    </>
  )
}

/** The same mixed-up order every time, worked out from the words, and never the right one. */
export function mixedOrder(steps) {
  const mark = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7)
  const out = steps.map((_, i) => i).sort((a, b) => mark(steps[a]) - mark(steps[b]) || a - b)
  return out.every((v, i) => v === i) ? out.reverse() : out
}

function Order({ block, onWord }) {
  const steps = useMemo(() => block.steps || [], [block.steps])
  const mixed = useMemo(() => mixedOrder(steps), [steps])
  const [n, setN] = useState(0)
  const [wrong, setWrong] = useState(null)
  const done = n >= steps.length
  const pick = (i) => {
    if (i === n) { setN(n + 1); setWrong(null) } else setWrong(i)
  }
  return (
    <>
      <Head tag="🔢 PUT IT IN ORDER" block={block} onWord={onWord} />
      {n > 0 && <ol className="lhx-ho-done">{steps.slice(0, n).map((s, i) => <li key={s}><span>{i + 1}</span><span><InlineText text={s} onWord={onWord} /></span></li>)}</ol>}
      {!done && (
        <>
          <div className="lhx-gs-ask">{n === 0 ? 'What do you do first?' : 'What comes next?'}</div>
          <div className="lhx-try-chips lhx-ho-pick">
            {mixed.filter((i) => i >= n).map((i) => (
              <button key={i} type="button" className={wrong === i ? 'is-no' : ''} onClick={() => pick(i)}><InlineText text={steps[i]} /></button>
            ))}
          </div>
        </>
      )}
      <Feedback fb={done ? { ok: true, text: block.correctNote || '✓ That is the right order!' } : wrong != null ? { ok: false, text: 'Not yet. Something else must happen before that.' } : null} onWord={onWord} />
      {done && <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setN(0)}>↺ Start again</button></div>}
    </>
  )
}

function Spot({ block, onWord }) {
  const asks = block.asks || []
  const [at, setAt] = useState(0)
  const [tap, setTap] = useState(null)
  const ask = asks[at]
  const right = tap === ask.spot
  const last = at === asks.length - 1
  return (
    <>
      <Head tag="👆 TAP THE PLACE" block={block} onWord={onWord} />
      <div className="lhx-gs-num">QUESTION {at + 1} OF {asks.length}</div>
      <div className="lhx-gs-ask"><InlineText text={ask.q} onWord={onWord} /></div>
      <div className="lhx-ho-pic">
        <NoteImage src={block.url} alt={block.alt || ''} />
        {block.spots.map((s, k) => (
          <button
            key={s.name}
            type="button"
            className={`lhx-ho-spot${tap === k ? (right ? ' is-ok' : ' is-no') : ''}`}
            style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }}
            aria-label={`Place ${k + 1}`}
            disabled={right}
            onClick={() => setTap(k)}
          />
        ))}
      </div>
      <Feedback
        fb={tap == null ? null : right
          ? { ok: true, text: ask.yes || '✓ Correct!' }
          : { ok: false, text: block.spots[tap].hint || `That is the ${block.spots[tap].name}. Try again.` }}
        onWord={onWord}
      />
      {right && !last && <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => { setAt(at + 1); setTap(null) }}>Next question →</button></div>}
      {right && last && (
        <>
          {block.correctNote ? <p className="lhx-fb-say"><InlineText text={block.correctNote} onWord={onWord} /></p> : null}
          <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => { setAt(0); setTap(null) }}>↺ Start again</button></div>
        </>
      )}
    </>
  )
}

const MODES = { steps: Steps, sort: Sort, order: Order, spot: Spot }
const READY = {
  steps: (b) => b.frames?.length > 0,
  sort: (b) => b.items?.length > 0 && b.groups?.length > 1,
  order: (b) => b.steps?.length > 0,
  spot: (b) => b.asks?.length > 0 && b.spots?.length > 0,
}

export default function HandsOn({ block, onWord }) {
  const Mode = MODES[block?.mode]
  if (!Mode || !READY[block.mode](block)) return null
  return <div className="lhx-gs-card"><Mode block={block} onWord={onWord} /></div>
}
