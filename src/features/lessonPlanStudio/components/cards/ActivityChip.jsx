/**
 * ActivityChip — a small pill badge for a single learning activity label.
 *
 * With `onToggle` it becomes a toggle button with a tick box the teacher taps
 * to make the activity a focus of this lesson; without it, it is a plain read-only pill.
 *
 * Props:
 *   label: string — text to display inside the chip
 *   selected?: boolean — whether the activity is a chosen focus
 *   onToggle?: () => void — makes the chip selectable
 */
export function ActivityChip({ label, selected = false, onToggle }) {
  if (typeof onToggle !== 'function') {
    return (
      <span className="inline-block rounded-full border border-indigo-200/60 bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800">
        {label}
      </span>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={[
        'inline-flex min-h-[36px] items-start gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
        selected
          ? 'border-[#D97757] bg-white text-[#3d3529]'
          : 'border-indigo-200/60 bg-indigo-100 text-indigo-800 hover:bg-indigo-200',
      ].join(' ')}
    >
      {/* The tick box: always drawn, so the chip reads as something to tick
          before it has been touched. Decorative — aria-pressed carries the state. */}
      <span
        aria-hidden="true"
        data-testid="activity-tick-box"
        className={[
          'mt-px grid h-4 w-4 flex-shrink-0 place-items-center rounded-[4px] border-2 text-[11px] font-bold leading-none',
          selected ? 'border-[#D97757] bg-[#D97757] text-white' : 'border-[#4A5A6E] bg-white text-transparent',
        ].join(' ')}
      >
        {selected ? '✓' : ''}
      </span>
      {label}
    </button>
  )
}
