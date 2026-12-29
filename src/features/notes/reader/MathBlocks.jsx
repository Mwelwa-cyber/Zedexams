/**
 * MathBlocks — the interactive maths blocks of the note reader, first used
 * in the Grade 7 fractions notes:
 *
 *   • FractionBars — the learner shades fraction bars by dragging along
 *     them (or tapping, or the arrow keys), then cuts them into a common
 *     size and puts them together / takes away / marks a part.
 *   • GuessSteps   — a worked example where the learner guesses each next
 *     step before it opens; a wrong guess shows that choice's hint.
 *   • TryIt        — a question with instant feedback and a hint matched
 *     to the mistake, answered with chips or by typing a fraction.
 *
 * They sit on the reader's own page like every other card (reader.css,
 * `.lhx-*` colours), so they follow the reader's light, lined page and its
 * Midnight setting rather than bringing a look of their own. Pure helpers
 * live in mathBlocksCore.js so they run under plain `node`.
 */
import { useEffect, useRef, useState } from 'react'
import PuffFriend from '../../../shared/characters/PuffFriend'
import { InlineText } from './ReaderBlock'
import {
  barCells, barFine, cutApplies, checkTypedFraction, combinedRows, fractionText, matchTypedHint,
} from './mathBlocksCore'
import { checkTypedNumber, matchNumberHint, withUnit } from './proportionCore'

/* ───────────────────────── fraction bars ───────────────────────── */

