import { useEffect, useRef, useState } from 'react'
import useFocusTrap from '../../../hooks/useFocusTrap'

// "Save your changes?" — asked when a settings page is left with changes that
// are not saved. Escape, the back button and the space around it all mean
// "keep editing", so there is always a way back to what was typed. That holds
// while a save is on its way too: with no internet a save never answers, and
// nobody may be held here by it.
export const SLOW_SAVE_MS = 6000

export default function UnsavedChangesDialog({ saving, canSave, onSave, onLeave, onStay }) {
  const panelRef = useRef(null)
  const firstRef = useRef(null)
  useFocusTrap(panelRef, { onEscape: onStay, initialFocusRef: firstRef })

  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!saving) return undefined
    const timer = setTimeout(() => setSlow(true), SLOW_SAVE_MS)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [saving])

  return (
    <div
      className="tset-tp-modal__overlay"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onStay() }}
    >
      <div
        ref={panelRef}
        className="tset-tp-modal tset-unsaved"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="tset-unsaved-title"
        aria-describedby="tset-unsaved-text"
      >
        <h2 id="tset-unsaved-title" className="tset-section__title">Save your changes?</h2>
        <p id="tset-unsaved-text" className="tset-unsaved__text">
          {canSave
            ? 'You changed something on this page and it is not saved yet.'
            : 'You changed something on this page and it cannot be saved yet. Keep editing to finish it.'}
        </p>
        <p role="status" className="tset-unsaved__text tset-unsaved__wait">
          {slow ? 'Waiting for the internet. Your changes are not saved yet. You can wait, keep editing or leave.' : ''}
        </p>
        <div className="tset-unsaved__actions">
          {canSave && (
            <button ref={firstRef} type="button" className="tset-btn" onClick={onSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
          <button type="button" className="tset-btn tset-btn--ghost" onClick={onLeave}>
            {/* A save already sent may still go through, so it cannot promise "without saving". */}
            {saving ? 'Leave now' : 'Leave without saving'}
          </button>
          <button type="button" className="tset-btn tset-btn--ghost" onClick={onStay}>
            Keep editing
          </button>
        </div>
      </div>
    </div>
  )
}
