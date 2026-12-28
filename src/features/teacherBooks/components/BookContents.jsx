import { useEffect, useRef } from 'react'
import { X } from '../../../shared/components/icons'
import { besideOf, firstPageOf, headingAt, isLocked, isWorkbook, isWorksheets, nameOf, numberOf } from '../lib/bookCore'
import ProTag from './ProTag'

/** What is in the open unit, and the units on each side of it. */
export default function BookContents({ book, unit, page, onOpen, onAllUnits, onClose }) {
  const close = useRef(null)
  const list = useRef(null)
  useEffect(() => {
    const before = document.activeElement
    close.current.focus()
    list.current.querySelector('.is-here')?.scrollIntoView?.({ block: 'nearest' })
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
      if (e.key !== 'Tab') return
      // Keep the keyboard inside the panel.
      const all = [close.current, ...list.current.querySelectorAll('button')]
      const last = all[all.length - 1]
      if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); all[0].focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('keydown', onKey, true); before?.focus?.({ preventScroll: true }) }
  }, [onClose])

  const now = headingAt(book, page)
  const row = (to, words, here = false) => (
    <button key={`${to}-${words}`} type="button" className={`tbk-row${here ? ' is-here' : ''}`} aria-current={here ? 'true' : undefined} onClick={() => onOpen(to)}>
      <span>{words}</span>{isLocked(book, to) ? <ProTag /> : null}<em>{numberOf(book, to)}</em>
    </button>
  )
  const workbook = isWorkbook(book)
  const before = besideOf(book, unit, -1)
  const after = besideOf(book, unit, 1)
  const hasNotes = unit.notes > unit.answers

  return (
    <div className="tbk-sheet-shade" data-aside onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="tbk-panel" role="dialog" aria-modal="true" aria-labelledby="tbk-panel-name">
        <header>
          <b id="tbk-panel-name">{nameOf(unit)}</b>
          <button ref={close} type="button" className="tbk-icon" aria-label="Close" onClick={onClose}><X size={22} aria-hidden="true" /></button>
        </header>
        <div className="tbk-rows" ref={list}>
          {unit.n && !workbook ? <h3>Lessons</h3> : null}
          {unit.n && !workbook ? row(unit.from, 'Start of the unit', page === unit.from) : null}
          {(unit.headings || []).map(([to, words]) => row(to, words, words === now && (!unit.n || workbook || page > unit.from)))}
          {unit.test ? <h3>Test and answers</h3> : null}
          {unit.test ? row(unit.test, `Unit ${unit.n} test`, page >= unit.test && page < unit.answers) : null}
          {unit.answers ? row(unit.answers, 'Answers for the teacher', page >= unit.answers && !(hasNotes && page >= unit.notes)) : null}
          {unit.n && unit.notes ? row(unit.notes, 'Notes for the teacher', hasNotes && page >= unit.notes) : null}
          {workbook ? (
            <>
              <h3>{isWorksheets(book) ? 'All the topics' : 'In this workbook'}</h3>
              {isWorksheets(book) ? null : row(firstPageOf(book), 'Front cover', page === firstPageOf(book))}
              {book.units.map((u) => row(u.from, nameOf(u), false))}
            </>
          ) : (
            <>
              <h3>Other units</h3>
              {before ? row(before.from, nameOf(before)) : null}
              {after ? row(after.from, nameOf(after)) : null}
            </>
          )}
          <button type="button" className="tbk-row" onClick={onAllUnits}><span>{workbook ? isWorksheets(book) ? 'All the worksheets, and printing' : 'About this workbook, and printing' : `All ${book.units.length} units`}</span></button>
        </div>
      </div>
    </div>
  )
}
