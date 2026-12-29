import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FOCUSABLE_SELECTOR } from '../../hooks/useFocusTrap'
import { useBackClosesPopup } from '../hooks/useBackHandler'
import '../styles/learnerSheet.css'

/**
 * The one pop-up frame: a panel that slides up from the bottom edge with its
 * title, and a Close button in the top right corner. It closes on that button,
 * a tap outside, Escape, a downward swipe and the phone's or browser's Back.
 * Tab stays inside, focus returns to what opened it, the content scrolls and
 * the page behind does not.
 *
 * `look="learner"` is for learner pages: their own colours and Night, any
 * width (a card in the middle on a computer), 44px and more to tap, and drawn
 * on <body> so nothing on the page can cut it off. Without it the panel is the
 * teacher dashboard's, which exists below 768px only.
 *
 *   <BottomSheet look="learner" open={open} onClose={close} title="Unlock this paper">
 *     …
 *     <div className="lhx-popup-actions"><button className="lhx-btn lhx-btn-primary">…</button></div>
 *   </BottomSheet>
 *
 * `topper` (learner look): something that stands on the panel's top edge, such
 * as Blop. It moves with the panel, and is left out on a very short screen.
 *
 * `busy`: something is on its way that must not be cut off (a payment, a send).
 * Every way out waits until it is false again.
 */
const LOOKS = {
  teacher: { root: 'tdv2m-sheet-root', part: 'tdv2m-sheet' },
  learner: { root: 'lhx lhx-bare lhx-popup-root', part: 'lhx-popup' },
}

export default function BottomSheet({ open, onClose, title, children, look = 'teacher', busy = false, topper = null }) {
  const panelRef = useRef(null)
  const closeRef = useRef(null)
  const returnFocus = useRef(null)
  const drag = useRef(null)
  const [dragY, setDragY] = useState(0)

  // Keep the latest onClose in a ref so the Escape handler stays current
  // WITHOUT making onClose a dependency of the open/close effect below.
  const close = () => { if (!busy) onClose() }
  const onCloseRef = useRef(close)
  useEffect(() => { onCloseRef.current = close })
  useBackClosesPopup(open)

  // Scroll-lock + Escape + initial focus, and focus restore on close. Keyed on
  // `open` ONLY: every caller passes an inline onClose, so including it here
  // would re-run this effect on any in-sheet state change (Next recommendation,
  // View all…). The cleanup would then restore focus prematurely and re-capture
  // the sheet's own close button as the opener, so focus could never return to
  // the element that opened the sheet. Running only on the open transition
  // captures the true opener once and restores it once, on close.
  useEffect(() => {
    if (!open) return undefined
    returnFocus.current = document.activeElement
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (e.key === 'Escape') { onCloseRef.current(); return }
      if (e.key !== 'Tab' || !panelRef.current) return
      const stops = [...panelRef.current.querySelectorAll(FOCUSABLE_SELECTOR)]
      const at = stops.indexOf(document.activeElement)
      if (e.shiftKey ? at <= 0 : at === stops.length - 1 || at === -1) {
        e.preventDefault()
        stops[e.shiftKey ? stops.length - 1 : 0]?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    closeRef.current?.focus()
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
      const el = returnFocus.current
      if (el && typeof el.focus === 'function' && document.contains(el)) el.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) setDragY(0)
  }, [open])

  if (!open) return null

  // Swipe-to-close, armed on the handle/header strip only so the sheet's
  // scrollable content never fights the gesture.
  const onDragStart = (e) => {
    // A captured mouse sends its click to the strip, so the X would never get it.
    if (e.target.closest?.('button')) return
    drag.current = { startY: e.clientY, pointerId: e.pointerId }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onDragMove = (e) => {
    if (!drag.current) return
    setDragY(Math.max(0, e.clientY - drag.current.startY))
  }
  const onDragEnd = (e) => {
    if (!drag.current) return
    const dy = e.clientY - drag.current.startY
    drag.current = null
    setDragY(0)
    if (dy > 80) close()
  }

  const { root, part } = LOOKS[look]
  const sheet = (
    <div className={root} role="presentation">
      {/* On click, never on pointerdown: a sheet gone before the click arrives
          lets that tap fall through to an answer on the page behind. */}
      <div className={`${part}-backdrop`} onClick={close} />
      <div
        className={topper ? `${part} has-topper` : part}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panelRef}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
      >
        {topper && <div className={`${part}-topper`}>{topper}</div>}
        <div
          className={`${part}-grip`}
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <span className={`${part}-handle`} aria-hidden="true" />
          <div className={`${part}-head`}>
            <h2 className={`${part}-title`}>{title}</h2>
            <button
              type="button"
              ref={closeRef}
              className={`${part}-close`}
              aria-label="Close"
              aria-disabled={busy || undefined}
              onClick={close}
            >
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                <path d="M2 2l11 11M13 2L2 13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
        <div className={`${part}-body`}>{children}</div>
      </div>
    </div>
  )
  return look === 'learner' ? createPortal(sheet, document.body) : sheet
}
