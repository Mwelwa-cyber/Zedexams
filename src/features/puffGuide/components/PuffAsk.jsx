import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUp, Mic } from 'lucide-react'
import { MIC, leftToday } from '../lib/askLines'
import { canHear, listen } from '../lib/hearing'
import { theAsking as asking, theGuide as guide } from '../lib/theGuide'

const MOST_LETTERS = 300 // functions/puffAsk/askCore.js
const TALLEST = 118
const keepFocus = (e) => e.preventDefault() // the box would move from under the finger when the keyboard goes

/** The box for a question: typed or spoken, and never sent before the teacher presses the arrow. */
export default function PuffAsk({ page, busy, onTyping }) {
  const { left } = useSyncExternalStore(asking.subscribe, asking.getState, asking.getState)
  const [typed, setTyped] = useState('')
  const [mic, setMic] = useState('') // '', 'starting', 'listening', or how it ended (a name in MIC)
  const [inBox, setInBox] = useState(false)
  const box = useRef(null)
  const ears = useRef(null)
  const hears = canHear()
  const listening = mic === 'starting' || mic === 'listening'

  useEffect(() => { asking.look() }, [])
  const deaf = useCallback(() => { ears.current?.drop(); ears.current = null }, [])
  useEffect(() => {
    const onHide = () => { if (document.hidden && ears.current) { deaf(); setMic('') } }
    document.addEventListener('visibilitychange', onHide)
    return () => { document.removeEventListener('visibilitychange', onHide); deaf() }
  }, [deaf])
  // As high as the words in it, up to four lines.
  useLayoutEffect(() => {
    const el = box.current
    el.style.height = 'auto'
    el.style.height = `${Math.min(TALLEST, Math.max(46, el.scrollHeight))}px`
  }, [typed])
  useEffect(() => { onTyping(inBox); return () => onTyping(false) }, [inBox, onTyping])

  const send = () => {
    if (busy) return
    if (!typed.trim()) { box.current.focus(); return }
    deaf()
    setMic('')
    box.current.blur()
    setTyped('')
    asking.ask(typed, page)
  }
  const press = () => {
    if (listening) { ears.current?.stop(); return }
    guide.pause() // Puff does not talk into the microphone
    const before = typed.trim()
    ears.current = listen({
      onState: setMic,
      onWords: (words) => setTyped([before, words].filter(Boolean).join(' ').slice(0, MOST_LETTERS)),
      onEnd: (how) => { ears.current = null; setMic(how) },
    })
  }
  const type = (e) => {
    // The teacher's own hand goes before what the microphone hears.
    if (ears.current) deaf()
    setMic('')
    setTyped(e.target.value)
  }

  const note = MIC[mic] ?? (inBox && !hears ? 'To speak, press the microphone on your keyboard.' : left === null ? '' : leftToday(left))
  return (
    <form className="puff-ask" onSubmit={(e) => { e.preventDefault(); send() }}>
      <div className="puff-ask__box">
        <textarea
          ref={box} rows={1} maxLength={MOST_LETTERS} enterKeyHint="send" autoComplete="off"
          aria-label="Ask Puff about ZedExams, or name a page to open" placeholder={left === 0 ? 'Ask me to open a page' : 'Ask about ZedExams'}
          value={typed} onChange={type} onFocus={() => setInBox(true)} onBlur={() => setInBox(false)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
        />
        {hears && (
          <button type="button" className={`puff-ask__mic${listening ? ' is-on' : ''}`} aria-pressed={listening} aria-label="Speak your question" onMouseDown={keepFocus} onClick={press}>
            <Mic size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
        <button type="submit" className="puff-ask__send" aria-label="Ask" disabled={busy} onMouseDown={keepFocus}>
          <ArrowUp size={22} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      <p className={`puff-ask__note${MIC[mic] ? ' is-mic' : ''}${left === 0 ? ' is-none' : ''}`} role="status">{note}</p>
    </form>
  )
}
