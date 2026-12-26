import { useEffect, useRef } from 'react'
import { FOCUSABLE_SELECTOR } from '../../hooks/useFocusTrap'
import { findOpenPopupTrigger, findTopDialog } from '../utils/backHandlerCore'

/**
 * Keyboard and Android-back behaviour for a window over the page (the
 * "Create with AI" window, the slide-over panels, the class list camera).
 *
 * The shared useFocusTrap answers Escape on every open dialog at once. These
 * windows open menus, a picture editor and a "Close?" question on top of
 * themselves, so here only the window on TOP answers, and one press closes one
 * thing. Android's back button sends the same Escape (backHandlerCore).
 *
 * @param {import('react').RefObject<HTMLElement>} panelRef the window; give it
 *   role="dialog", aria-modal="true" and tabIndex={-1} while it is open
 * @param {{open: boolean, onEscape: () => void}} options
 */
export function useStudioDialog(panelRef, { open, onEscape }) {
  const onEscapeRef = useRef(onEscape)
  useEffect(() => { onEscapeRef.current = onEscape })

  // Focus goes in on open and back on close. Never scrolls: closing a panel
  // must leave the teacher where the paper now is, not at the button behind.
  useEffect(() => {
    if (!open) return undefined
    const before = document.activeElement
    const own = panelRef.current
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current
      if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(raf)
      const now = document.activeElement
      const stranded = !now || now === document.body || own?.contains(now)
      if (stranded && before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true })
      }
    }
  }, [open, panelRef])

  // Capture phase, so a question this window asks cannot be answered and asked
  // again by the same key press.
  useEffect(() => {
    if (!open) return undefined
    function onKey(event) {
      const panel = panelRef.current
      if (!panel || findTopDialog(document, window) !== panel) return
      if (event.key === 'Escape') {
        const menu = findOpenPopupTrigger(document, window)
        if (menu && panel.contains(menu)) return
        event.preventDefault()
        event.stopPropagation()
        onEscapeRef.current?.()
        return
      }
      if (event.key !== 'Tab') return
      const items = panel.querySelectorAll(FOCUSABLE_SELECTOR)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      const at = document.activeElement
      if (event.shiftKey && (at === first || at === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && at === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, panelRef])
}
