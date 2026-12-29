/**
 * ReaderBlock — renders one study block in the prototype-v3 reader
 * language. Presentational + per-card interaction state; the engine
 * (ReaderEngine.jsx) owns modes, paced reveal and the word sheet.
 *
 * Covers the FULL study vocabulary — the legacy authoring types render
 * in reader styling (tips → Zed tipboxes, keyterms → meaning rows,
 * quickchecks → tap-to-reveal cards) so a regenerated note can mix old
 * and new blocks freely.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { fractionSpeech, joinWordEndings, splitFractions, stripCalloutLabel, tokenizeInline } from './readerCore'
import LabelDiagram from './LabelDiagram'
import TapExplore from './TapExplore'
import { FractionBars, GuessSteps, TryIt } from './MathBlocks'
import ProportionLab from './ProportionLab'
import ViewsLab from './ViewsLab'
import CalcLab from './CalcLab'
import HandsOn from './HandsOn'
import CircuitLab from './CircuitLab'
import ColourLab from './ColourLab'
import MusicLab from './MusicLab'
import NoteImage from '../components/NoteImage'
import PuffFriend from '../../../shared/characters/PuffFriend'

// Zed's poses (step 8, from the uploaded pack): the tip box gets the
// map-pointing "let's go" energy; remediation gets the thinking pose
// ("Let's look at it again").
export const ZED_ART = '/images/characters/poses/zed-waving.webp'
export const ZED_THINKING = '/images/characters/poses/zed-thinking.webp'

/** Plain text with any `3/4` or `2 3/4` drawn as a stacked fraction. */
export function MathText({ text }) {
  return splitFractions(text).map((p, i) => {
    if (p.t !== 'frac') return <span key={i}>{p.v}</span>
    return (
      <span key={i} className="lhx-mixed" role="img" aria-label={fractionSpeech(p)}>
        {p.whole && <span className="lhx-frac-whole" aria-hidden="true">{p.whole}</span>}
        <span className="lhx-frac" aria-hidden="true">
          <span className="lhx-frac-num">{p.num}</span>
          <span className="lhx-frac-den">{p.den}</span>
        </span>
      </span>
    )
  })
}

/** Inline text with **bold** and tappable [[keyword]] bubbles. The
 * engine resolves the tapped word against the glossary, so this only
 * needs the tap callback. */
export function InlineText({ text, onWord }) {
  const tokens = useMemo(() => joinWordEndings(tokenizeInline(text)), [text])
  return tokens.map((tk, i) => {
    // A glossary word can sit inside bold (`**the [[ovary]]**`), so bold
    // text is read again for marks instead of being printed as it is.
    if (tk.t === 'bold') return <b key={i}><InlineText text={tk.v} onWord={onWord} /></b>
    if (tk.t === 'kw') {
      // Nowhere to open the meaning (a pop-up box, a feedback line): show
      // the plain word, never the square brackets.
      if (!onWord) return <span key={i}><MathText text={tk.v + (tk.tail || '')} /></span>
      return (
        <button key={i} type="button" className="lhx-kw" onClick={(e) => onWord?.(tk.v, e.currentTarget)}>
          {tk.v + (tk.tail || '')}
        </button>
      )
    }
    return <span key={i}><MathText text={tk.v} /></span>
  })
}

