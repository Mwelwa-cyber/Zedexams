import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import { BookOpen, Lock } from '../../../shared/components/icons'
import { fillScreen, isTouch } from '../lib/fullScreen'
import {
  byClass, classOf, classesOf, freeUnitsText, headingAt, isLocked, isWorkbook, isWorksheets, lastPageOf, nameOf, numberOf, pageFrom, readPath, readPlace, readRecent, shelfOf, unitAt, unitsPath,
} from '../lib/bookCore'
import { useBook, useStanding } from '../hooks/useBook'
import { fetchShelf } from '../services/bookApi'
import { savedBooks } from '../services/savedUnits'
import BookPicture from './BookPicture'
import WorkbookShelf from './WorkbookShelf'
import '../teacherBooks.css'

/** One book or workbook to go on with. `small`: the second and third, under the first. */
function ContinueReading({ bookId, place, small = false }) {
  const { book } = useBook(bookId)
  const navigate = useNavigate()
  if (!book) return null
  const page = pageFrom(String(place), book)
  const unit = unitAt(book, page)
  const last = lastPageOf(book, unit)
  const locked = isLocked(book, page)
  const workbook = isWorkbook(book)
  const shownPage = numberOf(book, page) || page
  const open = () => {
    if (isTouch() && !locked) fillScreen(true)
    navigate(readPath(bookId, page))
  }
  return (
    <button type="button" className={`tbk-continue${small ? ' is-small' : ''}${workbook ? ' is-workbook' : ''}`} onClick={open}>
      <span className="tbk-continue-words">
        <span>{small ? book.title : 'Continue reading'}</span>
        <strong>{nameOf(unit)}</strong>
        <span>{headingAt(book, page) === unit.title ? '' : `${headingAt(book, page)}, `}page {shownPage}</span>
        {locked ? <span>Your place is kept.</span> : null}
        <span className="tbk-progress"><i style={{ width: `${Math.round(((page - unit.from + 1) / (last - unit.from + 1)) * 100)}%` }} /></span>
        <span className="tbk-btn is-go">
          {locked ? <Lock size={18} aria-hidden="true" /> : <BookOpen size={18} aria-hidden="true" />}
          {locked ? 'Upgrade to open it' : `Open page ${shownPage}`}
        </span>
      </span>
      {/* A workbook has no unit pictures: its cover stands there. */}
      <BookPicture bookId={bookId} name={unit.n && !workbook ? `unit-${unit.n}` : 'cover'} className={workbook ? 'is-cover is-workbook' : ''} />
    </button>
  )
}

/**
 * The shelf while it is on its way: grey cards in the shape of a book and its
 * workbooks, so the page does not jump when the books come. A screen reader
 * hears the one line.
 */
