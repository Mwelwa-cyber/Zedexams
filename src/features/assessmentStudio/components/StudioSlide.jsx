import { useRef } from 'react'
import { useStudioDialog } from '../../../shared/hooks/useStudioDialog'
import '../styles/paperWindows.css'

/**
 * The frame of a slide-over panel. It stays mounted while closed (what was
 * typed in it is kept), so it is only a dialog while it is open.
 */
export default function StudioSlide({ open, onClose, label, children }) {
  const panelRef = useRef(null)
  useStudioDialog(panelRef, { open: Boolean(open), onEscape: onClose })
  return (
    <aside
      ref={panelRef}
      className={`sv-slideover ${open ? 'open' : ''}`}
      {...(open ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabIndex: -1 } : {})}
    >
      {children}
    </aside>
  )
}
