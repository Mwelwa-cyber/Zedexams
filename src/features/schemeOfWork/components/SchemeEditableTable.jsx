/**
 * SchemeEditableTable — the teacher's editable draft of a scheme of work.
 *
 * The teacher is never locked into the AI version: every cell is editable, and
 * whole weekly rows can be added, deleted, split, merged, or moved to another
 * week. It renders one card per week (readable on a phone, where wide 9-column
 * grids are unusable) with a labelled field per column. Columns come from
 * `schemeColumns()` so CBC shows 9 fields and OBC 7, or 10 in its layout with
 * Content — the exact same source the read-only view + exporters use. An OBC
 * scheme can be switched between its two layouts here. One week is open at first
 * (`openWeek`, the week school is in); the others show their number and topic,
 * so a whole term is not one very long page.
 *
 * Pure presentation over the pure `schemeEditing` ops: it never mutates its
 * `scheme` prop, only calls `onChange(nextScheme)`. `saveNote` says when changes
 * are saved, which differs between the two places that use it. Reused by the studio
 * hand-off and the library "Edit Scheme" flow.
 */

import { useId, useState } from 'react'
import {
  schemeColumns,
  schemeCurriculum,
  schemeObcLayout,
  curriculumLabel,
  cleanCellText,
  hasSchemeContent,
  weeksMissingContent,
} from '../../../shared/utils/schemeFormat'
import {
  updateCell,
  addRow,
  deleteRow,
  splitRow,
  mergeRows,
  moveTopicToWeek,
  setObcLayout,
} from '../lib/schemeEditing'
import ObcLayoutPicker from './ObcLayoutPicker'
import ListTextarea from '../../../shared/components/ListTextarea'

function FieldLabel({ children, htmlFor }) {
  return (
    <label htmlFor={htmlFor} className="block text-[11px] font-black uppercase tracking-wide mb-1" style={{ color: 'var(--zt-text-muted)' }}>
      {children}
    </label>
  )
}