/** One shadeable bar. `cells` come from barCells (pure). */
function Bar({ bar, count, fine, cut, active, tone, label, status, onSet, marks }) {
  const ref = useRef(null)
  const drag = useRef({ down: false, moved: false, start: 0, was: 0 })
  const den = bar.den
  const cells = barCells({ den, fine, count, cut, marks })

  const unitAt = (clientX) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || r.width <= 0) return 0
    const f = Math.max(0.001, Math.min(1, (clientX - r.left) / r.width))
    return Math.ceil(f * den)
  }
  const onPointerDown = (e) => {
    if (!active) return
    const u = unitAt(e.clientX)
    drag.current = { down: true, moved: false, start: u, was: count }
    try { ref.current?.setPointerCapture?.(e.pointerId) } catch { /* old browsers */ }
    // A tap on the last shaded part un-shades it (on release); any other
    // tap shades up to the part that was touched.
    if (u !== count) onSet(u)
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d.down) return
    const u = unitAt(e.clientX)
    if (u !== d.start) d.moved = true
    if (d.moved) onSet(u)
  }
  const onPointerUp = (e) => {
    const d = drag.current
    if (d.down && !d.moved && d.start === d.was && d.start > 0 && unitAt(e.clientX) === d.start) onSet(d.start - 1)
    drag.current = { ...d, down: false }
  }
  const onKeyDown = (e) => {
    if (!active) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { onSet(count + 1); e.preventDefault() }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { onSet(count - 1); e.preventDefault() }
  }

  return (
    <div className="lhx-fb-barwrap">
      <div className="lhx-fb-lab">
        <span>{label}</span>
        <strong>{status}</strong>
      </div>
      <div
        ref={ref}
        className={`lhx-fb-bar is-${tone}${active ? ' is-active' : ''}${cut ? ' is-cut' : ''}`}
        role="slider"
        tabIndex={active ? 0 : -1}
        aria-label={label || 'Fraction bar'}
        aria-valuemin={0}
        aria-valuemax={den}
        aria-valuenow={count}
        aria-valuetext={`${count} out of ${den}`}
        aria-disabled={!active}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current.down = false }}
        onKeyDown={onKeyDown}
      >
        {cells.map((c, i) => (
          <span
            key={i}
            className={[c.on ? 'is-on' : '', c.major ? 'is-major' : '', c.mark ? `is-${c.mark}` : ''].join(' ').trim() || undefined}
          >
            {c.label ? <i>{c.label}</i> : null}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Plain rows of pieces after "put them together" (no interaction). */
function ResultRows({ rows }) {
  return (
    <div className="lhx-fb-total">
      {rows.map((row, r) => (
        <div key={r} className="lhx-fb-bar is-cut is-result" aria-hidden="true">
          {row.map((c, i) => (
            <span key={i} className={[c.tone ? `is-on-${c.tone}` : '', c.major ? 'is-major' : '', c.mark ? `is-${c.mark}` : ''].join(' ').trim() || undefined} />
          ))}
        </div>
      ))}
    </div>
  )
}

const TONES = ['a', 'c', 'a', 'c']

function initialFractionBarsState(block, revealed) {
  const bars = block.bars || []
  if (!revealed) return { stage: 0, counts: bars.map(() => 0), phase: 'shade' }
  const phase = block.combine ? 'combined' : block.cut ? 'cut' : 'done'
  return { stage: bars.length, counts: bars.map((b) => Math.min(b.shade, b.den)), phase }
}

export function FractionBars({ block, onWord, revealed = false }) {
  const bars = block.bars || []
  const [state, setState] = useState(() => initialFractionBarsState(block, revealed))
  const { stage, counts, phase } = state
  const cutOk = cutApplies(block)
  const isCut = cutOk && (phase === 'cut' || phase === 'combined')

  const setCount = (i, c) => setState((s) => {
    const bar = bars[i]
    const v = Math.max(0, Math.min(bar.den, c))
    if (v === s.counts[i]) return s
    const next = s.counts.slice()
    next[i] = v
    return { ...s, counts: next }
  })

  const current = bars[stage]
  const currentDone = current && counts[stage] === current.shade
  const allShaded = stage >= bars.length

  let say = ''
  let button = null
  if (!allShaded) {
    if (currentDone) {
      say = current.done || `Well done! That is ${current.shade}/${current.den}.`
      button = { label: 'Next', go: () => setState((s) => ({ ...s, stage: s.stage + 1 })) }
    } else {
      say = current.prompt
      if (counts[stage] > 0) say += ` You have shaded ${counts[stage]}/${current.den}.`
    }
  } else if (phase === 'shade') {
    if (cutOk) {
      say = block.cut.text
      button = { label: block.cut.button, go: () => setState((s) => ({ ...s, phase: 'cut' })) }
    } else if (block.combine) {
      say = block.combine.text
      button = { label: block.combine.button, go: () => setState((s) => ({ ...s, phase: 'combined' })) }
    } else {
      say = bars[bars.length - 1]?.done || ''
    }
  } else if (phase === 'cut') {
    say = block.cut.after || ''
    if (block.combine) button = { label: block.combine.button, go: () => setState((s) => ({ ...s, phase: 'combined' })) }
  } else if (phase === 'combined') {
    say = block.combine.text
  }

  const finished = allShaded && (phase === 'combined' || (phase === 'cut' && !block.combine) || (phase === 'shade' && !cutOk && !block.combine))
  const title = phase === 'combined' && block.combine?.title ? block.combine.title
    : (phase === 'cut' || phase === 'combined') && block.cut?.title ? block.cut.title
      : block.title

  const rows = phase === 'combined' ? combinedRows(block, counts) : null
  const countMarks = phase === 'combined' && block.combine?.mode === 'count'
  let countOffset = 0

  return (
    <div className="lhx-fb-card">
      <div className="lhx-fb-tag">🧱 SEE IT WITH FRACTION BARS</div>
      {title ? <div className="lhx-fb-eq" aria-live="polite"><span><InlineText text={title} /></span></div> : null}
      {bars.map((bar, i) => {
        const fine = barFine(block, bar, isCut)
        const piecesPer = fine / bar.den
        const status = isCut
          ? `${counts[i] * piecesPer} of ${fine} pieces`
          : i <= stage || allShaded ? `${counts[i]} of ${bar.den} parts` : ''
        const marks = countMarks ? { from: countOffset + 1 } : null
        if (countMarks) countOffset += counts[i] * piecesPer
        return (
          <Bar
            key={i}
            bar={bar}
            count={counts[i]}
            fine={fine}
            cut={isCut}
            active={!revealed && i === stage && !allShaded}
            tone={TONES[i] || 'a'}
            label={bar.label || (bars.length > 1 ? `Bar ${i + 1}` : 'Your bar')}
            status={status}
            marks={marks}
            onSet={(c) => setCount(i, c)}
          />
        )
      })}
      {rows && rows.length > 0 && (
        <>
          <div className="lhx-fb-lab"><span>{block.combine.mode === 'join' ? 'Put together' : block.combine.mode === 'takeaway' ? 'Take away' : 'The answer'}</span></div>
          <ResultRows rows={rows} />
        </>
      )}
      {say ? <div className="lhx-fb-say" role="status"><InlineText text={say} onWord={onWord} /></div> : null}
      <div className="lhx-fb-row">
        {button && !revealed && (
          <button
            type="button"
            className="lhx-btn lhx-btn-second lhx-btn-sm"
            disabled={!allShaded && !currentDone}
            onClick={button.go}
          >
            {button.label}
          </button>
        )}
        {!button && !allShaded && !revealed && (
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" disabled>Next</button>
        )}
        {finished && !revealed && (
          <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setState(initialFractionBarsState(block, false))}>
            Start again
          </button>
        )}
      </div>
    </div>
  )
}

/* ───────────────────────── guess the next step ───────────────────────── */

function GuessStep({ step, index, total, open, onOpen, onWord }) {
  const [wrong, setWrong] = useState({})
  const [picked, setPicked] = useState(null)
  const [fb, setFb] = useState(null) // { ok, text }

  const pick = (j) => {
    if (open) return
    const o = step.options[j]
    if (o.correct) {
      setPicked(j)
      setFb({ ok: true, text: step.yes || '✓ Yes, that is the next step.' })
      onOpen()
    } else {
      setWrong((w) => ({ ...w, [j]: (w[j] || 0) + 1 }))
      setFb({ ok: false, text: `Not quite. ${o.hint || 'Look at the step before and try again.'}` })
    }
  }

  return (
    <div className={`lhx-gs-step${open ? ' is-open' : ''}`}>
      <div className="lhx-gs-num">Step {index + 1} of {total}</div>
      <div className="lhx-gs-ask"><InlineText text={step.ask} onWord={onWord} /></div>
      <div className="lhx-try-chips">
        {step.options.map((o, j) => (
          <button
            key={`${j}-${wrong[j] || 0}`}
            type="button"
            disabled={open}
            className={picked === j ? 'is-ok' : wrong[j] && fb && !fb.ok ? 'is-no' : ''}
            onClick={() => pick(j)}
          >
            <span><InlineText text={o.text} /></span>
          </button>
        ))}
      </div>
      {fb && <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} /></p>}
      {!open && (
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm lhx-gs-skip" onClick={() => { setFb(null); onOpen() }}>
          Just show me
        </button>
      )}
      {open && <div className="lhx-gs-show"><InlineText text={step.show} onWord={onWord} /></div>}
    </div>
  )
}

export function GuessSteps({ block, onWord, revealed = false }) {
  const steps = block.steps || []
  const [opened, setOpened] = useState(revealed ? steps.length : 0)
  return (
    <div className="lhx-gs-card">
      <div className="lhx-with-puff">
        <div>
          <div className="lhx-gs-tag">🔍 WORKED EXAMPLE · GUESS THE NEXT STEP</div>
          {block.title ? <div className="lhx-fb-eq"><span><InlineText text={block.title} /></span></div> : null}
          {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}
        </div>
        <PuffFriend act="example" />
      </div>
      {steps.map((s, i) => (i <= opened && i < steps.length ? (
        <GuessStep
          key={i}
          step={s}
          index={i}
          total={steps.length}
          open={i < opened}
          onOpen={() => setOpened((n) => Math.max(n, i + 1))}
          onWord={onWord}
        />
      ) : null))}
      {opened >= steps.length && block.end ? (
        <div className="lhx-fb-say"><InlineText text={block.end} onWord={onWord} /></div>
      ) : null}
    </div>
  )
}

/* ───────────────────────── try it ───────────────────────── */

function TryChips({ block, onWord, onAnswer }) {
  const [verdicts, setVerdicts] = useState({})
  const [fb, setFb] = useState(null)
  const [done, setDone] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const pick = (i) => {
    if (done) return
    const o = block.options[i]
    onAnswer?.(Boolean(o.correct))
    if (o.correct) {
      setVerdicts({ [i]: true })
      setDone(true)
      setFb({ ok: true, text: block.correctNote || '✓ Correct!' })
    } else {
      setVerdicts((v) => ({ ...v, [i]: false }))
      setFb({ ok: false, text: o.hint || block.hint || 'Not quite. Try another answer.' })
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setVerdicts((v) => {
        const next = { ...v }
        delete next[i]
        return next
      }), 450)
    }
  }
  return (
    <>
      <div className="lhx-try-chips">
        {block.options.map((o, i) => (
          <button
            key={i}
            type="button"
            disabled={done}
            className={verdicts[i] === true ? 'is-ok' : verdicts[i] === false ? 'is-no' : ''}
            onClick={() => pick(i)}
          >
            <span><InlineText text={o.text} /></span>
          </button>
        ))}
      </div>
      {fb && <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} onWord={onWord} /></p>}
    </>
  )
}

