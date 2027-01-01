import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowLeft, ChevronLeft, ChevronRight, Lock, Maximize2, Minimize2, RotateCw, Search, ZoomIn, ZoomOut,
} from '../../../shared/components/icons'
import {
  besideOf, boxFor, headingAt, isCover, isUnitLocked, isWorkbook, isWorksheets, kindName, lastNumberOf, lastOpenOf, lastPageOf, nameOf, pagesText, pagesToLoad,
  partAt, sheetsOf, shortNameOf, startOf, unitAt,
} from '../lib/bookCore'
import { createPageStore } from '../lib/pageStore'
import { createPageTurner } from '../lib/pageTurner'
import { canFillScreen, fillScreen, isTouch } from '../lib/fullScreen'
import { fetchCover, fetchPage } from '../services/bookApi'
import { savedPage } from '../services/savedUnits'
import { useAuth } from '../../../contexts/AuthContext'
import { paywall } from '../../../engines/payment-engine/paywall'
import BookContents from './BookContents'
import BookLock from './BookLock'
import BookPicture from './BookPicture'

const HINT_KEY = 'zedexams:book-hint'
const hintSeen = () => { try { return localStorage.getItem(HINT_KEY) === '1' } catch { return true } }
const markHintSeen = () => { try { localStorage.setItem(HINT_KEY, '1') } catch { /* shown again next time */ } }
const wantsCalm = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) || document.body.dataset.a11yMotion === 'reduced'
// The server's word that a page is not this reader's is asked about once in this long.
const REFUSED_AGAIN_MS = 20000

/** One page: the picture twice, its body and its blue foot, so a tall phone can part them. */
function Page({ book, page, store, onAgain }) {
  const shown = useSyncExternalStore(store.subscribe, () => store.get(page))
  const ready = shown !== 'loading' && shown !== 'bad'
  const style = ready ? { backgroundImage: `url("${shown}")` } : undefined
  const cover = isCover(book, page)
  const name = pagesText(book, [page])
  return (
    <div className={`tbk-page${cover ? isWorkbook(book) ? ' is-front' : ' is-cover' : ''}`} data-page={page} role="img" aria-label={`${name}: ${headingAt(book, page)}`}>
      <i style={style} />
      <i style={style} />
      {ready ? null : (
        <div className="tbk-wait">
          {shown === 'bad' ? (
            <>
              <span>{name} did not load. Check your connection.</span>
              <button type="button" className="tbk-btn" onClick={onAgain}><RotateCw size={18} aria-hidden="true" />Try again</button>
            </>
          ) : <><span className="tbk-spin" /><b>Loading…</b><span>{name}</span></>}
        </div>
      )}
    </div>
  )
}

function UnitEnd({ book, unit, next, onOpen, onLeave }) {
  const workbook = isWorkbook(book)
  return (
    <div className="tbk-end">
      <h2>{unit.n ? `That is the end of ${shortNameOf(unit)}` : 'Ready to start?'}</h2>
      {next ? (
        <>
          {workbook ? null : <BookPicture bookId={book.id} name={`unit-${next.n}`} />}
          <span>Next is {nameOf(next)}</span>
          <button type="button" className="tbk-btn is-go" onClick={() => onOpen(next.from)}>Open {shortNameOf(next)}</button>
        </>
      ) : <span>{workbook ? `It is the end of the ${kindName(book)}.` : 'It is the last unit in the book.'}</span>}
      <button type="button" className="tbk-btn" onClick={onLeave}>{workbook ? isWorksheets(book) ? 'All the worksheets' : 'About this workbook' : 'All units'}</button>
    </div>
  )
}

/**
 * The reading screen. React draws the bars and one unit's sheets;
 * lib/pageTurner.js turns them and owns their size; lib/pageStore.js brings the
 * pictures.
 *
 * @param {object} p
 * @param {object} p.book     contents, as the server gave them to this reader
 * @param {number} p.asked    the page to open on, from the address
 * @param {(page: number) => void} p.onPage  the reader is on this page now
 * @param {(page: number) => void} p.onOpen  open a page of another unit
 * @param {() => void} p.onLeave back to the units
 * @param {() => void} p.onFind  open the search
 * @param {() => void} p.onRefused the server refused a page: what the reader may open has changed
 */
