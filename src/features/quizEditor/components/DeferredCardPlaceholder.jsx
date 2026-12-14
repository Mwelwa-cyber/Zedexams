/**
 * DeferredCardPlaceholder — what the Quiz Editor shows for a question card
 * that has not been drawn yet (see lib/deferredCards.js for why).
 *
 * It is roughly the card's height, so the page does not jump when the real
 * card replaces it, and it carries the card's data-question-id anchors so the
 * jump strip, review list and checklist still find every question. The
 * anchors are marked data-question-collapsed, which is what tells a jump to
 * ask for the card to be opened first (EditQuizV2.scrollToQuestion).
 *
 * When it comes within NEAR_ROOT_MARGIN of the screen it calls onNear once,
 * and the list swaps in the real card. Without an IntersectionObserver it
 * asks to be drawn straight away.
 */
import { useEffect, useRef } from 'react'
import { NEAR_ROOT_MARGIN, placeholderHeight, sectionQuestionIds } from '../lib/deferredCards.js'

export default function DeferredCardPlaceholder({ section, label, onNear }) {
  const ref = useRef(null)
  const sectionId = section?.id

  useEffect(() => {
    if (!sectionId || !onNear) return undefined
    const el = ref.current
    if (!el || typeof window === 'undefined' || typeof window.IntersectionObserver !== 'function') {
      onNear(sectionId)
      return undefined
    }
    const observer = new window.IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect()
        onNear(sectionId)
      }
    }, { rootMargin: NEAR_ROOT_MARGIN })
    observer.observe(el)
    return () => observer.disconnect()
  }, [sectionId, onNear])

  const [firstId, ...otherIds] = sectionQuestionIds(section)

  return (
    <div
      ref={ref}
      data-question-id={firstId}
      data-question-collapsed={firstId ? 'true' : undefined}
      data-card-placeholder="true"
      aria-busy="true"
      style={{ minHeight: placeholderHeight(section) }}
      className="theme-card theme-border rounded-2xl border-2 p-4 shadow-sm"
    >
      {/* Zero-height anchors for the other questions of a passage, at the
          top of the placeholder, so a jump to any of them lands here. */}
      {otherIds.map(id => (
        <span
          key={id}
          data-question-id={id}
          data-question-collapsed="true"
          aria-hidden="true"
          className="block h-0 overflow-hidden"
        />
      ))}
      <p className="theme-text-muted text-sm font-bold">{label}</p>
    </div>
  )
}
