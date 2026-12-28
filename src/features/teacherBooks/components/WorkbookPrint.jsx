import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { paywall } from '../../../engines/payment-engine/paywall'
import { saveFileHere } from '../../../utils/saveBlob'
import { ArrowLeft, Check, Download, Lock } from '../../../shared/components/icons'
import { printPath } from '../lib/bookCore'
import { fetchFile } from '../services/bookApi'

const sheets = (count, paper) => `${count} ${count === 1 ? 'sheet' : 'sheets'} of ${paper.toUpperCase()}`

/** A sheet, and the book it folds into. */
function Fold({ paper }) {
  const w = paper === 'a3' ? 64 : 46
  const h = paper === 'a3' ? 45 : 33
  const y = (48 - h) / 2
  const at = (64 - w) / 2
  const book = 94 + (32 - w / 2) / 2
  return (
    <svg className="tbk-fold-pic" viewBox="0 0 132 50" width="132" height="50" aria-hidden="true">
      <g fill="#fff" stroke="currentColor" strokeWidth="1.8">
        <rect x={at + 1} y={y} width={w - 2} height={h} rx="3" />
        <path d={`M32 ${y + 3}V${y + h - 3}`} strokeWidth="1.4" strokeDasharray="3 3" />
        <path d="M72 24h12M79 19l5 5-5 5" fill="none" />
        <rect x={book + 3} y={y + 2} width={w / 2} height={h} rx="2" />
        <rect x={book} y={y} width={w / 2} height={h} rx="2" />
      </g>
    </svg>
  )
}

/**
 * Printing a workbook. A teacher whose plan prints nothing is told so first, and
 * is not asked about paper. For the others the paper is chosen first, every time, because the two
 * sizes are two editions with different pages: nothing can be downloaded before
 * that, and what follows is of that one size, each workbook with its own cover.
 *
 * The file is fetched from the server and saved from here (saveFileHere). It
 * never goes the way of saveBlob on a phone's browser, which would put a paid
 * file behind a Storage link for a while.
 */