function TryTyped({ block, onWord, onAnswer }) {
  const mixed = block.answer?.whole != null
  const [vals, setVals] = useState({ w: '', n: '', d: '' })
  const [fb, setFb] = useState(null)
  const set = (k) => (e) => setVals((v) => ({ ...v, [k]: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) }))
  const run = () => {
    const typed = {
      whole: mixed ? (vals.w === '' ? 0 : parseInt(vals.w, 10)) : 0,
      num: vals.n === '' ? NaN : parseInt(vals.n, 10),
      den: vals.d === '' ? NaN : parseInt(vals.d, 10),
    }
    const r = checkTypedFraction(block.answer, typed, { simplest: block.simplest })
    if (r.result !== 'empty') onAnswer?.(r.result === 'exact' || r.result === 'equivalent')
    if (r.result === 'empty') setFb({ ok: false, text: mixed ? 'Fill in the whole number, the top and the bottom.' : 'Type a number on top and one on the bottom.' })
    else if (r.result === 'exact') setFb({ ok: true, text: block.correctNote || '✓ Correct!' })
    else if (r.result === 'equivalent') setFb({ ok: true, text: `✓ Right amount! The simplest way to write it is ${fractionText(block.answer)}.` })
    else if (r.result === 'notsimplest') setFb({ ok: false, text: matchTypedHint(block.hints, typed) || 'That is the right amount, but it is not in simplest form yet. Divide the top and the bottom by the same number again.' })
    else setFb({ ok: false, text: matchTypedHint(block.hints, typed) || block.hint || 'Not quite. Check each step and try again.' })
  }
  const onKey = (e) => { if (e.key === 'Enter') run() }
  return (
    <>
      <div className="lhx-ty-ans">
        {mixed && (
          <input className="lhx-ty-in lhx-ty-whole" inputMode="numeric" aria-label="Whole number" value={vals.w} onChange={set('w')} onKeyDown={onKey} />
        )}
        <span className="lhx-ty-stack">
          <input className="lhx-ty-in" inputMode="numeric" aria-label="Numerator (top number)" value={vals.n} onChange={set('n')} onKeyDown={onKey} />
          <hr />
          <input className="lhx-ty-in" inputMode="numeric" aria-label="Denominator (bottom number)" value={vals.d} onChange={set('d')} onKeyDown={onKey} />
        </span>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={run}>Check</button>
      </div>
      {fb && <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} onWord={onWord} /></p>}
    </>
  )
}

