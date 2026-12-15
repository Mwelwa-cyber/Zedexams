/**
 * OneLearnerEntry — the phone way to type marks: one learner at a time.
 *
 * A mark sheet with twenty question columns is a wide table that a phone
 * can only show a slice of. Here the teacher sees one learner's card (name,
 * sex, running total) with every question listed down the screen. A
 * question worth up to 5 marks is a row of big number buttons (tap 0, 1, 2…,
 * tap again to clear); a bigger one is a large number box. Next and
 * Previous move through the class list in order.
 *
 * It edits the same `marks` as the table through the grid's own setMark, so
 * the teacher can switch between the two views at any time.
 */

import { useMemo } from 'react'

const CHIP_MAX = 5

function hasAnyMark(row) {
  return row && Object.keys(row).length > 0
}

export default function OneLearnerEntry({ snapshot, columns, marks, rowByRoster, setMark, index, setIndex }) {
  const learner = snapshot[Math.min(index, snapshot.length - 1)]
  const row = rowByRoster.get(learner.rosterId) || {}
  const own = marks[learner.rosterId] || {}
  const markedCount = useMemo(() => snapshot.filter((s) => hasAnyMark(marks[s.rosterId])).length, [snapshot, marks])
  const done = columns.filter((c) => own[c.key] !== undefined).length
  const go = (i) => setIndex(Math.max(0, Math.min(snapshot.length - 1, i)))

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <div className="flex justify-between text-xs">
          <span className="theme-text-muted">{markedCount} of {snapshot.length} learners have marks</span>
          <span className="theme-text-muted">Learner {index + 1} of {snapshot.length}</span>
        </div>
        <div className="h-2 rounded-full bg-black/10 overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(markedCount / snapshot.length) * 100}%` }} />
        </div>
      </div>

      <section className="theme-card border theme-border rounded-radius-lg overflow-hidden">
        <div className="p-4 flex items-center gap-3 border-b theme-border">
          <span
            className={`shrink-0 w-11 h-11 rounded-full text-white font-black flex items-center justify-center ${learner.gender === 'F' ? 'bg-pink-500' : learner.gender === 'M' ? 'bg-sky-500' : 'bg-gray-400'}`}
            aria-hidden="true"
          >
            {learner.gender === 'F' ? 'F' : learner.gender === 'M' ? 'M' : '?'}
          </span>
          <div className="min-w-0 flex-1">
            <label className="sr-only" htmlFor="one-learner-pick">Learner</label>
            <select
              id="one-learner-pick"
              value={learner.rosterId}
              onChange={(e) => go(snapshot.findIndex((s) => s.rosterId === e.target.value))}
              className="w-full bg-transparent theme-text font-display font-black text-lg leading-tight truncate"
            >
              {snapshot.map((s, i) => (
                <option key={s.rosterId} value={s.rosterId}>
                  {s.learnerNumber || i + 1}. {s.fullName}
                </option>
              ))}
            </select>
            <p className="theme-text-muted text-xs">
              {learner.gender === 'F' ? 'Girl' : learner.gender === 'M' ? 'Boy' : 'Sex not on class list'}
              {' · '}{done} of {columns.length} marked
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="theme-text font-display font-black text-2xl leading-none">{row.total ?? 0}</p>
            <p className="theme-text-muted text-[11px]">{row.percentage ?? 0}%</p>
          </div>
        </div>

        <ul className="divide-y divide-current/10">
          {columns.map((c) => {
            const value = own[c.key]
            const label = `${c.label} mark for ${learner.fullName}`
            return (
              <li key={c.key} className="px-4 py-3 flex items-center gap-3">
                <div className="w-14 shrink-0">
                  <p className="theme-text font-black text-sm">{/^\d+$/.test(c.label) ? `Q${c.label}` : c.label}</p>
                  <p className="theme-text-muted text-[11px]">out of {c.max}</p>
                </div>
                <div className="min-w-0 flex-1">
                  {c.topic && <p className="theme-text-muted text-[11px] truncate mb-1">{c.topic}</p>}
                  {Number(c.max) <= CHIP_MAX ? (
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
                      {Array.from({ length: Number(c.max) + 1 }, (_, n) => {
                        const on = value === n
                        const tone = n === 0 ? 'bg-red-500 border-red-500' : n === Number(c.max) ? 'bg-emerald-500 border-emerald-500' : 'bg-amber-500 border-amber-500'
                        return (
                          <button
                            key={n}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setMark(learner.rosterId, c.key, on ? '' : String(n), c.max)}
                            className={`w-11 h-11 rounded-full border-2 font-black text-base ${on ? `${tone} text-white` : 'theme-border theme-text'}`}
                          >
                            {n}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={c.max}
                      value={value ?? ''}
                      onChange={(e) => setMark(learner.rosterId, c.key, e.target.value, c.max)}
                      aria-label={label}
                      className="w-24 h-11 rounded-radius-md border-2 theme-border theme-card theme-text text-lg font-black text-center"
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          className="h-12 rounded-radius-md border-2 theme-border theme-text font-black disabled:opacity-40"
        >
          ← Previous
        </button>
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={index >= snapshot.length - 1}
          className="h-12 rounded-radius-md bg-emerald-600 text-white font-black disabled:opacity-40"
        >
          Next learner →
        </button>
      </div>
      <p className="theme-text-muted text-xs text-center">Leave a learner with no marks if they were absent.</p>
    </div>
  )
}