export default function WorkbookPrint({ book, paper, onLeave, onRefused }) {
  const navigate = useNavigate()
  const [files, setFiles] = useState({}) // id → 'getting' | 'saved' | 'bad'
  const size = book.prints.find((p) => p.paper === paper) || null
  const name = paper.toUpperCase()
  const other = book.prints.find((p) => p.paper !== paper)
  const mark = (id, state) => setFiles((all) => ({ ...all, [id]: state }))

  const get = async (file) => {
    if (files[file.id] === 'getting') return
    mark(file.id, 'getting')
    try {
      await saveFileHere(await fetchFile(book.id, file.id), file.saveAs)
      mark(file.id, 'saved')
    } catch (err) {
      mark(file.id, 'bad')
      if (err?.reason === 'locked') onRefused()
    }
  }
  const upgrade = (plan) => { if (plan === 'Pro') paywall.show('book-locked', { feature: book.title }); else navigate('/pricing') }

  const button = (file, words, about, main = false) => {
    const state = files[file.id]
    return (
      <button
        type="button" className={`tbk-btn${main ? ' is-go' : ''}`} aria-label={`${state === 'saved' ? 'Saved. Download again' : 'Download'}: ${about}`}
        aria-busy={state === 'getting' || undefined} onClick={() => get(file)}
      >
        {state === 'saved' ? <Check size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
        {state === 'getting' ? 'Getting it…' : state === 'bad' ? 'Try again' : words}
      </button>
    )
  }
  const locked = (plan, about) => (
    <button type="button" className="tbk-btn" aria-label={`${about}: comes with ${plan}`} onClick={() => upgrade(plan)}>
      <Lock size={16} aria-hidden="true" />Comes with {plan}
    </button>
  )
  const bad = Object.values(files).includes('bad')
  const top = (
    <>
      <button type="button" className="tbk-back" onClick={onLeave}><ArrowLeft size={20} aria-hidden="true" />{book.short}</button>
      <h1 className="tbk-title tbk-print-title">Print the workbook</h1>
      <p className="tbk-muted">{book.title}, Term {book.term}{book.forWhom ? `, ${book.forWhom}` : ''}</p>
    </>
  )

  if (!book.canPrint) {
    return (
      <>
        {top}
        <div className="tbk-card tbk-how tbk-no-print">
          <h2><Lock size={18} aria-hidden="true" />Printing comes with {book.printWith}</h2>
          <p>
            With {book.printWith} you download every workbook with its cover{book.answers.has ? ', and the teacher’s copy with the answers' : ''}. You choose the paper: A3 folds into an A4 book, and A4 folds into an A5 book.
          </p>
          {book.whole ? <p>On your plan you read every page here{book.answers.open ? ', with the answers' : ''}.</p> : null}
          <div className="tbk-acts">
            <button type="button" className="tbk-btn is-go" onClick={() => upgrade(book.printWith)}>See the {book.printWith} plan</button>
            <button type="button" className="tbk-btn" onClick={onLeave}>Go back</button>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      {top}
      <h2 className="tbk-ask" id="tbk-paper">Which paper will you print on?</h2>
      <div className="tbk-papers" role="group" aria-labelledby="tbk-paper">
        {book.prints.map((p) => (
          <button key={p.paper} type="button" className="tbk-paper" aria-pressed={p.paper === paper} onClick={() => navigate(printPath(book.id, p.paper), { replace: true })}>
            <Fold paper={p.paper} />
            <b>{p.paper.toUpperCase()} paper</b>
            <span>Folds into an {p.folds} book</span>
            <small>{p.paper === 'a3' ? 'Bigger' : 'Smaller'} pages, {p.books.length === 1 ? '1 workbook' : `${p.books.length} workbooks`}</small>
            {p.paper === paper ? <i aria-hidden="true"><Check size={16} /></i> : null}
          </button>
        ))}
      </div>
      {other ? (
        <p className="tbk-note" role="note">
          {size ? `You chose ${name}. The ${other.paper.toUpperCase()} book has different pages, so give the whole class the ${name} one.` : 'The two books have different pages. Give the whole class the same one.'}
        </p>
      ) : null}

      {size ? (
        <>
          <h2 className="tbk-ask">{size.books.length === 1 ? 'Your workbook' : 'Your workbooks'} for {name}</h2>
          <div className="tbk-prints">
            {size.books.map((b) => {
              const called = size.books.length === 1 ? 'The workbook' : `Workbook ${b.n}`
              const about = `${called}, ${name}, pages ${b.from} to ${b.to}`
              return (
                <div key={b.id} className="tbk-print">
                  <p><b>{called}</b><span>{b.title}</span></p>
                  <p className="tbk-muted">Pages {b.from} to {b.to}, {sheets(b.sheets, paper)}. {b.cover ? 'The cover is 1 more sheet.' : 'The cover is the first sheet.'}</p>
                  <div className="tbk-acts">
                    {b.open ? (
                      <>
                        {button(b, b.cover ? 'Pages' : 'Pages and cover', about, true)}
                        {b.cover ? button(b.cover, size.books.length === 1 ? 'Cover' : `Cover ${b.n}`, `the cover of ${about}`) : null}
                      </>
                    ) : locked(b.comesWith, about)}
                  </div>
                </div>
              )
            })}
            {size.answers ? (
              <div className="tbk-print">
                <p><b>Teacher’s copy, with the answers</b></p>
                <p className="tbk-muted">The same pages as the {name} workbooks, one after another. For you only.</p>
                <div className="tbk-acts">
                  {size.answers.open ? button(size.answers, 'Teacher’s copy', `the teacher’s copy with the answers, ${name}`) : locked(size.answers.comesWith, `The teacher’s copy, ${name}`)}
                </div>
              </div>
            ) : null}
          </div>
          <p className="tbk-print-bad" role="status">{bad ? 'That file did not come. Check your connection and tap it again.' : ''}</p>
          <div className="tbk-card tbk-how">
            <h2>How to print it</h2>
            <ul>
              <li>Paper: {name}, both sides, flip on the <b>short</b> edge.</li>
              <li>Size: actual size, or 100 %.</li>
              <li>The printer’s own booklet setting: off. The pages are already in order.</li>
              <li>Cover: thin card if you have it{size.books.some((b) => b.cover) ? ', one side only' : ''}.</li>
              <li>Fold once in the middle and staple in the fold.</li>
              {book.middle ? <li>The middle sheet is for you: lift it out before the child gets the book.</li> : null}
              {book.cards ? <li>The last page before the back cover has cards to cut out. Cut along the cards and leave the page in: it is one sheet with the first pages.</li> : null}
            </ul>
            <p className="tbk-muted">Print one workbook first, as a test.</p>
          </div>
        </>
      ) : null}
    </>
  )
}
