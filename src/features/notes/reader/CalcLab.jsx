/**
 * CalcLab — the calculator card (`calclab` blocks) for Grade 7 Technology
 * Studies 7.3 Calculator.
 *
 * Many learners meet this topic without a computer in the classroom, so the
 * note brings the calculator to them. The card has three modes:
 *
 *   use   — a calculator that works. With `tasks` it asks for one thing at a
 *           time: do a sum, change the calculator type in the View menu, copy
 *           the answer and paste it in a Word page. Without tasks it is free.
 *   keys  — "tap the key that…". A wrong key says its own name.
 *   start — open the calculator from the Start menu, one click at a time.
 *
 * `look` is `computer` (the window in the textbook) or `pocket` (one you hold
 * in your hand). calcCore does all the working out; this file only shows it.
 * The calculators keep their own colours in Midnight, like the real things.
 */
import { useState } from 'react'
import { InlineText } from './ReaderBlock'
import {
  START_PATHS, calcLayout, keyLabel, keyName, newCalc, nextKey, press, shown, sumDone, sumLine,
} from './calcCore'

const TYPE_NAMES = { standard: 'Standard', scientific: 'Scientific' }

function Head({ tag, block, onWord }) {
  return (
    <>
      <div className="lhx-gs-tag">{tag}</div>
      {block.title ? <div className="lhx-fb-eq"><InlineText text={block.title} onWord={onWord} /></div> : null}
      {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}
    </>
  )
}

/** The calculator itself. `onKey` gets a key id; `lit` maps a key id to a state. */
function Calculator({ calc, look, onKey, lit = {}, menu, onMenu, onType, onCopy, menus = false }) {
  const { columns, keys } = calcLayout(look, calc.type)
  const small = look === 'computer' ? sumLine(calc) : ''
  const big = shown(calc)
  return (
    <div className={`lhx-cl-body is-${look}`} role="group" aria-label={look === 'pocket' ? 'Pocket calculator' : `${TYPE_NAMES[calc.type]} calculator on a computer`}>
      {look === 'computer' ? (
        <>
          <div className="lhx-cl-bar" aria-hidden="true"><span>🧮 Calculator</span><i>–</i><i>□</i><i>×</i></div>
          {menus && (
            <div className="lhx-cl-menus">
              {['View', 'Edit'].map((m) => (
                <button key={m} type="button" aria-expanded={menu === m} className={menu === m ? 'is-open' : ''} onClick={() => onMenu(menu === m ? null : m)}>{m}</button>
              ))}
              <span>Help</span>
              {menu === 'View' && (
                <div className="lhx-cl-drop">
                  {['standard', 'scientific'].map((t) => (
                    <button key={t} type="button" onClick={() => onType(t)}>
                      <span>{calc.type === t ? '● ' : ''}{TYPE_NAMES[t]}</span><small>{t === 'standard' ? 'Alt+1' : 'Alt+2'}</small>
                    </button>
                  ))}
                </div>
              )}
              {menu === 'Edit' && (
                <div className="lhx-cl-drop is-edit">
                  <button type="button" onClick={onCopy}><span>Copy</span><small>Ctrl+C</small></button>
                  <button type="button" disabled><span>Paste</span><small>Ctrl+V</small></button>
                </div>
              )}
            </div>
          )}
        </>
      ) : <div className="lhx-cl-solar" aria-hidden="true"><i /><i /><i /><i /></div>}
      <div className="lhx-cl-show" role="status" aria-label={`The display shows ${big}`}>
        <span className="lhx-cl-line">{calc.mem !== 0 ? <b>M</b> : null}{small || '\u00a0'}</span>
        <span className={`lhx-cl-big${big.length > 13 ? ' is-long' : ''}`}>{big}</span>
      </div>
      <div className="lhx-cl-keys" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {keys.map((k) => {
          const digit = /^[0-9.]$/.test(k)
          const cls = [digit ? 'is-num' : 'is-op', k === '=' ? 'is-eq' : '', look === 'computer' && k === '=' ? 'is-tall' : '',
            look === 'computer' && k === '0' ? 'is-wide' : '', lit[k] ? `is-${lit[k]}` : ''].filter(Boolean).join(' ')
          return (
            <button
              key={k}
              type="button"
              className={cls}
              aria-label={keyName(k)}
              disabled={calc.type === 'scientific' && k === 'PCT'}
              onClick={() => onKey(k)}
            >{keyLabel(k, look)}</button>
          )
        })}
      </div>
    </div>
  )
}

