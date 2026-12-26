/**
 * ImportReviewScreen — the compulsory review every import passes through.
 *
 * One screen for all four ways in (capture, file, paste, accounts), because
 * the question is the same whichever produced the rows: is this really your
 * class list? Nothing reaches Firestore until a teacher presses the confirm
 * button at the bottom, and that button says exactly what it will do (§6).
 *
 * WHAT THE CONFIDENCE NUMBER IS FOR, AND WHAT IT IS NOT. It orders the queue
 * and nothing else. There is no score above which a row stops being a
 * proposal. A row read perfectly is still shown, still editable, and still
 * only saved because a person said so — a class list is the register's source
 * of truth for a year, and "the model was confident" is not a reason to write
 * a child's name into one.
 *
 * One line for each learner: the name, and Girl / Boy. Tapping the name opens
 * the other details. A row with a question on it is open from the start.
 *
 * Every classification comes from importReviewCore, which is pure and tested;
 * lib/importReviewGroups.js says which of them a teacher has to act on. This
 * file is the screen.
 */

import { useMemo, useRef, useState } from 'react'
import {
  buildImportReview, applyRowEdit, isRowRemoved,
  planImport, importConfirmationText, REVIEW_FILTERS,
} from '../../../utils/importReviewCore'
import {
  countReviewGroups, filterReviewGroups, missingNote, questionReasons, reviewGroup,
} from '../lib/importReviewGroups'
import { reviewReasonText } from '../../../utils/learnerStatus'
import { GENDERS } from '../../../utils/rosterImport'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useStudioDialog } from '../../../shared/hooks/useStudioDialog'
import ResponsiveModal from '../../../shared/components/ResponsiveModal'
import {
  AlertTriangle, Camera, CheckCircle2, ChevronDown, Info, Trash2, X,
} from '../../../shared/icons/classListIcons'

const GENDER_LABEL = { M: 'Male', F: 'Female', other: 'Other' }

const GROUP_TONE = {
  ready: 'theme-border theme-card',
  needs_checking: 'border-amber-300 bg-amber-50 text-amber-900',
  duplicate: 'border-orange-300 bg-orange-50 text-orange-900',
}

const GROUP_LABEL = {
  needs_checking: 'Needs checking',
  duplicate: 'Possible duplicate',
}

/**
 * One proposed learner. Editable in place — a teacher correcting a misread
 * name should not have to open a dialog eighty-six times.
 */
