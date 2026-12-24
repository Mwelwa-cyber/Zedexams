/**
 * The "Aa" reading-settings trigger. A real <button> (not a clickable div) with
 * an accessible label, sized to a comfortable touch target. Sits in the quiz
 * progress row next to the score.
 */
export default function ReadingSettingsButton({ onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open reading settings"
      title="Reading settings"
      className={`theme-card theme-border theme-text inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full border px-3 ${className}`}
    >
      <span aria-hidden="true" className="text-sm font-black leading-none">
        A<span className="text-[12px]">a</span>
      </span>
    </button>
  )
}
