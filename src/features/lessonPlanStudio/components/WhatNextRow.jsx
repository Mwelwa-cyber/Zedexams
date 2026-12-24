/**
 * WhatNextRow — what a teacher makes after a lesson plan, under the plan itself
 * (a newly written one and one opened from the library alike).
 *
 * @param {{ tools: { id: string, label: string, Icon: Function }[], busyId?: string|null,
 *   onOpen: (id: string) => void, onPlanNext?: () => void, planNextBusy?: boolean }} props
 */
import { CalendarPlus } from 'lucide-react'

export function WhatNextRow({ tools = [], busyId = null, onOpen, onPlanNext, planNextBusy = false }) {
  const BUTTON = 'lps-btn-ghost min-h-[48px] w-full px-4 text-[14px] sm:w-auto'
  return (
    <section
      aria-label="What next?"
      data-print="hide"
      className="mt-4 w-full max-w-[900px] rounded-2xl border-2 border-card-border bg-card p-4"
    >
      <h2 className="mb-3 text-[16px] font-extrabold text-ink">What next?</h2>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {tools.map(({ id, label, Icon }) => (
          <button key={id} type="button" onClick={() => onOpen(id)} disabled={busyId === id} className={BUTTON}>
            <Icon size={18} aria-hidden="true" />
            {busyId === id ? 'Saving…' : label}
          </button>
        ))}
        {typeof onPlanNext === 'function' && (
          <button type="button" onClick={onPlanNext} disabled={planNextBusy} className={BUTTON}>
            <CalendarPlus size={18} aria-hidden="true" />
            {planNextBusy ? 'Finding it…' : 'Plan the next lesson'}
          </button>
        )}
      </div>
    </section>
  )
}
