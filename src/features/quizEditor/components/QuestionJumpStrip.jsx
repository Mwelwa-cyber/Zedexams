/**
 * QuestionJumpStrip — one row of numbered chips pinned to the top of the
 * question list, so a 50-question paper is one tap from any question.
 *
 *   - Tap a number → the parent's `onJump(localId)` scrolls to that card.
 *   - A question with no correct answer set is amber with a dot.
 *   - The chip for the question on screen is filled, and the row slides
 *     itself to keep that chip in view.
 *   - The button at the left end steps through the questions still missing
 *     an answer.
 *
 * The row is one line high at every width and scrolls sideways, so on a
 * phone it costs one row of the screen however long the paper is.
 *
 * Which questions exist, their numbers and which lack an answer are decided
 * in lib/questionJump.js (pure, node-tested). This component only draws them
 * and watches the scroll position.
 *
 * Props
 *   items   — from collectJumpItems(sections, questionNumbers)
 *   onJump  — (localId) => void
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { countNeedingAnswer, nextNeedingAnswer, pickActiveId } from '../lib/questionJump'

function cardSelector(localId) {
  const escaped = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(localId) : localId
  return `[data-question-id="${escaped}"]`
}

/**
 * Bottom edge of whatever fixed/sticky chrome already covers the top of the
 * window (the admin top bar on desktop, the mobile header on a phone). The
 * strip pins itself just below it. Measured rather than hard-coded so the
 * strip does not need to know which shell it is mounted in.
 */
function measureTopChrome(self) {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return 0
  let bottom = 0
  const xs = [window.innerWidth / 2, window.innerWidth - 24]
  xs.forEach(x => {
    document.elementsFromPoint(x, 1).forEach(el => {
      if (!el || el === self || (self && self.contains(el))) return
      const position = window.getComputedStyle(el).position
      if (position !== 'fixed' && position !== 'sticky') return
      const rect = el.getBoundingClientRect()
      // Only chrome that hugs the top edge; a full-screen overlay is not a header.
      if (rect.top > 1 || rect.height > window.innerHeight / 2) return
      bottom = Math.max(bottom, rect.bottom)
    })
  })
  return Math.round(bottom)
}

export default function QuestionJumpStrip({ items = [], onJump }) {
  const rootRef = useRef(null)
  const rowRef = useRef(null)
  const [activeId, setActiveId] = useState(null)
  const [topOffset, setTopOffset] = useState(0)

  const needing = useMemo(() => countNeedingAnswer(items), [items])
  // Read by the scroll listener, which must not re-subscribe on every edit.
  const itemsRef = useRef(items)
  itemsRef.current = items

  // Pin below the shell's own top chrome; re-measure when the window changes.
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return undefined
    const update = () => setTopOffset(measureTopChrome(rootRef.current))
    update()
    window.addEventListener('resize', update, { passive: true })
    return () => window.removeEventListener('resize', update)
  }, [])

  // Track which question is on screen. One rAF-throttled scroll listener;
  // reading 60 card positions per frame is cheap and needs no observer
  // bookkeeping when questions are added, removed or reordered.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    let frame = 0
    const read = () => {
      frame = 0
      // The middle of the window: a jump centres its card, so the card that
      // was just jumped to is always the one this line falls inside.
      const line = window.innerHeight / 2
      const tops = []
      itemsRef.current.forEach(item => {
        const el = document.querySelector(cardSelector(item.localId))
        if (el) tops.push({ localId: item.localId, top: el.getBoundingClientRect().top })
      })
      const next = pickActiveId(tops, line)
      setActiveId(current => (current === next ? current : next))
    }
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(read)
    }
    read()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [items.length])

  // Keep the current chip visible. Scroll the ROW only — scrollIntoView would
  // also move the page, fighting the scroll that made this chip current.
  useEffect(() => {
    const row = rowRef.current
    if (!row || !activeId) return
    const chip = row.querySelector(`[data-jump-id="${(typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(activeId) : activeId}"]`)
    if (!chip) return
    const left = chip.offsetLeft
    const right = left + chip.offsetWidth
    const pad = 48
    if (left - pad < row.scrollLeft) {
      row.scrollTo?.({ left: Math.max(0, left - pad), behavior: 'smooth' })
    } else if (right + pad > row.scrollLeft + row.clientWidth) {
      row.scrollTo?.({ left: right + pad - row.clientWidth, behavior: 'smooth' })
    }
  }, [activeId])

  if (items.length < 2) return null

  const jumpToNextNeeding = () => {
    const target = nextNeedingAnswer(items, activeId)
    if (target) onJump?.(target.localId)
  }

  return (
    <nav
      ref={rootRef}
      aria-label="Jump to a question"
      className="quiz-jump-strip theme-card theme-border sticky z-20 -mx-1 flex items-center gap-2 rounded-2xl border px-2 py-1.5 shadow-sm"
      style={{ top: topOffset + 6 }}
    >
      {needing > 0 ? (
        <button
          type="button"
          onClick={jumpToNextNeeding}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-amber-100 px-3 text-xs font-black text-amber-900 hover:bg-amber-200"
          title="Go to the next question with no correct answer"
        >
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-500" />
          <span className="tabular-nums">{needing}</span>
          <span className="hidden sm:inline">unanswered</span>
          <span className="sm:hidden">left</span>
          <span className="sr-only"> — go to the next one</span>
        </button>
      ) : (
        <span className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-100 px-3 text-xs font-black text-emerald-900">
          <span aria-hidden="true">✓</span>
          <span className="hidden sm:inline">All answered</span>
          <span className="sm:hidden">Done</span>
          <span className="sr-only sm:hidden">All answered</span>
        </span>
      )}

      <ol
        ref={rowRef}
        className="relative flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain py-0.5"
        style={{ scrollbarWidth: 'thin' }}
      >
        {items.map(item => {
          const isActive = item.localId === activeId
          const tone = isActive
            ? (item.needsAnswer
              ? 'border-amber-600 bg-amber-500 text-white'
              : 'border-transparent bg-[var(--accent)] text-white')
            : (item.needsAnswer
              ? 'border-amber-400 bg-amber-100 text-amber-900 hover:bg-amber-200'
              : 'theme-border theme-text hover:bg-black/5')
          return (
            <li key={item.localId} className="shrink-0">
              <button
                type="button"
                data-jump-id={item.localId}
                onClick={() => onJump?.(item.localId)}
                aria-current={isActive ? 'true' : undefined}
                aria-label={`Question ${item.number}${item.needsAnswer ? ', no correct answer yet' : ''}`}
                title={item.needsAnswer ? `Question ${item.number} — no correct answer yet` : `Question ${item.number}`}
                className={`relative flex h-10 min-w-10 items-center justify-center rounded-xl border px-1.5 text-sm font-black tabular-nums transition-colors ${tone}`}
              >
                {item.number}
                {item.needsAnswer && (
                  <span
                    aria-hidden="true"
                    className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${isActive ? 'bg-white' : 'bg-amber-500'}`}
                  />
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
