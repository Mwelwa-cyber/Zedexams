/**
 * The subject, grade, school, class and year of an SBA sheet, and the list of
 * the teacher's other sheets for that subject and grade. Shared by the Mark
 * Tracker and the Year Planner.
 *
 * Each class and year has its own sheet. So on a sheet with work in it, a new
 * class or year is not applied letter by letter: when the teacher leaves the
 * box we ask whether they mean another sheet or a new name for this one.
 */

import { useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { sheetName } from '../lib/sbaSheetCore'

export default function SbaSheetBar({
  sheet, header, onHeader, hasWork, disabled, onChangeTo, onOpenSheet, onNewSheet, children,
}) {
  const { config, subject, grade, sheets, key } = sheet
  // { field, value }: typed on a sheet with work in it, not applied yet.
  const [typed, setTyped] = useState(null)
  const [asking, setAsking] = useState(false)
  const others = sheets.filter((s) => s.key !== key)

  const guarded = (field) => hasWork && String(header[field] || '').trim() !== ''
  const shown = (field) => (typed?.field === field ? typed.value : header[field] || '')
  function change(field, value) {
    if (guarded(field)) setTyped({ field, value })
    else onHeader({ [field]: value })
  }
  function leave(field) {
    if (typed?.field !== field) return
    const same = typed.value.trim().toLowerCase() === String(header[field]).trim().toLowerCase()
    if (same || typed.value.trim() === '') {
      onHeader({ [field]: typed.value })
      setTyped(null)
    } else setAsking(true)
  }
  const next = typed ? { ...header, [typed.field]: typed.value } : header
  const done = () => { setAsking(false); setTyped(null) }

  const field = (name, label, props) => (
    <div>
      <label className="studio-label" htmlFor={`sba-sheet-${name}`}>{label}</label>
      <input
        id={`sba-sheet-${name}`} type="text" value={shown(name)} disabled={disabled}
        className="studio-input" onBlur={() => leave(name)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        {...props}
      />
    </div>
  )

  return (
    <section className="studio-card p-5 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="studio-label" htmlFor="sba-sheet-subject">Subject</label>
          <select id="sba-sheet-subject" value={subject} onChange={(e) => onChangeTo({ subject: e.target.value })} className="studio-input">
            {config.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className="studio-label" htmlFor="sba-sheet-grade">Grade</label>
          <select id="sba-sheet-grade" value={grade} onChange={(e) => onChangeTo({ grade: e.target.value })} className="studio-input">
            {config.grades.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </div>
        {field('className', 'Class', {
          maxLength: 40, placeholder: 'e.g. 5 Blue', onChange: (e) => change('className', e.target.value),
        })}
        {field('year', 'Year', {
          maxLength: 4, inputMode: 'numeric', onChange: (e) => change('year', e.target.value.replace(/[^\d]/g, '')),
        })}
        {field('school', 'School', {
          maxLength: 120, placeholder: 'School name', onChange: (e) => onHeader({ school: e.target.value }),
        })}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        {others.length > 0 && (
          <div className="min-w-0 max-w-full">
            <label className="studio-label" htmlFor="sba-sheet-open">Class sheet</label>
            <select
              id="sba-sheet-open" value={key} className="studio-input"
              onChange={(e) => { const s = others.find((o) => o.key === e.target.value); if (s) onOpenSheet(s) }}
            >
              <option value={key}>{sheetName(header)}</option>
              {others.map((s) => <option key={s.key} value={s.key}>{sheetName(s)}</option>)}
            </select>
          </div>
        )}
        {hasWork && (
          <button type="button" onClick={() => onNewSheet({ className: '', year: header.year })} className="studio-btn-ghost text-xs min-h-[44px]">
            + Sheet for another class or year
          </button>
        )}
        {children}
      </div>

      <ConfirmDialog
        open={asking}
        title={`Start a new sheet for ${sheetName(next)}?`}
        message={`What you have here is saved under ${sheetName(header)}. A new sheet keeps it safe. If ${sheetName(header)} was only a mistake in the name, change the name instead.`}
        confirmLabel="Start a new sheet"
        cancelLabel="Change the name only"
        onConfirm={() => { done(); onNewSheet({ className: next.className, year: next.year }) }}
        onCancel={() => { onHeader({ [typed.field]: typed.value }); done() }}
      />
    </section>
  )
}