function ShelfWaiting() {
  return (
    <div className="tbk tbk-waiting" aria-busy="true">
      <p className="sr-only" role="status">Opening your books…</p>
      <div className="tbk-shelf" aria-hidden="true">
        <div className="tbk-shelf-set">
          <div className="tbk-shelf-book">
            <span className="tbk-pic is-cover tbk-ghost" />
            <span className="tbk-ghost-lines"><i /><i /><i /><i className="is-btn" /></span>
          </div>
        </div>
        <div className="tbk-wb-cards">
          {[0, 1].map((n) => (
            <div key={n} className="tbk-wb-card">
              <span className="tbk-pic is-cover is-workbook tbk-ghost" />
              <span className="tbk-ghost-lines"><i /><i /></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * With no internet, the books saved on this phone, so a teacher can still open
 * them. Nothing shows when nothing is saved.
 */
function SavedOnPhone({ uid }) {
  const navigate = useNavigate()
  const [books, setBooks] = useState([])
  useEffect(() => {
    let live = true
    savedBooks(uid).then((list) => { if (live) setBooks(list) }, () => {})
    return () => { live = false }
  }, [uid])
  if (!books.length) return null
  return (
    <section className="tbk-saved-here" aria-label="Saved on this phone">
      <h2 className="tbk-title">Saved on this phone</h2>
      {books.map((b) => (
        <button key={b.id} type="button" className="tbk-parent" onClick={() => navigate(unitsPath(b.id))}>
          <span><small>{b.units.length === 1 ? '1 unit saved' : `${b.units.length} units saved`}</small><b>{b.title || 'Your book'}</b></span>
        </button>
      ))}
    </section>
  )
}

/**
 * ZedExams' own books, on Books & Guides. `children` is what the page says when
 * there is no book for this account: today, that they are coming soon.
 *
 * A teacher's books stay shut until an admin turns them on (Admin → Settings →
 * Developer → Books open to teachers). While they are off nothing is asked of
 * the server, which refuses a teacher then anyway.
 */
export default function BooksShelf({ children = null }) {
  const { currentUser, isAdmin } = useAuth()
  const { settings, live, loaded } = usePlatformSettings()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const uid = currentUser?.uid || ''
  const on = isAdmin || (live !== false && settings?.featureFlags?.booksForTeachers === true)
  // Until the settings have come, the switch reads as off: wait rather than say "coming soon" for a moment.
  const waiting = !on && loaded === false
  const standing = useStanding()
  const [state, setState] = useState({ status: 'loading', books: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!on) return undefined
    let alive = true
    fetchShelf().then(
      (shelf) => { if (alive) setState({ status: 'ready', ...shelf }) },
      () => { if (alive) setState({ status: 'error', books: [] }) },
    )
    return () => { alive = false }
  }, [on, standing, attempt])

  if (waiting) return <ShelfWaiting />
  // With no internet the switch can read as off; what is saved on this phone still opens.
  if (!on) return live === false && uid ? <>{children}<div className="tbk"><SavedOnPhone uid={uid} /></div></> : children
  if (state.status === 'loading') return <ShelfWaiting />
  if (state.status === 'error') {
    return (
      <div className="tbk tbk-card tbk-missing" role="alert">
        <p><b>Your books did not load. Check your connection.</b></p>
        <button type="button" className="tbk-btn" onClick={() => { setState({ status: 'loading', books: [] }); setAttempt((n) => n + 1) }}>Try again</button>
        {uid ? <SavedOnPhone uid={uid} /> : null}
      </div>
    )
  }
  if (!state.books.length) return children

  // What was opened last on this device, books and workbooks, newest first. A device
  // that kept only places (before the list was kept) goes on with its first book.
  const onShelf = new Set(state.books.map((b) => b.id))
  const recent = readRecent(uid).filter((id) => onShelf.has(id) && readPlace(uid, id))
  const started = (recent.length ? recent : state.books.filter((b) => !isWorkbook(b) && readPlace(uid, b.id)).slice(0, 1).map((b) => b.id))
    .map((id) => ({ id, place: readPlace(uid, id) }))
  // A grade or class picked above the shelf. It is kept in the address, and replaces it (a filter, not a new page).
  const classes = classesOf(state.books)
  const picked = classes.includes(params.get('class')) ? params.get('class') : ''
  const pick = (name) => setParams((before) => {
    const next = new URLSearchParams(before)
    if (name) next.set('class', name); else next.delete('class')
    return next
  }, { replace: true })
  const shelf = shelfOf(picked ? state.books.filter((b) => classOf(b) === picked) : state.books)
  const earlyNote = `Each workbook is the whole book for the term.${shelf.early.some(isWorksheets) ? ' The worksheets are loose pages: choose the ones you need.' : ''}`
  return (
    <div className="tbk">
      {state.forAdminsOnly ? (
        <p className="tbk-note" role="note">Only admins see these books for now. Teachers see that books are coming soon, until Books open to teachers is turned on in Settings.</p>
      ) : null}
      {started.length ? (
        <div className="tbk-recent">
          {started.map((b, i) => <ContinueReading key={b.id} bookId={b.id} place={b.place} small={i > 0} />)}
        </div>
      ) : null}
      <h2 className="tbk-title">Your books</h2>
      {classes.length > 1 ? (
        <div className="tbk-topics tbk-classes" role="group" aria-label="Show the books for">
          <button type="button" aria-pressed={!picked} onClick={() => pick('')}>All</button>
          {classes.map((name) => <button key={name} type="button" aria-pressed={picked === name} onClick={() => pick(name)}>{name}</button>)}
        </div>
      ) : null}
      <div className="tbk-shelf">
        {shelf.books.map(({ book: b, workbooks }) => (
          <div key={b.id} className={`tbk-shelf-set${workbooks.length ? ' has-workbooks' : ''}`}>
            <button type="button" className="tbk-shelf-book" onClick={() => navigate(unitsPath(b.id))}>
              <BookPicture bookId={b.id} name="cover" className="is-cover" />
              <span>
                <b className="tbk-title">{b.title}</b>
                <span className="tbk-muted">
                  {b.about || 'Learner’s Book with answers and notes for the teacher.'} {b.units} units, {b.pages} pages.
                  {b.whole ? '' : ` ${freeUnitsText(b.freeUnits)} ${b.freeUnits === 1 ? 'is' : 'are'} free to read.`}
                </span>
                <span className="tbk-btn is-go">Open the book</span>
              </span>
            </button>
            <WorkbookShelf workbooks={workbooks} title="Workbooks for this book" />
          </div>
        ))}
        <WorkbookShelf workbooks={shelf.others} title="Workbooks" />
        {/* Early childhood, one class at a time: a class's workbook and its worksheets side by side. */}
        {byClass(shelf.early).map(({ name, workbooks }, i) => (
          <WorkbookShelf key={name || 'early'} workbooks={workbooks} title={name ? `Early childhood: ${name}` : 'Early childhood'} note={i === 0 ? earlyNote : ''} ownBooks />
        ))}
        <div className="tbk-soon"><b>More books are coming</b><span>They will sit here.</span></div>
      </div>
    </div>
  )
}