/** The Word page an answer is pasted into. */
function WordPage({ before, pasted, menu, onMenu, onPaste, canPaste }) {
  return (
    <div className="lhx-cl-word">
      <div className="lhx-cl-wordbar" aria-hidden="true">📄 My document · Word</div>
      <button type="button" className="lhx-cl-page" aria-label="Right-click in the Word document" onClick={() => onMenu(!menu)} onContextMenu={(e) => { e.preventDefault(); onMenu(true) }}>
        {before} <b>{pasted || ''}</b><span className="lhx-cl-cursor" aria-hidden="true" />
      </button>
      {menu && (
        <div className="lhx-cl-drop is-word">
          <button type="button" disabled><span>Cut</span></button>
          <button type="button" disabled><span>Copy</span></button>
          <button type="button" disabled={!canPaste} onClick={onPaste}><span>Paste</span></button>
        </div>
      )}
    </div>
  )
}

function KeyChips({ keys, next, look }) {
  return (
    <p className="lhx-cl-chips" aria-label={`Press ${keys.map(keyName).join(', ')}`}>
      {keys.map((k, i) => <kbd key={i} className={next === i ? 'is-next' : ''} aria-hidden="true">{keyLabel(k, look)}</kbd>)}
    </p>
  )
}

function Use({ block, onWord }) {
  const look = block.look || 'computer'
  const tasks = block.tasks || []
  const hasWord = tasks.some((t) => t.do === 'paste')
  const [calc, setCalc] = useState(() => newCalc(block.start || 'standard'))
  const [at, setAt] = useState(0)
  const [fb, setFb] = useState(null) // { ok, text }
  const [help, setHelp] = useState(false)
  const [menu, setMenu] = useState(null)
  const [clip, setClip] = useState(null)
  const [pasted, setPasted] = useState('')
  const [wordMenu, setWordMenu] = useState(false)

  const task = tasks[at]
  const finished = tasks.length > 0 && at >= tasks.length
  const done = !!fb?.ok
  const win = (text) => setFb({ ok: true, text: text || '✓ Correct!' })

  const onKey = (k) => {
    setMenu(null)
    const next = press(calc, k)
    setCalc(next)
    if (task?.do === 'sum' && !done && sumDone(next, task)) win(task.yes || `✓ Correct! The answer is ${shown(next)}.`)
  }
  const onType = (type) => {
    setMenu(null)
    setCalc(newCalc(type, calc.mem))
    if (task?.do === 'type' && !done && type === task.type) win(task.yes)
  }
  const onCopy = () => {
    setMenu(null)
    const text = shown(calc)
    setClip(text)
    if (task?.do === 'copy' && !done) {
      if (task.answer == null || Number(text) === task.answer) win(task.yes)
      else setFb({ ok: false, text: `You copied ${text}. Do the sum again, then copy the answer.` })
    }
  }
  const onPaste = () => {
    setWordMenu(false)
    setPasted(clip)
    if (task?.do === 'paste' && !done) win(task.yes)
  }
  const goOn = () => {
    const following = tasks[at + 1]
    setAt(at + 1)
    setFb(null)
    setHelp(false)
    // A new sum starts on a clear display. Copying needs the answer to stay.
    if (following?.do === 'sum') setCalc(newCalc(calc.type, calc.mem))
  }
  const again = () => {
    setAt(0); setFb(null); setHelp(false); setClip(null); setPasted('')
    setCalc(newCalc(block.start || 'standard'))
  }

  const showWay = task?.do === 'sum' && !done && (task.show || help)
  const next = showWay ? nextKey(calc, task.keys) : null
  const lost = showWay && next == null && calc.log.length > 0

  return (
    <>
      <Head tag={tasks.length ? '🧮 PRESS IT YOURSELF' : '🧮 YOUR CALCULATOR'} block={block} onWord={onWord} />
      {task && (
        <div className="lhx-cl-task">
          {tasks.length > 1 && <span className="lhx-gs-num">{at + 1} of {tasks.length}</span>}
          <div className="lhx-try-q"><InlineText text={task.q} onWord={onWord} /></div>
          {showWay && <KeyChips keys={task.keys} next={next ? calc.log.length : -1} look={look} />}
          {lost && <p className="lhx-cl-lost">That is not the next key. Press <b>{keyLabel('C', look)}</b> to clear, then start again.</p>}
        </div>
      )}
      <Calculator
        calc={calc}
        look={look}
        onKey={onKey}
        lit={next ? { [next]: 'next' } : lost ? { C: 'next' } : {}}
        menus={look === 'computer' && block.menus !== false}
        menu={menu}
        onMenu={setMenu}
        onType={onType}
        onCopy={onCopy}
      />
      {hasWord && (
        <WordPage before={block.word || 'The answer is'} pasted={pasted} menu={wordMenu} onMenu={setWordMenu} onPaste={onPaste} canPaste={clip != null} />
      )}
      {fb && <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} onWord={onWord} /></p>}
      {finished && <p className="lhx-try-fb is-ok" role="status"><InlineText text={block.end || '✓ Well done! You did them all.'} onWord={onWord} /></p>}
      <div className="lhx-fb-row">
        {done && at < tasks.length && <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={goOn}>{at + 1 < tasks.length ? 'Next' : 'Finish'}</button>}
        {task?.do === 'sum' && !done && !showWay && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setHelp(true)}>Show me the keys</button>}
        {finished && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={again}>Start again</button>}
      </div>
    </>
  )
}