function WeekCard({ week, index, columns, weekCount, open, onToggle, onChange }) {
  const editableCols = columns.filter((c) => c.type !== 'week')
  const baseId = useId()
  const bodyId = `${baseId}-fields`

  return (
    <div className="rounded-xl border theme-border p-4" style={{ background: 'var(--zt-card)' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-full items-center gap-2 text-left"
        style={{ minHeight: 44 }}
      >
        <span className="inline-flex flex-shrink-0 items-center justify-center w-8 h-8 rounded-lg font-black text-white" style={{ background: '#0e2a32' }} aria-hidden="true">
          {week.week}
        </span>
        <span className="min-w-0 flex-1 text-sm" style={{ color: 'var(--zt-text)' }}>
          <span className="font-black">Week {week.week}</span>
          {!open && <span className="block truncate">{cleanCellText(week.topic) || 'No topic yet'}</span>}
        </span>
        <span aria-hidden="true" style={{ color: 'var(--zt-text-muted)' }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
      <div id={bodyId}>
      <div className="flex flex-wrap items-center gap-2 mt-2 mb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="text-[11px] flex items-center gap-1" style={{ color: 'var(--zt-text-muted)' }}>
            Move to week
            <select
              value={week.week}
              onChange={(e) => onChange(moveTopicToWeek, Number(e.target.value))}
              className="studio-input py-1 px-2 text-xs"
              style={{ width: 64 }}
            >
              {Array.from({ length: weekCount }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => onChange(splitRow)} className="studio-btn-ghost text-xs py-2 px-2.5" title="Split into two weeks">✂️ Split</button>
          {index < weekCount - 1 && (
            <button type="button" onClick={() => onChange(mergeRows)} className="studio-btn-ghost text-xs py-2 px-2.5" title="Merge with the next week">⬇️ Merge</button>
          )}
          <button type="button" onClick={() => onChange(addRow)} className="studio-btn-ghost text-xs py-2 px-2.5" title="Add a week after this one">➕ Add</button>
          <button
            type="button"
            onClick={() => onChange(deleteRow)}
            className="text-xs py-2 px-2.5 rounded-lg font-bold"
            style={{ color: 'var(--danger-fg)', border: '1.5px solid var(--danger)', background: 'var(--zt-card)' }}
            title="Delete this week"
            aria-label={`Delete week ${week.week}`}
          >🗑️</button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {editableCols.map((col) => {
          const isList = col.type === 'list'
          const label = col.group ? `${col.group}: ${col.label}` : col.label
          const wide = col.key === 'topic' || col.key === 'specificCompetences' || col.key === 'learningActivities'
          return (
            <div key={col.key} className={wide ? 'sm:col-span-2' : ''}>
              <FieldLabel htmlFor={`${baseId}-${col.key}`}>{label}{isList ? ' (one per line)' : ''}</FieldLabel>
              {isList ? (
                <ListTextarea
                  id={`${baseId}-${col.key}`}
                  value={Array.isArray(week[col.key]) ? week[col.key] : []}
                  onChange={(list) => onChange((s, i) => updateCell(s, i, col.key, list))}
                  rows={3}
                  className="studio-input resize-y w-full text-sm"
                  placeholder={col.label}
                />
              ) : (
                <textarea
                  id={`${baseId}-${col.key}`}
                  value={week[col.key] || ''}
                  onChange={(e) => onChange((s, i) => updateCell(s, i, col.key, e.target.value))}
                  rows={2}
                  className="studio-input resize-y w-full text-sm"
                  placeholder={col.label}
                />
              )}
            </div>
          )
        })}
      </div>
      </div>
      )}
    </div>
  )
}

/** What is missing under Content, said plainly instead of left as blank boxes. */
function ContentGaps({ scheme }) {
  const missing = weeksMissingContent(scheme)
  if (missing.length === 0) return null
  return (
    <p role="status" className="mt-3 rounded-xl border px-3 py-2 text-sm" style={{ background: 'var(--warning-bg)', borderColor: 'var(--warning)', color: 'var(--warning-fg)' }}>
      {hasSchemeContent(scheme)
        ? <>Some Knowledge, Skills or Values boxes are empty, in week{missing.length > 1 ? 's' : ''} {missing.join(', ')}. Fill them in below, or make the scheme again with this look to have them written for you.</>
        : <>This scheme has no Knowledge, Skills or Values yet, so its page still shows without them. Make it again with this look to have them written for you, or type them into the weeks below.</>}
    </p>
  )
}

export default function SchemeEditableTable({
  scheme,
  onChange,
  openWeek = 1,
  saveNote = 'Changes aren’t saved until you press Save.',
}) {
  const weeks = Array.isArray(scheme?.weeks) ? scheme.weeks : []
  // Which cards are open, by position. A change to the rows themselves moves
  // positions, so it leaves open only the card it was about.
  const [open, setOpen] = useState(() => {
    const at = weeks.findIndex((w) => Number(w?.week) === Number(openWeek))
    return new Set([at < 0 ? 0 : at])
  })
  if (!scheme) return null
  const curriculum = schemeCurriculum(scheme)
  const obcLayout = schemeObcLayout(scheme)
  const columns = schemeColumns(curriculum, obcLayout)
  const allOpen = weeks.length > 0 && weeks.every((_, i) => open.has(i))

  const toggle = (index) => setOpen((prev) => {
    const next = new Set(prev)
    if (!next.delete(index)) next.add(index)
    return next
  })

  // Each card action is an `(op, ...args)` applied at that card's index; we
  // curry the index here so the card doesn't need to know its own position.
  const runAt = (index) => (op, ...args) => {
    onChange(op(scheme, index, ...args))
    if (op === addRow) setOpen(new Set([index + 1]))
    else if (op === splitRow) setOpen(new Set([index, index + 1]))
    else if (op === mergeRows) setOpen(new Set([index]))
    else if (op === deleteRow) setOpen(new Set())
    else if (op === moveTopicToWeek) setOpen(new Set([args[0] - 1]))
  }

  return (
    <div data-puff-place="weeks" className="space-y-3">
      {curriculum === 'obc' && weeks.length > 0 && (
        <div className="rounded-xl border theme-border p-4" style={{ background: 'var(--zt-surface)' }}>
          <ObcLayoutPicker
            value={obcLayout}
            onChange={(layout) => onChange(setObcLayout(scheme, layout))}
            legend="How this scheme looks"
          />
          {obcLayout === 'content' && <ContentGaps scheme={scheme} />}
        </div>
      )}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
          {curriculumLabel(curriculum)} format · {weeks.length} week{weeks.length === 1 ? '' : 's'}.
          {' '}Tap a week to change it. {saveNote}
        </p>
        <div className="flex flex-wrap gap-2">
          {weeks.length > 1 && (
            <button
              type="button"
              onClick={() => setOpen(allOpen ? new Set() : new Set(weeks.map((_, i) => i)))}
              className="studio-btn-ghost text-xs"
            >
              {allOpen ? 'Close all weeks' : 'Open all weeks'}
            </button>
          )}
          <button
            type="button"
            onClick={() => { onChange(addRow(scheme, weeks.length - 1)); setOpen(new Set([weeks.length])) }}
            className="studio-btn-ghost text-xs"
          >
            ➕ Add week
          </button>
        </div>
      </div>

      {weeks.map((w, i) => (
        <WeekCard
          key={i}
          week={w}
          index={i}
          columns={columns}
          weekCount={weeks.length}
          open={open.has(i)}
          onToggle={() => toggle(i)}
          onChange={runAt(i)}
        />
      ))}

      {weeks.length === 0 && (
        <div className="rounded-xl border theme-border p-6 text-center text-sm" style={{ color: 'var(--zt-text-muted)' }}>
          No weeks yet.
          <button type="button" onClick={() => { onChange(addRow(scheme, -1)); setOpen(new Set([0])) }} className="studio-btn-ghost ml-2 text-xs">➕ Add the first week</button>
        </div>
      )}
    </div>
  )
}
