import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { paywall } from '../../../engines/payment-engine/paywall'
import { saveFileHere } from '../../../utils/saveBlob'
import { ArrowLeft, Download, Lock } from '../../../shared/components/icons'
import { isLocked, readPath } from '../lib/bookCore'
import { fillScreen, isTouch } from '../lib/fullScreen'
import { pickPages } from '../lib/pickPages'
import { fetchFile } from '../services/bookApi'
import ProTag from './ProTag'

const countText = (n) => `${n} ${n === 1 ? 'sheet' : 'sheets'}`

/**
 * A set of worksheets: every sheet by its topic, to look at, tick and print.
 * There is no size to choose: they are single A4 pages, printed on one side.
 * The picked ones come as one PDF, in the order of the list.
 */
export default function Worksheets({ book, onLeave, onRefused }) {
  const navigate = useNavigate()
  const [picked, setPicked] = useState(() => new Set())
  const [state, setState] = useState('') // '' | 'getting' | 'saved' | 'bad'
  const file = book.prints[0]?.books[0]
  const canPrint = Boolean(book.canPrint && file?.open && book.inFile)

  const change = (pages, on) => {
    setState('')
    setPicked((before) => {
      const now = new Set(before)
      for (const p of pages) if (on) now.add(p); else now.delete(p)
      return now
    })
  }
  const look = (page) => {
    // Asked for on the tap itself, the only moment a browser allows it.
    if (isTouch() && !isLocked(book, page)) fillScreen(true)
    navigate(readPath(book.id, page))
  }
  const titles = new Map(book.units.flatMap((u) => u.headings))
  const get = async () => {
    if (state === 'getting' || !picked.size) return
    setState('getting')
    try {
      const pages = [...picked].sort((a, b) => a - b)
      const whole = await fetchFile(book.id, file.id)
      const all = pages.length === book.pages
      const made = all ? whole : new Blob([pickPages(new Uint8Array(await new Response(whole).arrayBuffer()), book.inFile, pages)], { type: 'application/pdf' })
      const name = file.saveAs.replace(/\.pdf$/, '')
      await saveFileHere(made, all ? file.saveAs : `${name}, ${pages.length === 1 ? `${pages[0]} ${titles.get(pages[0])}` : countText(pages.length)}.pdf`)
      setState('saved')
    } catch (err) {
      setState('bad')
      if (err?.reason === 'locked') onRefused()
    }
  }
  const upgrade = () => { if (book.printWith === 'Pro') paywall.show('book-locked', { feature: book.title }); else navigate('/pricing') }

  return (
    <>
      <button type="button" className="tbk-back" onClick={onLeave}><ArrowLeft size={20} aria-hidden="true" />Books &amp; Guides</button>
      <h1 className="tbk-title tbk-print-title">{book.title}</h1>
      <p className="tbk-term"><i>Term {book.term}</i>{book.forWhom ? <span className="tbk-muted">{book.forWhom}</span> : null}</p>
      <p className="tbk-muted">
        {countText(book.pages)}, one A4 page each, in black and white. Tap a name to look at the sheet.
        {canPrint ? ' Tick the ones you want, then download them to print.' : ''}
        {book.whole ? null : <b> The first {book.freeTo} are free to look at. The rest come with Pro.</b>}
      </p>
      {canPrint ? null : (
        <p className="tbk-note tbk-ws-plan" role="note">
          <Lock size={16} aria-hidden="true" />Printing comes with {book.printWith}.
          <button type="button" onClick={upgrade}>See the {book.printWith} plan</button>
        </p>
      )}

      <div className="tbk-ws-topics">
        {book.units.map((u) => {
          const pages = u.headings.map(([page]) => page)
          const hidden = u.to - u.from + 1 - pages.length
          const all = pages.length > 0 && pages.every((p) => picked.has(p))
          return (
            <section key={u.n} className="tbk-ws-topic" aria-labelledby={`tbk-ws-${u.n}`}>
              <header>
                <h2 id={`tbk-ws-${u.n}`}>{u.title}</h2>
                {canPrint ? <button type="button" aria-label={`${all ? 'Untick' : 'Tick'} all: ${u.title}`} onClick={() => change(pages, !all)}>{all ? 'Untick all' : 'Tick all'}</button> : null}
              </header>
              {u.headings.map(([page, title]) => (
                <div key={page} className={`tbk-ws-row${picked.has(page) ? ' is-picked' : ''}`}>
                  {canPrint ? <label><input type="checkbox" checked={picked.has(page)} aria-label={`Print sheet ${page}: ${title}`} onChange={(e) => change([page], e.target.checked)} /></label> : null}
                  <button type="button" aria-label={`Look at sheet ${page}: ${title}`} onClick={() => look(page)}><em>{page}</em><span>{title}</span></button>
                </div>
              ))}
              {hidden ? <button type="button" className="tbk-ws-more" onClick={() => paywall.show('book-locked', { feature: book.title })}>{pages.length ? `${hidden} more` : countText(hidden)}<ProTag /></button> : null}
            </section>
          )
        })}
      </div>

      {canPrint ? (
        <>
          <div className="tbk-card tbk-how">
            <h2>How to print them</h2>
            <ul>
              <li>Paper: A4, one side.</li>
              <li>Size: actual size, or 100 %, so that the numbers to trace stay as big as they should be.</li>
              <li>Black ink only. There is no colour on them.</li>
            </ul>
          </div>
          {picked.size ? (
            <div className="tbk-ws-bar" role="region" aria-label="The sheets you ticked">
              <p role="status"><b>{countText(picked.size)}</b>{state === 'saved' ? <span>Saved on your device.</span> : state === 'bad' ? <span>That did not come. Check your connection and try again.</span> : null}</p>
              <button type="button" className="tbk-btn" onClick={() => change([...picked], false)}>Untick all</button>
              <button type="button" className="tbk-btn is-go" aria-busy={state === 'getting' || undefined} onClick={get}>
                <Download size={18} aria-hidden="true" />{state === 'getting' ? 'Getting them…' : state === 'bad' ? 'Try again' : state === 'saved' ? 'Download again' : 'Download'}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  )
}