/** `icon` is 'zed', or a mark that stands there until Puff comes to do `puff`. */
function Tipbox({ icon = null, puff, lead, lines, onWord }) {
  return (
    <div className="lhx-tipbox">
      {icon === 'zed'
        ? <img className="lhx-tip-zed" src={ZED_ART} alt="" aria-hidden="true" />
        : <PuffFriend act={puff}>{icon}</PuffFriend>}
      <div>
        {lead && <b className="lhx-tip-lead">{lead} </b>}
        {lines.map((l, i) => (
          <span key={i}>
            <InlineText text={l} onWord={onWord} />
            {i < lines.length - 1 ? ' ' : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Tap-to-reveal card (renders the study `quickcheck` type). */
/** Tap-to-reveal in Learn mode; already open in Revise (`revealed`) —
 * the same card, not a second one: revision should not make the learner
 * re-earn an answer they have already worked through. */
function RevealCard({ block, onWord, revealed = false }) {
  const [open, setOpen] = useState(revealed)
  return (
    <button
      type="button"
      className="lhx-reveal-card"
      aria-expanded={open}
      onClick={() => setOpen(true)}
      disabled={open}
      style={open ? { cursor: 'default' } : undefined}
    >
      <div className="lhx-reveal-q"><InlineText text={block.q} onWord={onWord} /></div>
      {!open && <div className="lhx-reveal-hint">👆 Tap to see the answer</div>}
      {open && <div className="lhx-reveal-a"><InlineText text={block.a} onWord={onWord} /></div>}
    </button>
  )
}

/** Option chips shared by practice + section-check questions. */
function OptionChips({ options, onPick, locked, verdicts }) {
  return (
    <div className="lhx-try-chips">
      {options.map((o, i) => (
        <button
          key={i}
          type="button"
          disabled={locked}
          className={verdicts[i] === true ? 'is-ok' : verdicts[i] === false ? 'is-no' : ''}
          onClick={() => onPick(i)}
        >
          <span><InlineText text={o.text} /></span>
        </button>
      ))}
    </div>
  )
}

/**
 * "YOUR TURN" practice card: wrong picks shake and clear (stay
 * tappable); the correct pick locks the card with its feedback line.
 */
function PracticeCard({ block, onWord, onAnswer }) {
  const [verdicts, setVerdicts] = useState({})
  const [state, setState] = useState('idle') // idle | correct | wrong
  const clearTimer = useRef(null)

  // Cancel the pending wrong-answer reset on unmount. The clearTimeout in
  // pick() only covers a SECOND wrong pick; a learner who answers wrongly and
  // then navigates away within 450ms left a live timer holding a setState on a
  // gone component. In the browser that is a leak React swallows, but under
  // Vitest the timer fires after jsdom teardown and the whole run fails with
  // "ReferenceError: window is not defined" — every test passing and the job
  // still red, attributed to whichever spec happened to be running.
  useEffect(() => () => clearTimeout(clearTimer.current), [])

  const pick = (i) => {
    if (state === 'correct') return
    onAnswer?.(Boolean(block.options[i]?.correct))
    if (block.options[i]?.correct) {
      setVerdicts({ [i]: true })
      setState('correct')
    } else {
      setVerdicts((v) => ({ ...v, [i]: false }))
      setState('wrong')
      clearTimeout(clearTimer.current)
      clearTimer.current = setTimeout(() => setVerdicts((v) => {
        const next = { ...v }
        delete next[i]
        return next
      }), 450)
    }
  }

  return (
    <div className="lhx-try-card">
      <div className="lhx-try-label">✏️ YOUR TURN</div>
      <div className="lhx-try-q"><InlineText text={block.q} onWord={onWord} /></div>
      <OptionChips options={block.options} onPick={pick} locked={state === 'correct'} verdicts={verdicts} />
      {state === 'correct' && (
        <p className="lhx-try-fb is-ok" role="status"><InlineText text={block.correctNote || '✓ Correct!'} /></p>
      )}
      {state === 'wrong' && (
        <p className="lhx-try-fb is-no lhx-with-puff" role="status">
          <span>Not quite — try another answer.</span>
          <PuffFriend act="check" />
        </p>
      )}
    </div>
  )
}

/**
 * SECTION CHECK with remediation. A wrong pick opens "Let's look at it
 * again" — re-teach + example + a similar retry question — instead of
 * just marking red. A wrong retry shows the hint; the right retry
 * celebrates the recovery.
 */
function SectionCheck({ block, onWord, onAnswer }) {
  const [verdicts, setVerdicts] = useState({})
  const [state, setState] = useState('idle') // idle | correct | remediate
  const [retryVerdicts, setRetryVerdicts] = useState({})
  const [retryState, setRetryState] = useState('idle') // idle | correct | wrong

  const pick = (i) => {
    if (state !== 'idle') return
    onAnswer?.(Boolean(block.options[i]?.correct))
    if (block.options[i]?.correct) {
      setVerdicts({ [i]: true })
      setState('correct')
    } else {
      setVerdicts({ [i]: false })
      setState('remediate')
    }
  }
  const retryPick = (i) => {
    if (retryState === 'correct') return
    if (block.remediation.retryOptions[i]?.correct) {
      setRetryVerdicts({ [i]: true })
      setRetryState('correct')
    } else {
      setRetryVerdicts((v) => ({ ...v, [i]: false }))
      setRetryState('wrong')
    }
  }

  const rem = block.remediation
  return (
    <div className="lhx-check-card">
      <div className="lhx-check-label">🎯 {block.label || 'SECTION CHECK'}</div>
      <div className="lhx-try-q"><InlineText text={block.q} onWord={onWord} /></div>
      <OptionChips
        options={block.options}
        onPick={pick}
        locked={state !== 'idle'}
        verdicts={verdicts}
      />
      {state === 'correct' && (
        <p className="lhx-try-fb is-ok" role="status">✓ Correct — you understood this section!</p>
      )}
      {state === 'remediate' && (
        <>
          <p className="lhx-try-fb is-no" role="status">✗ Not quite — let’s learn it a bit more, then try again 👇</p>
          <div className="lhx-remed">
            <div className="lhx-remed-head">
              <img className="lhx-remed-zed" src={ZED_THINKING} alt="" aria-hidden="true" />
              Let’s look at it again
            </div>
            <p className="lhx-remed-p"><InlineText text={rem.explain} onWord={onWord} /></p>
            {rem.example && (
              <div className="lhx-ex-card" style={{ fontSize: '13.5px' }}>
                <InlineText text={rem.example} onWord={onWord} />
              </div>
            )}
            <div className="lhx-try-q" style={{ fontSize: 15 }}>
              <InlineText text={rem.retryQ} onWord={onWord} />
            </div>
            <OptionChips
              options={rem.retryOptions}
              onPick={retryPick}
              locked={retryState === 'correct'}
              verdicts={retryVerdicts}
            />
            {retryState === 'correct' && (
              <p className="lhx-try-fb is-ok" role="status">✓ Now you have it! 🎉</p>
            )}
            {retryState === 'wrong' && (
              <p className="lhx-try-fb is-no" role="status"><InlineText text={rem.retryHint || 'Not quite — read the explanation once more.'} /></p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** A table, with a line under it when part of it is off the page. */
function NoteTable({ children }) {
  const wrapRef = useRef(null)
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return undefined
    const measure = () => setWide(el.scrollWidth > el.clientWidth + 2)
    measure()
    if (typeof ResizeObserver !== 'function') return undefined
    const obs = new ResizeObserver(measure)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return (
    <div className="lhx-note-table-box">
      <div className="lhx-note-table-wrap" ref={wrapRef} tabIndex={wide ? 0 : undefined}>{children}</div>
      {wide && <p className="lhx-note-table-hint">Slide the table sideways to see more →</p>}
    </div>
  )
}

/**
 * One block → its reader rendering. Unknown types render nothing.
 *
 * `hasWord(term)` says whether a term has a meaning card to open. `onAnswer(ok)`
 * is told about each answer to a question; the reader keeps the first.
 */
export default function ReaderBlock({ block, sectionNumber, sectionId, onWord, hasWord = null, onAnswer = null, revealed = false }) {
  const t = block?.type
  const inline = (text) => <InlineText text={text} onWord={onWord} />

  switch (t) {
    case 'heading':
      return (block.level ?? 2) === 2 ? (
        <h2 className="lhx-note-h2" id={sectionId}>
          {sectionNumber != null && <span className="lhx-h2-num" aria-hidden="true">{sectionNumber}</span>}
          {inline(block.text)}
        </h2>
      ) : (
        <h3 className="lhx-note-h3">{inline(block.text)}</h3>
      )
    case 'paragraph':
      return <p className="lhx-note-p">{inline(block.text)}</p>
    case 'keyidea':
      return (
        <div className="lhx-keypoints lhx-with-puff">
          <div>
            <div className="lhx-kp-label">⚡ KEY IDEA</div>
            <div className="lhx-kp-body">{inline(block.text)}</div>
          </div>
          <PuffFriend act="key" />
        </div>
      )
    case 'keypoints':
      return (
        <div className="lhx-keypoints">
          <div className="lhx-kp-label">🔑 KEY POINTS</div>
          <div className="lhx-kp-body">
            {(block.items || []).map((it, i) => (
              <span key={i}>{inline(it)}{i < block.items.length - 1 ? ' · ' : ''}</span>
            ))}
          </div>
        </div>
      )
    case 'tip':
      return <Tipbox icon="zed" lead="Zed’s tip:" lines={block.lines || []} onWord={onWord} />
    case 'note':
      return <Tipbox icon="🧠" puff="remember" lead="Remember:" lines={(block.lines || []).map((l, i) => (i === 0 ? stripCalloutLabel(l, ['Note', 'Remember']) : l))} onWord={onWord} />
    case 'think':
      return <Tipbox icon="💭" puff="ponder" lead="Think first:" lines={block.lines || []} onWord={onWord} />
    case 'exam':
      return (
        <Tipbox
          icon="zed"
          lead="Exam alert!"
          lines={[stripCalloutLabel(block.q, ['Exam alert']), block.a].filter(Boolean)}
          onWord={onWord}
        />
      )
    case 'mistake':
      return (
        <div className="lhx-try-card">
          <div className="lhx-try-label">⚠️ COMMON MISTAKE</div>
          <p className="lhx-try-fb is-no" style={{ marginTop: 0 }}>✗ {inline(block.wrong)}</p>
          <p className="lhx-try-fb is-ok">✓ {inline(block.correct)}</p>
        </div>
      )
    case 'objectives':
    case 'summary':
      return (
        <div className="lhx-keypoints">
          <div className="lhx-kp-label">{t === 'objectives' ? '🎯 WHAT YOU WILL LEARN' : '✅ SUMMARY'}</div>
          <ul className="lhx-note-ul" style={{ marginBottom: 0 }}>
            {(block.items || []).map((it, i) => <li key={i}>{inline(it)}</li>)}
          </ul>
        </div>
      )
    case 'bullets':
      return <ul className="lhx-note-ul">{(block.items || []).map((it, i) => <li key={i}>{inline(it)}</li>)}</ul>
    case 'numbers':
      return <ol className="lhx-note-ol">{(block.items || []).map((it, i) => <li key={i}>{inline(it)}</li>)}</ol>
    case 'keyterms':
      return (
        <div style={{ marginBottom: 16 }}>
          {(block.rows || []).map((r, i) => (
            <div key={i} className="lhx-mean-row">
              {onWord && hasWord?.(r.term)
                ? <button type="button" className="lhx-mean-term is-word" onClick={(e) => onWord(r.term, e.currentTarget)}>{r.term}</button>
                : <span className="lhx-mean-term">{r.term}</span>}
              <span className="lhx-mean-def">{inline(r.def || '')}</span>
            </div>
          ))}
        </div>
      )
    case 'table':
      return (
        <NoteTable>
          <table className="lhx-note-table">
            <thead><tr>{(block.headers || []).map((h, i) => <th key={i}>{inline(h)}</th>)}</tr></thead>
            <tbody>
              {(block.rows || []).map((r, i) => (
                <tr key={i}>{(r.cells || []).map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </NoteTable>
      )
    case 'picture':
      // The picture, once made, goes above the words and never replaces them:
      // in the shipped notes `lines` holds passages, letters and examples.
      return (
        <div className="lhx-ex-card">
          {block.url && <NoteImage className="lhx-note-img" src={block.url} alt={block.caption || ''} loading="lazy" />}
          <b>🖼 {block.caption}</b>
          {(block.lines || []).map((l, i) => <div key={i}>{inline(l)}</div>)}
        </div>
      )
    case 'image':
      return (
        <figure style={{ margin: 0 }}>
          <NoteImage className={block.size === 'small' ? 'lhx-note-img lhx-note-img--small' : 'lhx-note-img'} src={block.url} alt={block.caption || ''} loading="lazy" />
          {block.caption && <figcaption className="lhx-note-figcap">{block.caption}</figcaption>}
        </figure>
      )
    case 'quickcheck':
      return <RevealCard block={block} onWord={onWord} revealed={revealed} />
    case 'practice':
      return <PracticeCard block={block} onWord={onWord} onAnswer={onAnswer} />
    case 'sectioncheck':
      return <SectionCheck block={block} onWord={onWord} onAnswer={onAnswer} />
    case 'labeldiagram':
      return <LabelDiagram block={block} />
    case 'tapexplore':
      return <TapExplore block={block} />
    case 'fractionbars':
      return <FractionBars block={block} onWord={onWord} revealed={revealed} />
    case 'guesssteps':
      return <GuessSteps block={block} onWord={onWord} revealed={revealed} />
    case 'tryit':
      return <TryIt block={block} onWord={onWord} onAnswer={onAnswer} />
    case 'proportionlab':
      return <ProportionLab block={block} onWord={onWord} />
    case 'viewslab':
      return <ViewsLab block={block} onWord={onWord} />
    case 'calclab':
      return <CalcLab block={block} onWord={onWord} />
    case 'handson':
      return <HandsOn block={block} onWord={onWord} />
    case 'circuitlab':
      return <CircuitLab block={block} onWord={onWord} />
    case 'colourlab':
      return <ColourLab block={block} onWord={onWord} />
    case 'musiclab':
      return <MusicLab block={block} onWord={onWord} />
    case 'startend':
      return (
        <div className="lhx-startend">
          <div className="lhx-se-box lhx-se-start">
            <div className="lhx-se-lab">{block.startLabel || 'STARTS IN'}</div>
            <div className="lhx-se-org">{block.start}</div>
          </div>
          <div className="lhx-se-arrow" aria-hidden="true">→</div>
          <div className="lhx-se-box lhx-se-end">
            <div className="lhx-se-lab">{block.endLabel || 'ENDS IN'}</div>
            <div className="lhx-se-org">{block.end}</div>
          </div>
        </div>
      )
    case 'flow':
      return (
        <ol className="lhx-flow">
          {(block.steps || []).map((s, i) => (
            <li key={i} className="lhx-flow-step">
              <span className="lhx-flow-num" aria-hidden="true">{i + 1}</span>
              <span>
                <b>{inline(s.text)}</b>
                {s.note ? <> — {inline(s.note)}</> : null}
              </span>
            </li>
          ))}
        </ol>
      )
    case 'quiz':
      return block.quizId ? (
        <Link to={`/quiz/${block.quizId}`} className="lhx-btn lhx-btn-second lhx-btn-block lhx-note-quizlink">
          📝 {block.quizTitle ? `Take the ${block.quizTitle}` : 'Take the topic quiz'}
        </Link>
      ) : null
    case 'glossary':
      return null // resolved into the word sheet, never rendered inline
    default:
      return null
  }
}
