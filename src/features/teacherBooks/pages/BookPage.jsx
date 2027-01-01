import { useEffect, useRef, useState } from 'react'
import { useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import { ArrowLeft, BookOpen, List, Lock, Search } from '../../../shared/components/icons'
import BookMissing from '../components/BookMissing'
import BookPicture from '../components/BookPicture'
import ProTag from '../components/ProTag'
import Workbook from '../components/Workbook'
import WorkbookPrint from '../components/WorkbookPrint'
import WorkbookShelf from '../components/WorkbookShelf'
import Worksheets from '../components/Worksheets'
import SaveUnits from '../components/SaveUnits'
import { useBook } from '../hooks/useBook'
import { useSavedUnits } from '../hooks/useSavedUnits'
import { fillScreen, isTouch } from '../lib/fullScreen'
import {
  BOOKS_HOME, findPath, freeUnitsText, isLocked, isUnitLocked, isWorkbook, isWorksheets, nameOf, pageFrom, readPath, readPlace, searchIdeas, unitAt, unitsPath,
} from '../lib/bookCore'
import '../teacherBooks.css'

/**
 * /teacher/notes-guides/:bookId — the book's units, topic by topic, or a workbook.
 * `?print=` on a workbook is its printing screen: `paper` until a size is chosen, then `a3` or `a4`.
 */
export default function BookPage() {
  const { bookId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const { status, book, reload } = useBook(bookId)
  const units = useSavedUnits(book)
  const back = useGoUp(BOOKS_HOME)
  const backToWorkbook = useGoUp(unitsPath(bookId))
  const [place] = useState(() => readPlace(currentUser?.uid || '', bookId))
  const [topic, setTopic] = useState(null)
  const root = useRef(null)
  const tabs = useRef(null)

  // Coming back from the reader (not on opening the book), the unit that was open is in view.
  const cameBack = useNavigationType() !== 'PUSH'
  const placed = useRef(false)
  useEffect(() => {
    if (!book || placed.current) return
    placed.current = true
    if (cameBack && place) root.current.querySelector('[data-here]')?.scrollIntoView?.({ block: 'center' })
  }, [book, place, cameBack])

  // The topic on the screen is the one marked in the row above.
  useEffect(() => {
    if (!book || isWorkbook(book)) return undefined
    const mark = () => {
      const line = (tabs.current?.getBoundingClientRect().bottom || 0) + 24
      const sections = [...root.current.querySelectorAll('[data-topic]')]
      const on = sections.filter((s) => s.getBoundingClientRect().top <= line).pop() || sections[0]
      setTopic(on ? Number(on.dataset.topic) : null)
    }
    mark()
    window.addEventListener('scroll', mark, { passive: true })
    return () => window.removeEventListener('scroll', mark)
  }, [book])

  if (!book) {
    return (
      <div className="tbk">
        <SeoHelmet title="Books & Guides" path={unitsPath(bookId)} noIndex />
        {status === 'loading'
          ? <p className="tbk-muted" aria-busy="true">Opening the book…</p>
          : <BookMissing status={status} onRetry={reload} onLeave={back} />}
      </div>
    )
  }

  if (isWorksheets(book)) {
    return (
      <div className="tbk tbk-book" ref={root}>
        <SeoHelmet title={book.title} path={unitsPath(bookId)} noIndex />
        <Worksheets book={book} onLeave={back} onRefused={reload} />
      </div>
    )
  }

  if (isWorkbook(book)) {
    return (
      <div className="tbk tbk-book" ref={root}>
        <SeoHelmet title={book.title} path={unitsPath(bookId)} noIndex />
        {params.has('print')
          ? <WorkbookPrint book={book} paper={params.get('print')} onLeave={backToWorkbook} onRefused={reload} />
          : <Workbook book={book} place={place ? pageFrom(String(place), book) : 0} onLeave={back} />}
      </div>
    )
  }

  const open = (page) => {
    // Asked for on the tap itself, the only moment a browser allows it.
    if (isTouch() && !isLocked(book, page)) fillScreen(true)
    navigate(readPath(book.id, page))
  }
  const here = place ? pageFrom(String(place), book) : 0
  const hereUnit = here ? unitAt(book, here).n : -1
  const calm = document.body.dataset.a11yMotion === 'reduced' || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  const goTopic = (n) => root.current.querySelector(`[data-topic="${n}"]`)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' })
  const freeText = freeUnitsText(book.freeUnits)
  const start = (
    <button type="button" className="tbk-btn is-go" onClick={() => open(here || 1)}>
      {here && isLocked(book, here) ? <Lock size={18} aria-hidden="true" /> : <BookOpen size={18} aria-hidden="true" />}
      {here ? `Continue on page ${here}` : 'Start reading'}
    </button>
  )

  return (
    <div className="tbk tbk-book" ref={root}>
      <SeoHelmet title={book.title} path={unitsPath(bookId)} noIndex />
      <button type="button" className="tbk-back" onClick={back}><ArrowLeft size={20} aria-hidden="true" />Books &amp; Guides</button>
      <div className="tbk-head">
        <button type="button" className="tbk-head-cover" aria-label="Open the front cover" onClick={() => open(1)}>
          <BookPicture bookId={book.id} name="cover" className="is-cover" />
        </button>
        <div>
          <h1 className="tbk-title">{book.title}</h1>
          <p className="tbk-muted">
            {book.about || 'Learner’s Book with answers and notes for the teacher.'} {book.units.length} units in {book.topics.length} topics.
            {book.whole ? null : <b> {freeText} {book.freeUnits === 1 ? 'is' : 'are'} free to read. The other {book.units.length - book.freeUnits} come with Pro.</b>}
          </p>
          <div className="tbk-acts is-beside">
            {start}
            <button type="button" className="tbk-btn" onClick={() => open(2)}><List size={18} aria-hidden="true" />Contents pages</button>
          </div>
        </div>
      </div>
      <div className="tbk-acts is-below">{start}</div>
      <button type="button" className="tbk-find" onClick={() => navigate(findPath(book.id))}>
        <Search size={20} aria-hidden="true" />{searchIdeas(book)[0] ? `Search the book, for example “${searchIdeas(book)[0]}”` : 'Search the book'}
      </button>


      {book.offline ? <p className="tbk-note" role="note">There is no internet, so only the units saved on this phone open.</p> : null}

      <WorkbookShelf workbooks={book.workbooks || []} title="Workbooks for this book" />
      <SaveUnits book={book} units={units} />

      <div className="tbk-topics" role="group" aria-label="Topics" ref={tabs}>
        {book.topics.map((t) => (
          <button key={t.n} type="button" aria-pressed={t.n === topic} onClick={() => goTopic(t.n)}>Topic {t.n}</button>
        ))}
      </div>
      {book.topics.map((t) => (
        <section key={t.n} className="tbk-topic" data-topic={t.n} aria-labelledby={`tbk-topic-${t.n}`}>
          <h2 className="tbk-title" id={`tbk-topic-${t.n}`}><i style={{ background: t.colour }}>Topic {t.n}</i>{t.title}</h2>
          <div className="tbk-units">
            {book.units.filter((u) => u.topic === t.n).map((u) => {
              const locked = isUnitLocked(book, u)
              const isHere = u.n === hereUnit
              return (
                <button
                  key={u.n} type="button" className={`tbk-unit${locked ? ' is-locked' : ''}`} data-here={isHere || undefined}
                  aria-label={`${nameOf(u)}${locked ? ', comes with Pro' : ''}${isHere ? `, your place is page ${here}` : ''}`}
                  onClick={() => open(isHere ? here : u.from)}
                >
                  <span className="tbk-unit-pic">
                    <BookPicture bookId={book.id} name={`unit-${u.n}`} />
                    <span className="tbk-unit-n" style={{ background: t.colour }}>{u.n}</span>
                    {isHere ? <span className="tbk-unit-here">Page {here}</span> : null}
                  </span>
                  <span className="tbk-unit-words">
                    {/* "1 000" stays on one line. */}
                    <b>{u.title.replace(/(\d) (?=\d)/g, '$1\u00a0')}</b>
                    <small>{u.to - u.from + 1} pages, with test and answers</small>
                    {book.whole ? null : locked ? <ProTag /> : <span className="tbk-tag is-free">Free</span>}
                    {units.saved.includes(u.n) ? <span className="tbk-tag">Saved on this phone</span> : book.offline ? <span className="tbk-tag">Needs internet</span> : null}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
