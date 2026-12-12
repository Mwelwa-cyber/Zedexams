/**
 * "What's left" overview for the SBA tab: every subject of the class's
 * curriculum with where its year marks and Final SBA stand, so the teacher can
 * see at a glance which subjects still need doing.
 */

import { subjectProgress } from '../lib/sbaRecordConversion'

const YEAR_TEXT = {
  none: 'Not started',
  empty: 'No marks yet',
  partial: 'Marking',
  done: 'Marked',
}

const YEAR_TONE = {
  none: 'theme-text-muted',
  empty: 'text-amber-600',
  partial: 'text-amber-600',
  done: 'text-emerald-600',
}

export default function SbaProgressOverview({ records, subjects, curriculum, gradeLabel }) {
  const rows = subjectProgress(records, subjects, curriculum)
  const complete = rows.filter((r) => r.year === 'done').length
  const todo = rows.filter((r) => r.year !== 'done')
  return (
    <section aria-label="SBA progress" className="theme-card border theme-border rounded-radius-md p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="theme-text font-black text-sm">
          {gradeLabel} SBA progress · {complete} of {rows.length} subjects fully marked
        </p>
        {todo.length > 0 && (
          <p className="theme-text-muted text-xs">
            Still to do: {todo.map((r) => r.label).join(', ')}
          </p>
        )}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.value} className="border theme-border rounded-radius-md px-3 py-2 text-xs flex items-center justify-between gap-2">
            <span className="theme-text font-bold">{r.label}</span>
            <span className="text-right">
              <span className={`font-black ${YEAR_TONE[r.year]}`}>
                {YEAR_TEXT[r.year]}{r.year === 'partial' ? ` ${r.marked}/${r.total}` : ''}
              </span>
              {r.final === 'created' && <span className="theme-text-muted"> · Final ✓</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
