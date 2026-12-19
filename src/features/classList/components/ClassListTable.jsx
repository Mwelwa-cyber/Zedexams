/**
 * ClassListTable — the desktop and tablet class list.
 *
 * Laid out like the page of a class list a school already keeps: No., Learner,
 * Admission no., Gender, Parent phone, Admitted. A detail that has not been
 * filled in prints the word "Missing" in amber rather than a dash, so a gap
 * reads as something to fill.
 *
 * Three things here are load-bearing rather than decorative:
 *
 * FROZEN COLUMNS. The tick box, number and learner name stay put if the table
 * has to scroll sideways on a narrow screen, so a teacher reaching for Edit
 * never loses track of whose row they are on.
 *
 * A STICKY HEADER, so column headings survive scrolling past row 30 of 120.
 *
 * WINDOWED ROWS. Only the rows near the viewport are mounted; the rest is two
 * spacer rows holding the scroll height open. A class list is up to 120 rows of
 * ten cells with a menu and a status control in each, and mounting all of them
 * is the difference between a list that scrolls and one that stutters on the
 * phones and low-cost laptops this is used on. Correctness does not depend on
 * it: `windowRange` is pure and tested, and every row that is scrolled to is
 * mounted before it is visible.
 *
 * Tablets get this same table (§14) — the information structure is right, the
 * cells are simply sized for a finger.
 */

import { memo, useCallback, useRef, useState } from 'react'
import { windowRange } from '../../../utils/classListCore'
import { learnerBadge, reviewReasonText } from '../../../utils/learnerStatus'
import { AlertTriangle, Link2, MoreVertical } from '../../../shared/icons/classListIcons'

const ROW_HEIGHT = 52
const VIEWPORT = 640

export const GENDER_LABEL = { M: 'Boy', F: 'Girl', other: 'Other' }

/** A detail nobody has filled in yet. The word carries it, not the colour. */
export function Missing() {
  return <span className="text-amber-700 font-bold">Missing</span>
}

const BADGE_TONE = {
  positive: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  warning: 'bg-amber-50 text-amber-900 border-amber-300',
  neutral: 'bg-gray-100 text-gray-700 border-gray-300',
}

/**
 * Status is never communicated by colour alone (§30): every badge prints its
 * own word, and the tone is a reinforcement a monochrome printer and a
 * colour-blind reader can both do without.
 */