function ReviewRow({ row, index, open, onToggle, onEdit, onDecision, onViewSource, canViewSource }) {
  const dup = row.duplicateOf
  const group = reviewGroup(row)
  const note = missingNote(row)
  const cellCls = 'rounded-radius-xs border theme-border theme-card theme-text px-2 py-2 text-sm min-h-[44px] w-full'

  if (isRowRemoved(row)) {
    return (
      <li className="rounded-radius-md border border-dashed theme-border theme-bg-subtle px-3 py-2 flex items-center gap-2">
        <span className="theme-text-muted text-xs font-black tabular-nums w-6 shrink-0">{index}</span>
        <p className="flex-1 min-w-0 theme-text-muted text-sm">
          <span className="line-through">{row.fullName || 'No name'}</span> · Removed, will not be added
        </p>
        <button type="button" onClick={() => onDecision(row.reviewId, 'import')}
          aria-label={`Put row ${index} back`}
          className="min-h-[44px] px-3 theme-accent-text text-sm font-black shrink-0">
          Undo
        </button>
      </li>
    )
  }

  return (
    <li className={`rounded-radius-md border px-2.5 py-1.5 ${GROUP_TONE[group]}`}>
      <div className="flex items-center gap-2">
        <span className="theme-text-muted text-xs font-black tabular-nums w-5 shrink-0">{index}</span>
        <button type="button" onClick={onToggle} aria-expanded={open}
          aria-label={`${row.fullName || 'No name'}, details for row ${index}`}
          className="flex-1 min-w-0 min-h-[44px] flex items-center gap-1 text-left">
          <span className="min-w-0">
            <span className="block theme-text font-bold text-sm leading-tight break-words">{row.fullName || 'No name'}</span>
            {note && <span className="block theme-text-muted text-[11px]">{note}</span>}
          </span>
          <ChevronDown size={14} aria-hidden="true" className={`shrink-0 theme-text-muted ${open ? 'rotate-180' : ''}`} />
        </button>
        <div className="flex gap-1 shrink-0" role="group" aria-label={`Girl or boy, row ${index}`}>
          {[['F', 'Girl'], ['M', 'Boy']].map(([value, label]) => (
            <button key={value} type="button" aria-pressed={row.gender === value}
              onClick={() => onEdit(row.reviewId, { gender: row.gender === value ? null : value })}
              className={`w-11 h-11 rounded-radius-xs border text-xs font-black ${
                row.gender === value ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-card theme-border theme-text'
              }`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {open && (
        <div className="pl-7 pb-1.5 space-y-2">
          {(group !== 'ready' || row.importWarnings?.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {GROUP_LABEL[group] && <span className="text-[11px] font-black uppercase tracking-wide">{GROUP_LABEL[group]}</span>}
              {questionReasons(row).map((reason) => (
                <span key={reason} className="text-[11px]">{reviewReasonText(reason)}</span>
              ))}
              {(row.importWarnings || []).map((warning) => (
                <span key={warning} className="text-[11px] font-bold">{warning}</span>
              ))}
              {row.struckThrough && (
                <span className="text-[11px] font-bold">This row was crossed out on the page.</span>
              )}
              {typeof row.confidence === 'number' && row.confidence < 0.85 && (
                <span className="text-[11px] opacity-75" title="How clearly this row could be read. A review aid, not a guarantee.">
                  read at {Math.round(row.confidence * 100)}% clarity
                </span>
              )}
            </div>
          )}
          <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
            <label className="block col-span-2 sm:col-span-1">
              <span className="sr-only">Learner name for row {index}</span>
              <input className={cellCls} value={row.fullName || ''} placeholder="Learner name"
                onChange={(e) => onEdit(row.reviewId, { fullName: e.target.value })} maxLength={120} />
            </label>
            <label className="block">
              <span className="sr-only">Admission number for row {index}</span>
              <input className={cellCls} value={row.admissionNumber || ''} placeholder="Adm no."
                onChange={(e) => onEdit(row.reviewId, { admissionNumber: e.target.value })} maxLength={40} />
            </label>
            <label className="block">
              <span className="sr-only">Gender for row {index}</span>
              <select className={cellCls} value={row.gender || ''}
                onChange={(e) => onEdit(row.reviewId, { gender: e.target.value || null })}>
                <option value="">Gender</option>
                {GENDERS.map((g) => <option key={g} value={g}>{GENDER_LABEL[g]}</option>)}
              </select>
            </label>
            <label className="block col-span-2 sm:col-span-1">
              <span className="sr-only">Parent phone for row {index}</span>
              <input className={cellCls} value={row.parentPhone || ''} placeholder="Parent phone" inputMode="tel"
                onChange={(e) => onEdit(row.reviewId, { parentPhone: e.target.value })} maxLength={40} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-x-4">
            {group === 'needs_checking' && !row.blocking && (
              <button type="button" onClick={() => onEdit(row.reviewId, { checkedByTeacher: true })}
                className="inline-flex items-center gap-1 text-xs font-black underline min-h-[44px]">
                <CheckCircle2 size={14} aria-hidden="true" /> This is right
              </button>
            )}
            {canViewSource && row.sourcePagePosition && (
              <button type="button" onClick={() => onViewSource(row)}
                className="inline-flex items-center gap-1 text-xs font-black underline min-h-[44px]">
                <Camera size={14} aria-hidden="true" />
                Page {row.sourcePagePosition}
              </button>
            )}
            <button type="button" onClick={() => onDecision(row.reviewId, 'skip')}
              aria-label={`Remove row ${index} from this import`}
              className="inline-flex items-center gap-1 text-xs font-black text-red-600 min-h-[44px]">
              <Trash2 size={14} aria-hidden="true" /> Remove
            </button>
          </div>
        </div>
      )}

      {dup && (
        <div className="pl-7 pb-1.5 space-y-1.5">
          <p className="text-xs">
            {dup.kind === 'already_on_list'
              ? <>Already on the class list as <span className="font-black">{dup.other?.fullName}</span>
                {dup.other?.admissionNumber ? ` (${dup.other.admissionNumber})` : ''}.</>
              : <>Looks like row <span className="font-black">{dup.other?.fullName}</span> above.</>}
            {dup.confidence === 'same_admission_number' && ' They share an admission number.'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[
              { value: 'merge', label: 'Merge records' },
              { value: 'import', label: 'Keep both' },
              { value: 'skip', label: 'Skip this one' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => onDecision(row.reviewId, option.value)}
                aria-pressed={row.decision === option.value}
                className={`px-3 min-h-[40px] rounded-radius-pill border text-xs font-black ${
                  row.decision === option.value
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'theme-card border-orange-300 text-orange-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </li>
  )
}

export default function ImportReviewScreen({
  proposed,
  existing = [],
  className,
  pageCount = 0,
  pages = [],
  failedPages = [],
  saving = false,
  onCancel,
  onConfirm,
  onBackToPages,
}) {
  const [rows, setRows] = useState(() => buildImportReview(proposed, existing).rows)
  const [filter, setFilter] = useState('all')
  const [sourcePage, setSourcePage] = useState(null)
  // Rows changed since this filter was chosen. They stay on screen until a
  // filter is tapped, so a box is never taken away while it is being typed in,
  // and the list does not jump under a teacher moving to the next one.
  const [touched, setTouched] = useState(() => new Set())

  // Rows opened or closed by hand; every other row opens when it has a question.
  const [openById, setOpenById] = useState({})

  const counts = useMemo(() => countReviewGroups(rows), [rows])
  const warned = rows.filter((row) => row.importWarnings?.length && reviewGroup(row) === 'needs_checking').length
  // The ones a teacher can say yes to together: they have a name and no double.
  const unchecked = rows.filter((row) => reviewGroup(row) === 'needs_checking' && !row.blocking)

  const plan = useMemo(() => planImport(rows, existing), [rows, existing])
  const visible = filterReviewGroups(rows, filter, touched)

  const isOpen = (row) => openById[row.reviewId]
    ?? (reviewGroup(row) !== 'ready' || filter === 'missing_info')
  const toggle = (row) => setOpenById((prev) => ({ ...prev, [row.reviewId]: !isOpen(row) }))

  const onEdit = (reviewId, patch) => {
    setTouched((prev) => (prev.has(reviewId) ? prev : new Set(prev).add(reviewId)))
    // It stays open while it is being corrected, right up to the last letter.
    if (isOpen(rows.find((r) => r.reviewId === reviewId))) setOpenById((prev) => ({ ...prev, [reviewId]: true }))
    setRows((prev) => applyRowEdit(prev, reviewId, patch).map((row) => (
      // "Unrecognised gender" is answered by choosing one.
      row.reviewId === reviewId && 'gender' in patch && row.importWarnings?.length
        ? { ...row, importWarnings: row.importWarnings.filter((w) => !/gender/i.test(w)) }
        : row
    )))
  }
  const confirmAll = () => setRows((prev) => prev.map((row) => (
    reviewGroup(row) === 'needs_checking' && !row.blocking ? { ...row, checkedByTeacher: true } : row
  )))
  const onDecision = (reviewId, decision) => onEdit(reviewId, { decision })
  const chooseFilter = (value) => {
    setTouched(new Set())
    setFilter(value)
  }

  function viewSource(row) {
    const page = pages.find((p) => p.position === row.sourcePagePosition)
    if (page) setSourcePage({ page, row })
  }

  // Nothing is saved until the button at the bottom, so leaving asks first.
  const [leaving, setLeaving] = useState(false)
  const leave = () => { if (saving) return; if (rows.length) setLeaving(true); else onCancel() }
  const panelRef = useRef(null)
  useStudioDialog(panelRef, { open: true, onEscape: leave })

  const nothingToDo = plan.summary.added === 0 && plan.summary.merged === 0

  return (
    // Above the workspace's own header and bottom menu. No margin: the class
    // page spaces its sections, and that pushed this screen down from the top.
    <div ref={panelRef} className="fixed inset-0 z-[80] theme-bg flex flex-col" style={{ margin: 0 }} role="dialog" aria-modal="true"
      aria-label="Review the learners before adding them" tabIndex={-1}>
      <header className="px-4 pb-3 pt-[calc(12px+env(safe-area-inset-top,0px))] border-b theme-border theme-card shrink-0">
        <div className="flex items-center gap-2">
          <button type="button" onClick={leave} aria-label="Cancel this import"
            className="w-11 h-11 grid place-items-center rounded-radius-sm theme-text-muted">
            <X size={20} aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="theme-text font-display font-black text-base truncate">
              {counts.all} learner{counts.all === 1 ? '' : 's'} found
              {pageCount ? ` from ${pageCount} page${pageCount === 1 ? '' : 's'}` : ''}
            </h1>
            <p className="theme-text-muted text-xs truncate">{className} · nothing is saved yet</p>
          </div>
        </div>

        {/* the honest headline: what is fine, and what needs you */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 pl-13 text-xs font-bold">
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 size={13} aria-hidden="true" /> {counts.ready} ready
          </span>
          {counts.needs_checking > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-700">
              <AlertTriangle size={13} aria-hidden="true" /> {counts.needs_checking} need checking
            </span>
          )}
          {counts.duplicate > 0 && (
            <span className="text-orange-700">{counts.duplicate} possible duplicate{counts.duplicate === 1 ? '' : 's'}</span>
          )}
          {counts.missing_info > 0 && (
            <span className="theme-text-muted">{counts.missing_info} with details to add later</span>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto mt-2 -mx-1 px-1 pb-1">
          {REVIEW_FILTERS.map((f) => (
            <button key={f.value} type="button" onClick={() => chooseFilter(f.value)}
              aria-pressed={filter === f.value}
              className={`shrink-0 px-3 min-h-[40px] rounded-radius-pill border text-xs font-black ${
                filter === f.value
                  ? 'theme-accent-fill theme-on-accent border-transparent'
                  : 'theme-card theme-border theme-text-muted'
              }`}>
              {f.label} <span className="tabular-nums opacity-80">{counts[f.value] ?? 0}</span>
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        {failedPages.length > 0 && (
          <div role="alert" className="flex items-start gap-2 rounded-radius-sm border border-amber-300 bg-amber-50 px-3 py-2 mb-3 max-w-4xl mx-auto text-amber-900 text-sm">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">
                {failedPages.length === 1 ? 'Page' : 'Pages'} {failedPages.join(', ')} could not be read.
                The learners on {failedPages.length === 1 ? 'it' : 'them'} are not in this list.
              </p>
              {onBackToPages && (
                <button type="button" onClick={onBackToPages} disabled={saving}
                  className="min-h-[44px] font-black underline text-left">
                  Go back to the pages (starts this check again)
                </button>
              )}
            </div>
          </div>
        )}
        {warned > 0 && (
          <p role="status" className="flex items-start gap-2 rounded-radius-sm border border-amber-300 bg-amber-50 px-3 py-2 mb-3 max-w-4xl mx-auto text-amber-900 text-xs font-bold">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
            Some details in the file could not be read for {warned} learner{warned === 1 ? '' : 's'}. Each one says what.
          </p>
        )}
        {unchecked.length > 1 && (
          <div className="flex flex-wrap items-center gap-x-3 max-w-4xl mx-auto mb-3">
            <p className="theme-text text-sm flex-1 min-w-[12rem]">Read through the names marked “Needs checking”. If they are all right:</p>
            <Button type="button" size="sm" variant="secondary" onClick={confirmAll} className="min-h-[44px]">
              Confirm all {unchecked.length}
            </Button>
          </div>
        )}
        {visible.length === 0 ? (
          <p className="theme-text-muted text-sm text-center py-10">
            Nothing in this group.
          </p>
        ) : (
          <ul className="space-y-1.5 max-w-4xl mx-auto">
            {visible.map((row) => (
              <ReviewRow
                key={row.reviewId}
                row={row}
                index={rows.indexOf(row) + 1}
                open={isOpen(row)}
                onToggle={() => toggle(row)}
                onEdit={onEdit}
                onDecision={onDecision}
                onViewSource={viewSource}
                canViewSource={pages.length > 0}
              />
            ))}
          </ul>
        )}

        <p className="flex items-start gap-2 theme-text-muted text-xs max-w-prose mx-auto mt-4">
          <Info size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
          A name is enough to add a learner. You can fill in the other details later on the
          class list.
        </p>
      </div>

      <footer className="border-t theme-border theme-card px-4 py-3 shrink-0"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <div className="flex flex-wrap items-center gap-2 max-w-4xl mx-auto">
          <Button type="button" onClick={() => onConfirm(plan)} loading={saving}
            disabled={nothingToDo || saving} className="min-h-[48px]">
            {saving
              ? `Saving ${plan.summary.added + plan.summary.merged} learner${plan.summary.added + plan.summary.merged === 1 ? '' : 's'}…`
              : plan.summary.added > 0
                ? `Add ${plan.summary.added} learner${plan.summary.added === 1 ? '' : 's'} to ${className}`
                : `Merge ${plan.summary.merged} record${plan.summary.merged === 1 ? '' : 's'}`}
          </Button>
          <Button type="button" variant="ghost" onClick={leave} className="min-h-[48px]">Cancel</Button>
          <p className="theme-text-muted text-xs w-full sm:w-auto sm:ml-auto">
            {importConfirmationText(plan, className)}
          </p>
        </div>
      </footer>

      {sourcePage && (
        <ResponsiveModal onClose={() => setSourcePage(null)} labelledBy="source-page-title">
          <h2 id="source-page-title" className="theme-text font-black text-base">
            {sourcePage.row.fullName || 'This row'} — page {sourcePage.page.position}
          </h2>
          <p className="theme-text-muted text-xs mt-0.5">
            Row {(sourcePage.row.sourceRowIndex ?? 0) + 1} down the page.
          </p>
          {/* The strip's previewUrl was released when the scanner closed. */}
          <img src={sourcePage.page.dataUrl || sourcePage.page.previewUrl} alt={`Page ${sourcePage.page.position} of the class list`}
            className="w-full mt-3 rounded-radius-sm border theme-border" />
        </ResponsiveModal>
      )}

      <ConfirmDialog
        open={leaving}
        emphasis="cancel"
        title="Leave and lose this list?"
        message="These learners are not on your class list yet."
        confirmLabel="Leave"
        cancelLabel="Keep checking"
        onConfirm={onCancel}
        onCancel={() => setLeaving(false)}
      />
    </div>
  )
}