export default function BookReader({ book, asked, onPage, onOpen, onLeave, onFind, onRefused }) {
  const uid = useAuth().currentUser?.uid || ''
  const screen = useRef(null)
  const strip = useRef(null)
  const slider = useRef(null)
  const turner = useRef(null)
  const here = useRef(asked) // the page the reader is on
  const goal = useRef(0) // the first page behind the lock the reader stands at: opened once it is paid for
  const refusedAt = useRef(0)

  const [box, setBox] = useState(null)
  const [at, setAt] = useState(0)
  const [page, setPage] = useState(asked)
  const [sliding, setSliding] = useState(null)
  const [contents, setContents] = useState(false)
  const [hint, setHint] = useState(() => !hintSeen())
  const [said, setSaid] = useState('')
  const [filled, setFilled] = useState(false)
  const [withAnswers, setWithAnswers] = useState(false)
  const touch = useMemo(isTouch, [])

  const unitN = unitAt(book, asked).n
  const unit = useMemo(() => unitAt(book, asked), [book, unitN]) // eslint-disable-line react-hooks/exhaustive-deps -- the unit, not the page
  const workbook = isWorkbook(book)
  const next = besideOf(book, unit, 1)
  const shut = isUnitLocked(book, unit)
  const mode = box?.mode
  const sheets = useMemo(() => (mode ? sheetsOf(book, unit, mode) : []), [book, unit, mode])

  // What the turner and the store call always sees the latest of these.
  const live = useRef({})
  live.current = { sheets, onPage, onRefused, busy: contents || (hint && !shut) }

  // With the answers it is another set of pictures of the same pages.
  const answers = withAnswers && Boolean(book.answers?.open)
  const [store, setStore] = useState(null)
  useEffect(() => {
    const made = createPageStore({
      load: async (n, signal) => {
        if (workbook && isCover(book, n)) return fetchCover(book.id, signal)
        // A page saved on this phone opens from there: no data, and it works with none.
        const saved = workbook || answers ? null : await savedPage(uid, book.id, n)
        return saved || fetchPage(book.id, n, signal, answers)
      },
      onRefused: () => {
        if (Date.now() - refusedAt.current < REFUSED_AGAIN_MS) return
        refusedAt.current = Date.now()
        live.current.onRefused()
      },
    })
    setStore(made)
    return () => made.close()
  }, [book.id, answers]) // eslint-disable-line react-hooks/exhaustive-deps -- a book is a workbook or not for good

  // ── The size of the screen ──
  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth: W, clientHeight: H } = screen.current
      setBox((b) => (b && b.W === W && b.H === H ? b : boxFor(W, H)))
    }
    measure()
    let timer = 0
    const later = () => { clearTimeout(timer); timer = setTimeout(measure, 120) }
    window.addEventListener('resize', later)
    return () => { clearTimeout(timer); window.removeEventListener('resize', later) }
  }, [])

  // Before the effect that shows the sheets, and in the same phase.
  useLayoutEffect(() => {
    if (!store) return undefined
    const made = createPageTurner({
      screen: screen.current,
      strip: strip.current,
      calm: wantsCalm(),
      touch,
      onSay: setSaid,
      isBusy: () => live.current.busy,
      onRest: (i, n) => {
        setAt(i)
        setPage(n)
        setSliding(null)
        if (n !== null) {
          here.current = n
          live.current.onPage(n)
          store.want(pagesToLoad(live.current.sheets, i))
        }
      },
    })
    turner.current = made
    return () => { turner.current = null; made.destroy() }
  }, [store, touch])

  // New sheets: another unit, a turned phone, or what may be read has changed.
  const shownUnit = useRef(null)
  useLayoutEffect(() => {
    if (!box || !store || !turner.current) return
    const sameUnit = shownUnit.current === unit.n
    shownUnit.current = unit.n
    if (!sameUnit) here.current = asked
    turner.current.show({ book, box, sheets, isFront: startOf(book, unit) <= 1, page: here.current })
    // A workbook's menu holds the button for the answers, so it stays a little longer.
    if (!sameUnit) turner.current.wake(workbook ? 6000 : 3500)
    // `asked` is only where a unit opens: later it follows the reader.
  }, [book, box, store, sheets, unit]) // eslint-disable-line react-hooks/exhaustive-deps

  // Paid while standing at the lock after Unit 2: go on into Unit 3.
  const atEnd = !shut && sheets.length > 0 && at >= sheets.length
  // A workbook's free pages can end inside a unit.
  const cut = lastOpenOf(book, unit) < lastPageOf(book, unit)
  const lockedNext = cut || Boolean(next && isUnitLocked(book, next))
  const lockedFrom = cut ? book.freeTo + 1 : next?.from || 0
  useEffect(() => {
    if (!book.whole) { goal.current = atEnd && lockedNext ? lockedFrom : 0; return }
    const to = goal.current
    goal.current = 0
    if (!to) return
    if (unitAt(book, to).n === unit.n) turner.current?.jumpTo(to)
    else onOpen(to)
  }, [book, unit, atEnd, lockedNext, lockedFrom, onOpen])

  const open = useCallback((to) => {
    setContents(false)
    if (unitAt(book, to).n === unit.n && !shut) turner.current?.jumpTo(to, true)
    else onOpen(to)
  }, [book, unit, shut, onOpen])

  const step = (dir) => turner.current?.step(dir)
  const zoom = (k) => turner.current?.zoomBy(k)
  const stay = () => turner.current?.wake(6000)
  const showAnswers = () => {
    stay()
    if (book.answers.open) setWithAnswers(true)
    else paywall.show('book-locked', { feature: book.title })
  }
  const closeContents = useCallback(() => { setContents(false); turner.current?.wake(2500) }, [])
  const closeHint = () => { markHintSeen(); setHint(false); live.current.busy = false; turner.current?.wake(1500); strip.current.focus({ preventScroll: true }) }

  useEffect(() => {
    if (!said) return undefined
    const timer = setTimeout(() => setSaid(''), 2200)
    return () => clearTimeout(timer)
  }, [said])

  // The slider turns to its page when it is let go, not at every page it passes.
  useEffect(() => {
    const el = slider.current
    if (!el) return undefined
    const letGo = () => { const to = Number(el.value); setSliding(null); if (to !== here.current) turner.current?.jumpTo(to) }
    el.addEventListener('change', letGo)
    return () => el.removeEventListener('change', letGo)
  }, [shut])

  useEffect(() => {
    strip.current.focus({ preventScroll: true })
    const onFill = () => setFilled(Boolean(document.fullscreenElement))
    const noMenu = (e) => e.preventDefault()
    const el = screen.current
    onFill()
    document.addEventListener('fullscreenchange', onFill)
    el.addEventListener('contextmenu', noMenu)
    return () => {
      document.removeEventListener('fullscreenchange', onFill)
      el.removeEventListener('contextmenu', noMenu)
      fillScreen(false)
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      // A pop-up over the book (the payment screen, the contents) has the keys.
      if (contents || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (document.activeElement?.closest?.('[aria-modal="true"]') || document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'Escape') { onLeave(); return }
      if (e.key === 'Tab') turner.current?.wake(6000)
      if (e.target === slider.current) return
      const onStrip = e.target === strip.current
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && onStrip)) { e.preventDefault(); turner.current?.step(1) }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); turner.current?.step(-1) }
      if (e.key === '+' || e.key === '=') turner.current?.zoomBy(1.4)
      if (e.key === '-') turner.current?.zoomBy(1 / 1.4)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [contents, onLeave])

  // A page, or null at the lock and at the end. The cover of a workbook is page 0.
  const shown = sliding ?? (shut ? null : page)
  const pair = shown === null ? null : sheets.find((s) => s.includes(shown))
  const onFront = workbook && shown !== null && isCover(book, shown)
  const part = workbook ? '' : partAt(unit, shown)
  const again = () => store.want(pagesToLoad(sheets, at))
  const label = shown !== null ? headingAt(book, shown) : shut ? 'Comes with Pro' : 'End of the unit'

  return (
    <section
      ref={screen} className="tbk tbk-read" aria-label="Reading the book"
      data-mode={mode || 'one'} data-shut={shut || undefined} data-end={atEnd || undefined}
    >
      <div className="tbk-strip" ref={strip} tabIndex={0} aria-label="Pages">
        {store ? sheets.map((pages) => (
          <div className="tbk-sheet" key={`${unit.n}-${mode}-${pages[0]}`}>
            <div className="tbk-pair">
              {/* A shut workbook lies on the right, with nothing beside it, and opens to the left. */}
              {mode === 'two' && workbook && isCover(book, pages[0]) ? <div className="tbk-page is-none" data-like={pages[0]} /> : null}
              {pages.map((n) => <Page key={n} book={book} page={n} store={store} onAgain={again} />)}
              {mode === 'two' && pages.length === 1 && !(workbook && isCover(book, pages[0])) ? <div className="tbk-page" data-like={pages[0]} /> : null}
            </div>
          </div>
        )) : null}
        {/* After the last sheet: the way on, or the lock. */}
        <div className="tbk-sheet" key={`${unit.n}-after`}>
          {shut || lockedNext
            ? <BookLock book={book} unit={shut || cut ? unit : next} onLeave={onLeave} />
            : <UnitEnd book={book} unit={unit} next={next} onOpen={open} onLeave={onLeave} />}
        </div>
      </div>

      <button type="button" className="tbk-edge is-left" aria-label="Page before" disabled={shut || at <= 0} onClick={() => step(-1)}><ChevronLeft size={26} aria-hidden="true" /></button>
      <button type="button" className="tbk-edge is-right" aria-label="Next page" disabled={shut || at >= sheets.length} onClick={() => step(1)}><ChevronRight size={26} aria-hidden="true" /></button>

      <div className="tbk-bar is-head" data-bar onPointerDown={stay}>
        <button type="button" className="tbk-icon" aria-label={workbook ? `Back to the ${kindName(book)}` : 'Back to all units'} onClick={onLeave}><ArrowLeft size={22} aria-hidden="true" /></button>
        <div className="tbk-bar-name"><b>{onFront ? book.title : nameOf(unit)}</b><small>{label}</small></div>
        {workbook ? null : <button type="button" className="tbk-icon" aria-label="Search the book" onClick={onFind}><Search size={22} aria-hidden="true" /></button>}
        {canFillScreen() ? (
          <button type="button" className="tbk-icon" aria-label={filled ? 'Leave full screen' : 'Full screen'} onClick={() => fillScreen(!filled)}>
            {filled ? <Minimize2 size={22} aria-hidden="true" /> : <Maximize2 size={22} aria-hidden="true" />}
          </button>
        ) : null}
      </div>

      {shut ? null : (
        <div className="tbk-bar is-foot" data-bar onPointerDown={stay}>
          <div className="tbk-line">
            <button type="button" className="tbk-icon" aria-label="Make the page smaller" onClick={() => zoom(1 / 1.4)}><ZoomOut size={22} aria-hidden="true" /></button>
            <span className="tbk-count" aria-live="polite">
              {pair ? (
                <>
                  {pagesText(book, pair)}{' '}
                  {/* The two print sizes have different pages, so the reader is told which one this is. */}
                  {onFront ? null : <small>{[workbook && unitAt(book, pair[0]).plain ? '' : `of ${lastNumberOf(book)}`, book.edition ? `${book.edition} print` : ''].filter(Boolean).join(', ')}</small>}
                </>
              ) : null}
            </span>
            <button type="button" className="tbk-icon" aria-label="Make the page bigger" onClick={() => zoom(1.4)}><ZoomIn size={22} aria-hidden="true" /></button>
          </div>
          <div className="tbk-line">
            <input
              ref={slider} type="range" aria-label="Move through this unit"
              min={startOf(book, unit)} max={lastOpenOf(book, unit)} value={shown ?? lastOpenOf(book, unit)}
              onChange={(e) => { setSliding(Number(e.target.value)); stay() }}
            />
          </div>
          {workbook ? (
            <div className="tbk-line tbk-parts is-workbook">
              {book.answers?.has ? (
                <>
                  <button type="button" className={answers ? '' : 'is-here'} aria-pressed={!answers} onClick={() => setWithAnswers(false)}>Learner’s page</button>
                  <button type="button" className={answers ? 'is-here' : ''} aria-pressed={answers} onClick={showAnswers}>
                    {book.answers.open ? null : <Lock size={15} aria-hidden="true" />}With answers
                  </button>
                </>
              ) : null}
              <button type="button" onClick={() => setContents(true)}>Contents</button>
            </div>
          ) : (
            <div className="tbk-line tbk-parts">
              <button type="button" className={part === 'lessons' ? 'is-here' : ''} onClick={() => setContents(true)}>{unit.n ? 'Lessons' : 'Contents'}</button>
              {unit.n ? <button type="button" className={part === 'test' ? 'is-here' : ''} onClick={() => open(unit.test)}>Test</button> : null}
              {unit.n ? <button type="button" className={part === 'answers' ? 'is-here' : ''} onClick={() => open(unit.answers)}>Answers</button> : null}
            </div>
          )}
        </div>
      )}

      {hint && !shut ? (
        <div className="tbk-hint" data-aside>
          <span>
            {workbook && book.answers?.has ? 'These are the learner’s pages. “With answers”, at the foot of the menu, shows the answers. ' : ''}
            {touch
              ? 'Slide left to turn the page, right to go back. Tap the middle to show or hide the menu. Pinch, or tap twice, to zoom.'
              : 'Turn the page with the arrows, or hold the mouse and slide it left. Move the mouse to show the menu. Double-click to zoom.'}
          </span>
          <button type="button" className="tbk-btn is-go" onClick={closeHint}>Start reading</button>
        </div>
      ) : null}
      <div className="tbk-say" role="status">{said ? <span>{said}</span> : null}</div>

      {contents ? (
        <BookContents book={book} unit={unit} page={page ?? lastPageOf(book, unit)} onOpen={open} onAllUnits={onLeave} onClose={closeContents} />
      ) : null}
    </section>
  )
}
