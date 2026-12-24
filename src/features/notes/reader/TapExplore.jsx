/**
 * TapExplore — the prototype's organ grid: a card per item, and tapping
 * one opens a bottom sheet with a real picture and what that part does.
 *
 * Two decisions worth knowing:
 *
 *   • The sheet is a real dialog, not a styled div. It takes focus on
 *     open, restores it to the card that opened it on close, closes on
 *     Escape and on a backdrop tap, and traps nothing else — a child
 *     using a screen reader or a keyboard gets the same content in the
 *     same order as a child tapping.
 *
 *   • A card with no picture still opens. The picture is the reward, but
 *     the ROLE text is the lesson, and an item whose image has not been
 *     drawn yet must not become untappable — that would quietly remove a
 *     part of the syllabus from the note.
 */
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import NoteImage from '../components/NoteImage'
import { ReadFocusContext, WordClipContext, useWordClip } from './ReadAlong'
import { clipKey } from './noteReadings'
import { plainInline } from './readerCore'
import { InlineText } from './ReaderBlock'
import { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'

export default function TapExplore({ block }) {
  const items = Array.isArray(block?.items) ? block.items : []
  const big = block?.picSize === 'large'
  const [openIndex, setOpenIndex] = useState(null)
  const openerRef = useRef(null)
  const sheetRef = useRef(null)

  const close = useCallback(() => {
    setOpenIndex(null)
    // Focus goes back to the card that opened the sheet, not to the top
    // of the note — losing your place in a grid of eight is disorienting.
    openerRef.current?.focus?.()
  }, [])

  useEffect(() => {
    if (openIndex == null) return undefined
    sheetRef.current?.focus?.()
    const onKey = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openIndex, close])

  useBackClosesPopup(openIndex != null)

  // Listen has reached this card's words: open it, as if tapped.
  const readFocus = useContext(ReadFocusContext)
  // A card the reading opened closes again when the reading moves on; a
  // card the learner opened stays until they close it.
  const byReadingRef = useRef(false)
  useEffect(() => {
    if (!readFocus) return
    if (readFocus.key == null) {
      if (byReadingRef.current) { byReadingRef.current = false; setOpenIndex(null) }
      return
    }
    const list = Array.isArray(block?.items) ? block.items : []
    const i = list.findIndex((it) => (it.key || it.name) === readFocus.key)
    if (i >= 0) { byReadingRef.current = true; setOpenIndex(i) }
  }, [readFocus, block])

  const active = openIndex == null ? null : items[openIndex] || null
  // The card's recorded clip (its name and what it does), if one exists.
  const clipFor = useContext(WordClipContext)
  useWordClip(active ? clipFor?.(clipKey('tap', active.key || active.name)) ?? null : null)

  if (items.length === 0) return null

  return (
    <>
      {block.prompt && <p className="lhx-note-p"><InlineText text={block.prompt} /></p>}
      <ul className={big ? 'lhx-organ-grid lhx-organ-grid--big' : 'lhx-organ-grid'}>
        {items.map((item, i) => (
          <li key={item.key || item.name || i}>
            <button
              type="button"
              className="lhx-organ-chip lhx-press"
              aria-haspopup="dialog"
              onClick={(e) => { openerRef.current = e.currentTarget; byReadingRef.current = false; setOpenIndex(i) }}
            >
              <span className="lhx-organ-pic" aria-hidden="true">
                {item.url ? <NoteImage src={item.url} alt="" loading="lazy" /> : <span>🔍</span>}
              </span>
              <span className="lhx-organ-name"><InlineText text={item.name} /></span>
            </button>
          </li>
        ))}
      </ul>

      {active && (
        <div className="lhx-organ-backdrop" onClick={close} role="presentation">
          <div
            ref={sheetRef}
            className="lhx-organ-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={plainInline(active.name)}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            {active.url && (
              <NoteImage className={big ? 'lhx-organ-hero lhx-organ-hero--big' : 'lhx-organ-hero'} src={active.url} alt={plainInline(active.name)} loading="lazy" />
            )}
            <h3 className="lhx-organ-title"><InlineText text={active.name} /></h3>
            {/* Bold words are written as **word** in the note. Print them through
                InlineText so the learner sees bold, not the stars. */}
            <p className="lhx-organ-role"><InlineText text={active.role} /></p>
            {active.parts && <p className="lhx-organ-parts"><InlineText text={active.parts} /></p>}
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={close}>
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  )
}
