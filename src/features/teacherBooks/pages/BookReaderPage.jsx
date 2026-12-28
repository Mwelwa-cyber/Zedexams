import { useCallback, useEffect } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import BookReader from '../components/BookReader'
import BookMissing from '../components/BookMissing'
import { useBook } from '../hooks/useBook'
import { findPath, isCover, isWorkbook, pageFrom, readPath, unitsPath, writePlace } from '../lib/bookCore'
import '../teacherBooks.css'

/**
 * /teacher/notes-guides/:bookId/read?page=N — one book, page by page, on the
 * whole screen. Turning a page replaces the address, so the phone's Back button
 * leaves the book in one step, and a refresh opens on the same page.
 */
export default function BookReaderPage() {
  const { bookId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || ''
  const { status, book, reload } = useBook(bookId)
  const leave = useGoUp(unitsPath(bookId))
  const asked = book ? pageFrom(params.get('page'), book) : 0

  const onFront = useCallback((page) => isWorkbook(book) && isCover(book, page), [book])
  const goTo = useCallback((page) => navigate(readPath(bookId, page), { replace: true }), [navigate, bookId])
  const onPage = useCallback((page) => {
    // Looking at the cover of a workbook does not lose the page the teacher was on.
    if (!onFront(page)) writePlace(uid, bookId, page)
    if (page !== asked) goTo(page)
  }, [uid, bookId, asked, goTo, onFront])
  const onFind = useCallback(() => navigate(findPath(bookId)), [navigate, bookId])

  // Nothing behind the book scrolls while it is open.
  useEffect(() => {
    const { style } = document.documentElement
    const before = style.overflow
    style.overflow = 'hidden'
    return () => { style.overflow = before }
  }, [])

  return (
    <>
      <SeoHelmet title={book?.title || 'Books & Guides'} path={unitsPath(bookId)} noIndex />
      {book ? (
        <BookReader book={book} asked={asked} onPage={onPage} onOpen={goTo} onLeave={leave} onFind={onFind} onRefused={reload} />
      ) : (
        <div className="tbk tbk-read tbk-opening">
          {status === 'loading'
            ? <p role="status"><span className="tbk-spin" />Opening the book…</p>
            : <BookMissing status={status} onRetry={reload} onLeave={leave} />}
        </div>
      )}
    </>
  )
}
