import { useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen, Lock, Printer } from '../../../shared/components/icons'
import { fillScreen, isTouch } from '../lib/fullScreen'
import { firstPageOf, isLocked, lastNumberOf, nameOf, numberOf, printPath, readPath, shortNameOf, unitsPath } from '../lib/bookCore'
import BookPicture from './BookPicture'
import ProTag from './ProTag'

/** One workbook: read it, print it, and see which part of which book it goes with. */
export default function Workbook({ book, place, onLeave }) {
  const navigate = useNavigate()
  const open = (id, page, locked = false) => {
    // Asked for on the tap itself, the only moment a browser allows it.
    if (isTouch() && !locked) fillScreen(true)
    navigate(readPath(id, page))
  }
  // The place kept on this device. The notes at the end are no place to go on from.
  const goOn = place > 1 && numberOf(book, place) ? place : 0
  const pagesOf = (u) => (u.plain ? `${u.to - u.from + 1} pages` : `Pages ${numberOf(book, u.from)} to ${numberOf(book, u.to)}`)

  return (
    <>
      <button type="button" className="tbk-back" onClick={onLeave}><ArrowLeft size={20} aria-hidden="true" />Books &amp; Guides</button>
      <div className="tbk-head">
        <button type="button" className="tbk-head-cover" aria-label="Open the workbook" onClick={() => open(book.id, firstPageOf(book))}>
          <BookPicture bookId={book.id} name="cover" className="is-cover is-workbook" />
        </button>
        <div>
          <h1 className="tbk-title">{book.title}</h1>
          <p className="tbk-term"><i>Term {book.term}</i>{book.forWhom ? <span className="tbk-muted">{book.forWhom}</span> : null}</p>
          <p className="tbk-muted">
            {book.answers.has ? `${lastNumberOf(book)} pages for the learner. When it is open, “With answers” shows the answers.` : 'Notes for the teacher stand at the foot of each page.'}
            {book.whole ? null : <b> The first {book.freeTo} pages are free to read. The rest comes with Pro.</b>}
          </p>
        </div>
      </div>
      <div className="tbk-acts tbk-wb-main">
        <button type="button" className="tbk-btn is-go" onClick={() => open(book.id, firstPageOf(book))}><BookOpen size={18} aria-hidden="true" />Open the workbook</button>
        {goOn ? (
          <button type="button" className="tbk-btn" onClick={() => open(book.id, goOn, isLocked(book, goOn))}>
            {isLocked(book, goOn) ? <Lock size={18} aria-hidden="true" /> : null}Continue on page {numberOf(book, goOn)}
          </button>
        ) : null}
        <button type="button" className="tbk-btn" onClick={() => navigate(printPath(book.id))}><Printer size={18} aria-hidden="true" />Print it on A3 or A4{book.canPrint ? null : <ProTag plan={book.printWith} />}</button>
      </div>
      {book.parent ? (
        <button type="button" className="tbk-parent" onClick={() => navigate(unitsPath(book.parent.id))}>
          <BookPicture bookId={book.parent.id} name="cover" className="is-cover" />
          <span><small>It goes with this book</small><b>{book.parent.title}</b></span>
        </button>
      ) : null}
      <h2 className="tbk-title tbk-inside">What is in it</h2>
      {book.edition ? <p className="tbk-muted">On the screen you read the pages of the {book.edition} print. The other size has other pages.</p> : null}
      <div className="tbk-parts-list">
        {book.units.map((u) => (
          <div key={u.n} className="tbk-part">
            {u.plain ? null : <i style={{ background: book.topics[0].colour || 'var(--zt-sidebar-bg)' }} aria-hidden="true">{u.n}</i>}
            <div>
              <b>{nameOf(u)}</b>
              <span className="tbk-muted">{pagesOf(u)}{isLocked(book, u.from) ? <ProTag /> : null}</span>
              <span className="tbk-part-acts">
                <button type="button" aria-label={`Open ${nameOf(u)}`} onClick={() => open(book.id, u.from, isLocked(book, u.from))}>Open</button>
                {u.inBook ? <button type="button" onClick={() => open(book.parent.id, u.inBook)}>{shortNameOf(u)} in the Learner’s Book</button> : null}
              </span>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