/**
 * Try it with a typed number (`number: { value, prefix, unit, money }`):
 * K 144, 15 days, 2.5 km. The box takes "K144", "1 350" or "11.5" as the
 * learner would write them; a wrong value gets the hint authored for that
 * exact mistake (`numberHints: [{ value, text }]`), else the general hint.
 */
function TryNumber({ block, onWord, onAnswer }) {
  const ans = block.number || {}
  const [val, setVal] = useState('')
  const [fb, setFb] = useState(null)
  const run = () => {
    const r = checkTypedNumber(ans, val)
    if (r.result !== 'empty') onAnswer?.(r.result === 'exact')
    if (r.result === 'empty') setFb({ ok: false, text: 'Type your answer as a number first.' })
    else if (r.result === 'exact') setFb({ ok: true, text: block.correctNote || `✓ Correct! ${withUnit(ans.value, ans)}.` })
    else setFb({ ok: false, text: matchNumberHint(block.numberHints, r.typed) || block.hint || 'Not quite. Check each step and try again.' })
  }
  const onKey = (e) => { if (e.key === 'Enter') run() }
  return (
    <>
      <div className="lhx-ty-ans">
        {ans.prefix ? <span className="lhx-ty-unit" aria-hidden="true">{String(ans.prefix).trim()}</span> : null}
        <input
          className="lhx-ty-in lhx-ty-num"
          inputMode="decimal"
          aria-label={`Your answer${ans.unit ? ` in ${ans.unit}` : ''}`}
          value={val}
          onChange={(e) => setVal(e.target.value.slice(0, 12))}
          onKeyDown={onKey}
        />
        {ans.unit ? <span className="lhx-ty-unit" aria-hidden="true">{ans.unit}</span> : null}
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={run}>Check</button>
      </div>
      {fb && <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} onWord={onWord} /></p>}
    </>
  )
}

export function TryIt({ block, onWord, onAnswer }) {
  const chips = Array.isArray(block.options) && block.options.length >= 2
  return (
    <div className="lhx-try-card lhx-ty-card">
      <div className="lhx-try-label">✏️ TRY IT</div>
      <div className="lhx-try-q"><InlineText text={block.q} onWord={onWord} /></div>
      {chips
        ? <TryChips block={block} onWord={onWord} onAnswer={onAnswer} />
        : block.number
          ? <TryNumber block={block} onWord={onWord} onAnswer={onAnswer} />
          : block.answer ? <TryTyped block={block} onWord={onWord} onAnswer={onAnswer} /> : null}
    </div>
  )
}
