/**
 * UndoRemoveBar — "Question 12 removed. Undo".
 *
 * Shown for a few seconds after a Remove in the Quiz Editor. It sits above
 * the sticky action bar and clear of the floating Top/Bottom buttons on the
 * right. The countdown is owned by useRemoveUndo; this only draws the bar and
 * tells the hook when a pointer or the keyboard focus is on it.
 */
export default function UndoRemoveBar({ pending, onUndo, onDismiss, onHold, onRelease }) {
  if (!pending) return null
  return (
    <div
      className="fixed bottom-24 left-3 right-16 z-40 flex justify-start sm:bottom-28 sm:left-0 sm:right-0 sm:justify-center"
      // The margin keeps it left of the docked paper panel; 0 where there is none.
      style={{ pointerEvents: 'none', marginRight: 'var(--quiz-paper-panel-w, 0px)' }}
    >
      <div
        role="status"
        aria-live="polite"
        className="flex max-w-full items-center gap-2 rounded-2xl bg-slate-900 py-2 pl-4 pr-2 text-sm font-bold text-white shadow-lg"
        style={{ pointerEvents: 'auto' }}
        onMouseEnter={onHold}
        onMouseLeave={onRelease}
        onFocus={onHold}
        onBlur={onRelease}
      >
        <span className="min-w-0">{pending.label}.</span>
        <button
          type="button"
          onClick={onUndo}
          className="min-h-[44px] shrink-0 rounded-xl bg-white px-4 text-sm font-black text-slate-900 shadow-none hover:bg-slate-100"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="min-h-[44px] min-w-[36px] shrink-0 rounded-xl bg-transparent px-2 text-base font-bold text-slate-300 shadow-none hover:text-white"
        >
          ×
        </button>
      </div>
    </div>
  )
}
