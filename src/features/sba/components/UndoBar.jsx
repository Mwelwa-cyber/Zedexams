/**
 * "Pupil 6 removed. Undo" — on screen for ten seconds, above the phone dock.
 * Toasts carry no button, and these actions throw away a teacher's work.
 */

import { useEffect, useRef } from 'react'

export default function UndoBar({ message, onUndo, onClose, ms = 10000 }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const timer = setTimeout(() => closeRef.current?.(), ms)
    return () => clearTimeout(timer)
  }, [message, ms])

  return (
    <div className="fixed inset-x-0 z-[60] flex justify-center px-4 bottom-[96px] md:bottom-6 pointer-events-none">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-2 rounded-xl border pl-4 pr-1 py-1 text-sm font-bold shadow-lg"
        style={{ background: 'var(--zt-card)', borderColor: 'var(--zt-card-border)', color: 'var(--zt-text)' }}
      >
        <span>{message}</span>
        <button type="button" onClick={onUndo} className="min-h-[44px] px-3 font-black underline">Undo</button>
        <button type="button" onClick={onClose} aria-label="Close this message" className="min-h-[44px] min-w-[44px]">×</button>
      </div>
    </div>
  )
}