function Keys({ block, onWord }) {
  const look = block.look || 'computer'
  const asks = block.asks || []
  const [at, setAt] = useState(0)
  const [fb, setFb] = useState(null)
  const [lit, setLit] = useState({})
  const calc = newCalc(block.start || 'standard')
  const ask = asks[at]
  const done = !!fb?.ok

  const onKey = (k) => {
    if (!ask || done) return
    if (k === ask.key || (ask.also || []).includes(k)) {
      setLit({ [k]: 'ok' })
      setFb({ ok: true, text: ask.yes || '✓ Correct!' })
    } else {
      setLit({ [k]: 'no' })
      setFb({ ok: false, text: `That key is **${keyLabel(k, look)}** (${keyName(k)}). Try again.` })
    }
  }
  return (
    <>
      <Head tag="👆 TAP THE KEY" block={block} onWord={onWord} />
      {ask ? (
        <div className="lhx-cl-task">
          <span className="lhx-gs-num">{at + 1} of {asks.length}</span>
          <div className="lhx-try-q"><InlineText text={ask.q} onWord={onWord} /></div>
        </div>
      ) : null}
      <Calculator calc={calc} look={look} onKey={onKey} lit={lit} />
      {fb && <p className={`lhx-try-fb ${fb.ok ? 'is-ok' : 'is-no'}`} role="status"><InlineText text={fb.text} onWord={onWord} /></p>}
      {!ask && <p className="lhx-try-fb is-ok" role="status"><InlineText text={block.end || '✓ Well done! You know these keys.'} onWord={onWord} /></p>}
      <div className="lhx-fb-row">
        {done && <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => { setAt(at + 1); setFb(null); setLit({}) }}>{at + 1 < asks.length ? 'Next' : 'Finish'}</button>}
        {!ask && <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setAt(0)}>Start again</button>}
      </div>
    </>
  )
}

function Start({ block, onWord }) {
  const path = START_PATHS[block.path] || START_PATHS.old
  const [at, setAt] = useState(0)
  const [hint, setHint] = useState('')
  const screen = path.screens[at]
  const pick = (item) => {
    if (item.go) { setAt(at + 1); setHint('') } else setHint(item.hint)
  }
  return (
    <>
      <Head tag="🖱 OPEN IT YOURSELF" block={block} onWord={onWord} />
      {screen ? (
        <>
          <div className="lhx-cl-task">
            <span className="lhx-gs-num">Click {at + 1} of {path.screens.length}</span>
            <div className="lhx-try-q"><InlineText text={screen.ask} onWord={onWord} /></div>
          </div>
          <div className="lhx-cl-desk">
            {screen.kind === 'menu' && (
              <div className="lhx-cl-start">
                {screen.items.map((i) => (
                  <button key={i.t} type="button" className={i.box ? 'is-box' : ''} onClick={() => pick(i)}>
                    <span aria-hidden="true">{i.icon}</span> {i.box ? 'Search programs and files' : i.t}
                  </button>
                ))}
                {screen.typed && <div className="lhx-cl-typed"><span aria-hidden="true">🔍</span> {screen.typed}</div>}
              </div>
            )}
            <div className="lhx-cl-taskbar">
              {screen.kind === 'desktop'
                ? <button type="button" onClick={() => pick(screen.items[0])}>Start</button>
                : <span>Start</span>}
            </div>
          </div>
          {hint && <p className="lhx-try-fb is-no" role="status"><InlineText text={hint} onWord={onWord} /></p>}
        </>
      ) : (
        <>
          <Calculator calc={newCalc()} look="computer" onKey={() => {}} />
          <p className="lhx-try-fb is-ok" role="status">✓ <InlineText text={path.end} onWord={onWord} /></p>
          <div className="lhx-fb-row"><button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={() => setAt(0)}>Start again</button></div>
        </>
      )}
    </>
  )
}

const MODES = { use: Use, keys: Keys, start: Start }

export default function CalcLab({ block, onWord }) {
  const Mode = MODES[block.mode] || Use
  return <div className="lhx-gs-card lhx-cl"><Mode block={block} onWord={onWord} /></div>
}
