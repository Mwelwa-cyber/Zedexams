/** Shows or hides what was typed in a password box; sits inside its right edge. */
export default function EyeButton({ shown, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseDown={e => e.preventDefault()}
      className="absolute right-1.5 top-1/2 -translate-y-1/2 z-[2] flex items-center justify-center w-11 h-11 rounded-lg text-[15px] leading-none select-none text-[color:var(--text-muted)] hover:text-[color:var(--text)] transition-transform active:scale-90 bg-transparent shadow-none p-0 min-h-0"
      aria-label={shown ? 'Hide password' : 'Show password'}
      aria-pressed={shown}
      tabIndex={-1}
    >
      <span aria-hidden="true">{shown ? '🙈' : '👁'}</span>
    </button>
  )
}
