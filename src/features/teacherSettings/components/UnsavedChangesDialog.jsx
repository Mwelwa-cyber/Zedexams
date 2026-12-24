import { useCallback, useRef } from 'react'
import useFocusTrap from '../../../hooks/useFocusTrap'

// "Save your changes?" — asked when a settings page is left with changes that
// are not saved. Escape, the back button and the space around it all mean
// "keep editing", so there is always a way back to what was typed.
export default function UnsavedChangesDialog({ saving, canSave, onSave, onLeave, onStay }) {
  const panelRef = useRef(null)
  const firstRef = useRef(null)
  const close = useCallback(() => { if (!saving) onStay() }, [saving, onStay])
  useFocusTrap(panelRef, { onEscape: close, initialFocusRef: firstRef })

  return (
    <div
      className="tset-tp-modal__overlay"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}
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
        <div className="tset-unsaved__actions">
          {canSave && (
            <button ref={firstRef} type="button" className="tset-btn" onClick={onSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
          <button type="button" className="tset-btn tset-btn--ghost" onClick={onLeave} disabled={saving}>
            Leave without saving
          </button>
          <button type="button" className="tset-btn tset-btn--ghost" onClick={onStay} disabled={saving}>
            Keep editing
          </button>
        </div>
      </div>
    </div>
  )
}
