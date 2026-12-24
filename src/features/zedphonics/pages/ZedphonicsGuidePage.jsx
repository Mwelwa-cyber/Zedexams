import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Desk, { PartWord, PartWords } from '../components/Desk'
import { DownIcon } from '../components/Icons'
import { Note, NoteList } from '../components/PhonicsNotes'
import useDesk from '../hooks/useDesk'
import { GUIDE_PARTS, TRY_WORDS } from '../lib/teacher/guideParts'
import { partsOf, wordOf } from '../lib/teacher/parts'
import { NOTES, noteFor } from '../lib/teacher/phonicsNotes'

function Line({ kind, text, words, n }) {
  switch (kind) {
    case 'step': return <div className="zph-guide-step"><span aria-hidden="true">{n}</span><p>{text}</p></div>
    case 'note': return <p className="zph-guide-note">{text}</p>
    case 'set': return <div className="zph-guide-set"><h3>{text}</h3><PartWords words={words} /></div>
    case 'words':
    case 'cut': return <div><h3>{text}</h3><PartWords words={words} cut={kind === 'cut'} /></div>
    default: return <p>{text}</p>
  }
}

/** Pick a word, then break it into its sounds and join it again. */
function TryIt() {
  const [word, setWord] = useState(TRY_WORDS[0])
  const [apart, setApart] = useState(false)
  return (
    <section className="zph-guide-try" aria-label="Try it">
      <h3>Try it: pick a word</h3>
      <div className="zph-desk-topics">
        {TRY_WORDS.map((w) => <button key={w} type="button" className="is-reading" aria-pressed={w === word} onClick={() => { setWord(w); setApart(false) }}>{wordOf(w)}</button>)}
      </div>
      <div className="zph-guide-word"><PartWord word={word} apart={apart} /></div>
      <div className="zph-guide-flip">
        <b role="status">{apart ? `${partsOf(word).length} sounds` : 'One word'}</b>
        <button type="button" className="zph-desk-go is-main" onClick={() => setApart(!apart)}>{apart ? 'Join it again' : 'Break it up'}</button>
      </div>
    </section>
  )
}

/**
 * How to teach reading, in nine short parts. One is open at a time: under its
 * own button on a phone, beside the list on a computer. The phonics notes are
 * further in, at ?note=, and only for admins until the owner has read them.
 */
export default function ZedphonicsGuidePage() {
  const [params, setParams] = useSearchParams()
  const { open: forAll, worded, notesPath, soundsPath, teacherPath } = useDesk()
  const open = GUIDE_PARTS.find((p) => p.id === params.get('part')) || GUIDE_PARTS[0]
  const here = useRef(null)
  const tapped = useRef(false)
  // On a phone the part above closes, so the one just opened would jump off the screen.
  useEffect(() => { if (tapped.current) here.current?.scrollIntoView?.({ block: 'nearest' }) }, [open])
  if (params.has('note') && !forAll) {
    const note = noteFor(params.get('note'))
    return note ? <Note note={note} /> : <NoteList />
  }
  return (
    <Desk back="For teachers" backTo={teacherPath()} title="How to teach reading" about="Short help for the teacher. Open a part to read it.">
      <div className="zph-guide">
        {GUIDE_PARTS.map((part, i) => {
          const on = part === open
          let n = 0
          return (
            <section key={part.id} className={on ? 'is-open' : ''}>
              <button ref={on ? here : null} type="button" className="zph-guide-door" aria-expanded={on} onClick={() => { tapped.current = true; setParams({ part: part.id }, { replace: true }) }}>
                <span aria-hidden="true">{i + 1}</span><b>{part.title}</b><DownIcon />
              </button>
              {on && (
                <div className="zph-guide-part">
                  <h2>{part.title}</h2>
                  {part.say.map(([kind, text, words]) => <Line key={text} kind={kind} text={worded(text)} words={words} n={kind === 'step' ? n += 1 : 0} />)}
                  {part.tryIt && <TryIt />}
                </div>
              )}
            </section>
          )
        })}
      </div>
      <Link className="zph-desk-go is-main" to={soundsPath()}>See how to teach one sound</Link>
      {!forAll && <Link className="zph-desk-go" to={notesPath()}>Read the {NOTES.length} phonics notes</Link>}
    </Desk>
  )
}
