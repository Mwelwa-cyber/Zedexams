/**
 * OutsideTapOpener — the one place where a tap from outside the page
 * (shared/utils/outsideTap) moves the app or the tab. In the middle of a quiz, an
 * exam, a game, joining or unsaved work it asks, because leaving loses it.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { activeContexts } from '../services/entitlements/activity'
import ConfirmDialog from '../shared/components/ConfirmDialog'
import { findTopDialog, pageAsksBeforeLeaving } from '../shared/utils/backHandlerCore'
import { hasPopGuard } from '../shared/utils/navHistoryCore'
import { onTapToOpen } from '../shared/utils/outsideTap'
import { isCriticalWorkInFlight } from '../utils/criticalWork'

// An open window counts too: a quiz whose own "Leave?" is up no longer says it is one.
const busy = (pathname) => activeContexts().length > 0 || pageAsksBeforeLeaving() || hasPopGuard()
  || isCriticalWorkInFlight() || pathname === '/register' || Boolean(findTopDialog(document, window))

export default function OutsideTapOpener() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [asking, setAsking] = useState(null)
  // The newest page and `navigate`: listening starts once.
  const now = useRef(null)
  now.current = { navigate, pathname, here: `${pathname}${search}` }

  useEffect(() => onTapToOpen((to) => {
    const page = now.current
    if (to !== page.here && busy(page.pathname)) { setAsking(to); return }
    setAsking(null)
    if (to !== page.here) page.navigate(to)
  }), [])

  if (!asking) return null
  // Last in <body>, so it lies over a question the page has open.
  return createPortal(
    <ConfirmDialog
      open
      emphasis="cancel"
      title="Open the new page now?"
      message="You are in the middle of something here. What you have not finished or saved may be lost."
      cancelLabel="Stay here"
      confirmLabel="Open the page"
      onCancel={() => setAsking(null)}
      onConfirm={() => { setAsking(null); navigate(asking) }}
    />,
    document.body,
  )
}
