import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useGoBack } from '../../../shared/hooks/useGoBack'
import { ArrowLeft } from '../../../shared/components/icons'
import BookMissing from '../components/BookMissing'
import BookPicture from '../components/BookPicture'
import ProTag from '../components/ProTag'
import { useBook } from '../hooks/useBook'
import { findPath, freeUnitsText, isUnitLocked, nameOf, readPath, searchIdeas, unitAt, unitsPath } from '../lib/bookCore'
import { fetchSearch } from '../services/bookApi'
import '../teacherBooks.css'

const WAIT_MS = 350
const STEP = 20

/** The server sends a line in pieces, each marked as found or not. */
const Marked = ({ parts }) => (parts || []).map(([text, found], i) => (found ? <mark key={i}>{text}</mark> : <span key={i}>{text}</span>))

/** Long enough to look for: two letters, or one sign such as ≡. */
const enough = (words) => words.length >= 2 || /\p{Sm}/u.test(words)

/**
 * /teacher/notes-guides/:bookId/find?q=… — search inside one book. The server
 * looks, and only in the units this reader may open: the words of a locked page
 * never reach the phone.
 */
export default function BookSearchPage() {
  const { bookId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const back = useGoBack(unitsPath(bookId))
  const { status, book, reload } = useBook(bookId)
  const [typed, setTyped] = useState(() => params.get('q') || '')
  const [found, setFound] = useState({ words: '', status: 'idle', answer: null })
  const [shown, setShown] = useState(STEP)
  const [attempt, setAttempt] = useState(0)
  const input = useRef(null)
  const words = typed.trim().slice(0, 80)

  useEffect(() => { input.current?.focus() }, [])

  useEffect(() => {
    if (!enough(words)) { setFound({ words: '', status: 'idle', answer: null }); return undefined }
    const stop = new AbortController()
    setFound((f) => ({ ...f, status: 'looking' }))
    const timer = setTimeout(() => {
      fetchSearch(bookId, words, stop.signal).then(
        (answer) => {
          setFound({ words, status: 'ready', answer })
          setShown(STEP)
          // Kept in the address, so Back from a page returns to these results.
          navigate(findPath(bookId, words), { replace: true })
        },
        (err) => { if (!stop.signal.aborted) setFound({ words, status: err?.status === 429 ? 'busy' : 'error', answer: null }) },
      )
    }, WAIT_MS)
    return () => { clearTimeout(timer); stop.abort() }
  }, [bookId, words, attempt, navigate])

  const { answer } = found
  const open = (page) => navigate(readPath(bookId, page))

  let results
  if (!book) {
    results = status === 'loading' ? <p className="tbk-muted" role="status">Opening the book…</p> : <BookMissing status={status} onRetry={reload} onLeave={back} />
  } else if (!enough(words)) {
    results = (
      <>
        <p>Type a word and tap a page to open it.</p>
        {/* Ideas from this book's own units, so they fit whatever the book is about. */}
        <div className="tbk-acts">{searchIdeas(book).map((t) => <button key={t} type="button" className="tbk-btn" onClick={() => setTyped(t)}>{t}</button>)}</div>
      </>
    )
  } else if (found.status === 'error' || found.status === 'busy') {
    results = (
      <div role="alert">
        <p>{found.status === 'busy' ? 'That was a lot of searching. Wait a minute, then try again.' : 'The search did not load. Check your connection.'}</p>
        <div className="tbk-acts"><button type="button" className="tbk-btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>
      </div>
    )
  } else if (!answer) {
    results = <p className="tbk-muted" role="status">Looking…</p>
  } else {
    const { units, hits, total, split } = answer
    const free = freeUnitsText(book.freeUnits)
    const summary = total
      ? `${total} ${total === 1 ? 'page has' : 'pages have'} ${split ? 'all of these words' : `“${found.words}”`}.${book.whole ? '' : ` The search looks only in ${free}, which you can open.`}`
      : book.whole
        ? `No page has “${found.words}”. Check the spelling, or try a shorter word.`
        : `No page in ${free} has “${found.words}”. The other units come with Pro.`
    results = (
      <div aria-busy={found.status === 'looking' || undefined}>
        {units.slice(0, 3).map(({ n, title }) => {
          const unit = book.units.find((u) => u.n === n)
          return (
            <button key={n} type="button" className="tbk-hit is-unit" onClick={() => open(unit.from)}>
              <BookPicture bookId={bookId} name={`unit-${n}`} />
              <span><strong>Unit {n}: <Marked parts={title} /></strong><span>The whole unit, from page {unit.from}</span>{isUnitLocked(book, unit) ? <ProTag /> : null}</span>
            </button>
          )
        })}
        <p className="tbk-found" role="status">{summary}</p>
        {hits.slice(0, shown).map((h) => (
          <button key={h.page} type="button" className="tbk-hit" onClick={() => open(h.page)}>
            <span className="tbk-hit-page">page<b>{h.page}</b></span>
            <span><strong><Marked parts={h.heading} /></strong><span><Marked parts={h.words} /></span><small>{nameOf(unitAt(book, h.page))}</small></span>
          </button>
        ))}
        {hits.length > shown ? <div className="tbk-acts"><button type="button" className="tbk-btn" onClick={() => setShown((n) => n + 40)}>Show more pages</button></div> : null}
      </div>
    )
  }

  return (
    <div className="tbk tbk-search">
      <SeoHelmet title="Search the book" path={unitsPath(bookId)} noIndex />
      <header className="tbk-search-bar">
        <form onSubmit={(e) => { e.preventDefault(); input.current.blur() }}>
          <button type="button" className="tbk-icon" aria-label="Close search" onClick={back}><ArrowLeft size={22} aria-hidden="true" /></button>
          <input
            ref={input} type="search" autoComplete="off" enterKeyHint="search" maxLength={80}
            placeholder="Search the book" aria-label="Search the book" value={typed} onChange={(e) => setTyped(e.target.value)}
          />
        </form>
      </header>
      <main className="tbk-results">{results}</main>
    </div>
  )
}