export function StatusBadge({ learner, compact = false }) {
  const badge = learnerBadge(learner)
  const reasons = learner?.needsReview ? (learner.reviewReasons || []) : []
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-radius-pill border font-black whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
      } ${BADGE_TONE[badge.tone]}`}
      title={reasons.map(reviewReasonText).join(' ') || undefined}
    >
      {badge.key === 'needs_review' && <AlertTriangle size={11} aria-hidden="true" />}
      {badge.label}
    </span>
  )
}

export function formatDate(iso) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** When a record last changed: "Today, 14:02" or "12 Jan". Null when unknown. */
export function updatedLabel(learner) {
  const v = learner?.updatedAt ?? learner?.createdAt
  if (!v) return null
  const date = typeof v?.toDate === 'function' ? v.toDate() : new Date(v)
  if (Number.isNaN(date.getTime())) return null
  const today = new Date()
  const sameDay = date.toDateString() === today.toDateString()
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return sameDay ? `Today, ${time}` : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

const LearnerRow = memo(function LearnerRow({
  learner, position, selected, onToggleSelect, onEdit, onOpenMenu, isDuplicate,
}) {
  // Left offsets of the frozen columns, in the order they appear. Kept as
  // constants rather than measured, because a measured value is one frame
  // late on first paint and the columns visibly jump.
  const frozen = 'sticky theme-card z-10'
  return (
    <tr
      className={`border-t theme-border ${selected ? 'theme-bg-subtle' : ''} ${learner.needsReview ? 'bg-amber-50/40' : ''}`}
      style={{ height: ROW_HEIGHT }}
    >
      <td className={`${frozen} left-0 pl-4 pr-2 w-10`}>
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect(learner.id)}
          aria-label={`Select ${learner.fullName}`}
          className="w-4 h-4 accent-current cursor-pointer"
        />
      </td>
      <td className={`${frozen} left-10 px-3 w-14 theme-text text-sm tabular-nums`}>
        {learner.learnerNumber || position}
      </td>
      <th scope="row" className={`${frozen} left-24 px-3 text-left font-bold theme-text text-sm min-w-[200px]`}>
        <span className="flex items-center gap-1.5">
          <span className="truncate max-w-[280px]" title={learner.fullName}>{learner.fullName}</span>
          {learner.linkedUid && (
            <Link2 size={12} className="theme-text-muted shrink-0" aria-label="Linked to a learner account" />
          )}
          {isDuplicate && (
            <span className="text-[10px] font-black text-amber-700 uppercase tracking-wide shrink-0">dup?</span>
          )}
        </span>
      </th>
      <td className="px-3 w-32 theme-text text-sm tabular-nums whitespace-nowrap">
        {learner.admissionNumber || <Missing />}
      </td>
      <td className="px-3 w-24 theme-text text-sm">
        {learner.gender ? GENDER_LABEL[learner.gender] : <Missing />}
      </td>
      <td className="px-3 w-36 theme-text text-sm tabular-nums whitespace-nowrap">
        {learner.parentPhone || <Missing />}
      </td>
      <td className="px-3 w-28 theme-text text-sm tabular-nums">{formatDate(learner.admissionDate)}</td>
      <td className="px-3 w-32"><StatusBadge learner={learner} /></td>
      <td className="pl-2 pr-3 w-28 text-right whitespace-nowrap">
        <button type="button" onClick={() => onEdit(learner)}
          aria-label={`Edit ${learner.fullName}`}
          className="inline-flex items-center justify-center min-w-[44px] h-11 px-2 rounded-radius-sm text-sm font-black theme-accent-text hover:theme-bg-subtle">
          Edit
        </button>
        <button type="button" onClick={(e) => onOpenMenu(learner, e.currentTarget)}
          aria-label={`More actions for ${learner.fullName}`}
          className="inline-grid place-items-center w-11 h-11 rounded-radius-sm theme-text-muted hover:theme-accent-text hover:theme-bg-subtle">
          <MoreVertical size={16} aria-hidden="true" />
        </button>
      </td>
    </tr>
  )
})

export default function ClassListTable({
  rows,
  rangeStart,
  duplicateIds,
  selectedIds,
  onToggleSelect,
  onToggleAll,
  allSelected,
  onEdit,
  onOpenMenu,
  sort,
  onSort,
}) {
  const scrollRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const onScroll = useCallback((e) => setScrollTop(e.currentTarget.scrollTop), [])

  const win = windowRange({
    total: rows.length,
    rowHeight: ROW_HEIGHT,
    viewportHeight: VIEWPORT,
    scrollTop,
  })
  const mounted = rows.slice(win.startIndex, win.endIndex)

  const headCls = 'px-3 py-3 text-left text-xs font-bold theme-text-muted whitespace-nowrap'
  const frozenHead = `${headCls} sticky theme-card z-30`

  function sortButton(key, label) {
    const active = sort === key
    return (
      <button type="button" onClick={() => onSort(key)}
        aria-sort={active ? 'ascending' : 'none'}
        className={`font-bold ${active ? 'theme-accent-text' : 'hover:theme-text'}`}>
        {label}{active ? ' ▾' : ''}
      </button>
    )
  }

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="theme-card border theme-border rounded-radius-lg overflow-auto relative"
      style={{ maxHeight: VIEWPORT }}
    >
      <table className="w-full text-sm border-collapse" style={{ minWidth: 900 }}>
        <caption className="sr-only">
          Class list. Number and learner name stay visible if the table scrolls sideways.
        </caption>
        <thead className="sticky top-0 z-40 theme-card border-b theme-border">
          <tr>
            <th scope="col" className={`${frozenHead} left-0 top-0 w-10 pl-4 pr-2`}>
              <input type="checkbox" checked={allSelected} onChange={onToggleAll}
                aria-label="Select every learner on this page" className="w-4 h-4 cursor-pointer" />
            </th>
            <th scope="col" className={`${frozenHead} left-10 top-0 w-14`}>No.</th>
            <th scope="col" className={`${frozenHead} left-24 top-0 min-w-[200px]`}>
              {sortButton('name_asc', 'Learner')}
            </th>
            <th scope="col" className={headCls}>
              {sortButton('admission_asc', 'Admission no.')}
            </th>
            <th scope="col" className={headCls}>Gender</th>
            <th scope="col" className={headCls}>Parent phone</th>
            <th scope="col" className={headCls}>Admitted</th>
            <th scope="col" className={headCls}>Status</th>
            <th scope="col" className={`${headCls} text-right pr-4`}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {/* Spacer rows hold the full scroll height open so the scrollbar
              tells the truth about how long the list is. */}
          {win.paddingTop > 0 && <tr aria-hidden="true" style={{ height: win.paddingTop }}><td colSpan={9} /></tr>}
          {mounted.map((learner, i) => (
            <LearnerRow
              key={learner.id}
              learner={learner}
              position={rangeStart + win.startIndex + i}
              selected={selectedIds.has(learner.id)}
              isDuplicate={duplicateIds.has(learner.id)}
              onToggleSelect={onToggleSelect}
              onEdit={onEdit}
              onOpenMenu={onOpenMenu}
            />
          ))}
          {win.paddingBottom > 0 && <tr aria-hidden="true" style={{ height: win.paddingBottom }}><td colSpan={9} /></tr>}
        </tbody>
      </table>
    </div>
  )
}
