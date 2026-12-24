import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import useFocusTrap from '../../../hooks/useFocusTrap'
import useBackHandler from '../../../shared/hooks/useBackHandler'

// How many payment windows are open. The page behind them must not scroll. The
// lock is on <html>, not <body>, because the pop-ups that lead here save and
// restore the body's own value and the two would undo each other.
let openWindows = 0

function lockPageScroll() {
  openWindows += 1
  document.documentElement.style.overflow = 'hidden'
  return () => {
    openWindows -= 1
    if (openWindows === 0) document.documentElement.style.overflow = ''
  }
}

/**
 * Keyboard and Android-back behaviour for the payment windows (UpgradeModal,
 * PlayUpgradePanel, TopUpModal).
 *
 * Escape and back close the window. While a payment is running they ask first:
 * the buyer may be mid-way through approving a prompt on a phone. The payment
 * itself is unaffected either way — the server settles it.
 *
 * Spread `dialogProps` on the window's panel and render `leavePrompt` BESIDE
 * the overlay, not inside the panel: the panel animates with a transform,
 * which would trap the prompt's fixed overlay inside it.
 *
 * @param {object} args
 * @param {string} args.label          accessible name of the window
 * @param {() => void} args.onClose
 * @param {boolean} args.inProgress    a payment is running
 * @param {string} args.leaveMessage   what happens to the payment on leaving
 * @param {() => void} [args.onLeave]  defaults to onClose
 * @param {string} args.view           changes when the window swaps its content
 */
export default function useCheckoutDialog({ label, onClose, inProgress, leaveMessage, onLeave, view }) {
  const panelRef = useRef(null)
  const [asking, setAsking] = useState(false)
  const showPrompt = asking && inProgress

  useEffect(() => lockPageScroll(), [])

  useFocusTrap(panelRef, {
    active: !showPrompt,
    onEscape: () => { if (inProgress) setAsking(true); else onClose?.() },
  })

  // An overlay handler rather than the Escape route: the registry sends one
  // Escape per dialog and then lets the press through to history, so a second
  // back after "Keep waiting" would leave the page.
  useBackHandler(inProgress, () => { setAsking((open) => !open) }, { overlay: true })

  // The payment finished while the question was open.
  useEffect(() => { if (!inProgress) setAsking(false) }, [inProgress])

  // Swapping the content unmounts the button that was pressed and drops focus
  // on the page behind, where Tab would walk away from the window.
  useEffect(() => {
    const panel = panelRef.current
    if (!panel || showPrompt) return
    const active = document.activeElement
    if (!active || active === document.body) panel.focus()
  }, [view, showPrompt])

  return {
    dialogProps: { ref: panelRef, role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabIndex: -1 },
    leavePrompt: (
      <ConfirmDialog
        open={showPrompt}
        title="Leave this payment?"
        message={leaveMessage}
        confirmLabel="Leave"
        cancelLabel="Keep waiting"
        onConfirm={() => { setAsking(false); (onLeave || onClose)?.() }}
        onCancel={() => setAsking(false)}
      />
    ),
  }
}
