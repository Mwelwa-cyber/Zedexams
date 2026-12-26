/**
 * ClassListWorkspace — the Class List for one class.
 *
 * THE SINGLE SOURCE OF TRUTH for who is in a class. The Class Register reads
 * this list; it does not keep a second, editable copy of anyone's name (§9).
 * Everything a teacher does to class membership happens here.
 *
 * Four ways in, because a teacher already has the list somewhere and should
 * not type it again (§7):
 *   Capture class list — photograph the pages of a written or printed register
 *   Import file        — Excel, CSV, Word table, PDF, images
 *   Paste names        — the fastest path for a list already in a message
 *   Add learner        — one child, by hand
 *
 * Desktop and tablet get ClassListTable (frozen columns, sticky header);
 * phones get ClassListMobileList (cards, bottom sheets). Both render from the
 * same view model, built once per change by classListCore.buildClassListView.
 *
 * The everyday filters — All, Girls, Boys, Missing details — sit beside the
 * search box where a teacher can reach them in one tap. The rarer ones
 * (enrolment status, needs review, possible duplicates) stay behind Filters.
 */

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { requirePaidTeacherAi } from '../../../engines/payment-engine/teacherDownloads'
import {
  subscribeRoster, addRosterEntry, updateRosterEntry, removeRosterEntry,
} from '../../../utils/classRoster'
import { recordsMissingLearner } from '../../../utils/classRecords'
import {
  buildClassListView, pageForLearnerNumber, planBulkStatusChange, sortLearners,
  CLASS_LIST_SORTS, ROWS_PER_PAGE_OPTIONS, DEFAULT_CLASS_LIST_FILTERS,
} from '../../../utils/classListCore'
import { buildRosterCsv } from '../../../utils/rosterImport'
import { LEARNER_STATUSES, isActiveLearner, learnerStatusLabel } from '../../../utils/learnerStatus'
import { localTodayIso, resolveTermInfo } from '../../../utils/attendanceCalendarResolver'
import { classDisplayName } from '../../../shared/schemas/classRegister'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ResponsiveModal from '../../../shared/components/ResponsiveModal'
import Skeleton from '../../../shared/components/Skeleton'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import ClassListTable, { updatedLabel } from './ClassListTable'
import ClassListMobileList from './ClassListMobileList'
import LearnerFormDialog from './LearnerFormDialog'
import { NewLearnerSyncModal, newLearnerScope } from '../../register'
import { downloadCsv } from '../services/classListDownload'
import {
  AlertTriangle, Camera, CheckCircle2, ChevronLeft, ChevronRight, ClipboardPaste,
  Download, Filter, Plus, Search, Upload, UserMinus, Users, X,
} from '../../../shared/icons/classListIcons'

/** "20:41" for today, "18 Jan, 20:41" otherwise. Always the 24-hour clock. */
function relativeTime(date) {
  if (!date) return null
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return sameDay ? time : `${date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}, ${time}`
}

/** A file name a teacher can find again: "Grade 3 class list.csv". */
export function classListFileName(className) {
  const safe = String(className ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  return `${safe || 'Class'} class list.csv`
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * The number beside each learner: the one written on the list, else their
 * place among the learners in the class now, which is how the marking lists
 * count. Searching or sorting does not change it.
 */
export function learnerNumbers(roster) {
  const numbers = new Map()
  let place = 0
  for (const learner of sortLearners(roster, 'list_order')) {
    if (isActiveLearner(learner)) place += 1
    numbers.set(learner.id, learner.learnerNumber || (isActiveLearner(learner) ? String(place) : '–'))
  }
  return numbers
}

/**
 * The four everyday views of a class list. One is always on, the way the tabs
 * of a paper register are: choosing Girls leaves Boys, not adds to it.
 */
const QUICK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'girls', label: 'Girls' },
  { key: 'boys', label: 'Boys' },
  { key: 'missing', label: 'Missing details' },
]

function quickFilterKey(filters) {
  if (filters.missingInfo) return 'missing'
  if (filters.gender === 'F') return 'girls'
  if (filters.gender === 'M') return 'boys'
  return 'all'
}

function applyQuickFilter(filters, key) {
  return {
    ...filters,
    gender: key === 'girls' ? 'F' : key === 'boys' ? 'M' : '',
    missingInfo: key === 'missing',
  }
}

function QuickFilter({ active, count, onClick, compact = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 inline-flex items-center gap-1.5 ${compact ? 'px-3' : 'px-4'} min-h-[44px] rounded-radius-pill border text-sm font-bold whitespace-nowrap ${
        active ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-card theme-border theme-text'
      }`}
    >
      {children}
      {count != null && <span className="tabular-nums opacity-80">{count}</span>}
    </button>
  )
}

/** A filter pill. Reads its own state aloud rather than relying on colour. */
function FilterChip({ active, count, onClick, children, tone = 'neutral' }) {
  const tones = {
    neutral: active ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-card theme-border theme-text-muted',
    warning: active ? 'bg-amber-500 text-white border-amber-500' : 'theme-card border-amber-300 text-amber-800',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-radius-pill border text-xs font-black ${tones[tone]}`}
    >
      {children}
      {count != null && <span className="tabular-nums opacity-80">{count}</span>}
    </button>
  )
}

/** What the group status window says, with the last day for a leaving status. */
function BulkStatusMessage({ plan, joinedLater, onDate }) {
  const { changing, unchanged, leftOn } = plan
  return (
    <>
      <p>
        {changing.length} of the {changing.length + unchanged.length} selected will change.
        {unchanged.length ? ` ${unchanged.length} already ${unchanged.length === 1 ? 'has' : 'have'} that status.` : ''}
        {' '}Past attendance is kept for every one of them.
      </p>
      {leftOn != null && (
        <div className="mt-3">
          <label htmlFor="bulk-left-on" className="block theme-text font-bold text-sm mb-1">Last day in class</label>
          <input id="bulk-left-on" type="date" value={leftOn} onChange={(e) => onDate(e.target.value)}
            className="w-full rounded-radius-sm border theme-border theme-card theme-text px-3 text-base min-h-[44px]" />
          <p className="text-xs mt-1" role={joinedLater ? 'alert' : undefined}>
            {joinedLater
              ? `${joinedLater.fullName} joined after this day. Check the date.`
              : 'After this day the register shows Not applicable.'}
          </p>
        </div>
      )}
    </>
  )
}

export default function ClassListWorkspace({
  register,
  onRosterChange,
  onCapture,
  onImportFile,
  onPasteNames,
  // Where the roster comes from. Always Firestore in the app; the mock-data
  // preview page and the tests pass their own so the real screen can be drawn
  // without a signed-in teacher.
  subscribe = subscribeRoster,
}) {
  const classId = register.id
  const className = classDisplayName(register)
  const { currentUser, userProfile, isAdmin } = useAuth()
  // Capture class list reads a photo with AI, which is for trial, Pro and Max
  // teachers (2026-12-21); others get the upgrade pop-up. The server refuses too.
  const handleCapture = () => {
    if (!requirePaidTeacherAi({ userProfile, isAdmin, tool: 'class_list' })) return
    if (typeof onCapture === 'function') onCapture()
  }
  const toast = useToast()
  const isMobile = useIsMobile()
  const filtersTop = useRef(null)
  const [pastFilters, setPastFilters] = useState(false)
  useEffect(() => {
    if (!isMobile || typeof IntersectionObserver === 'undefined') return undefined
    const seen = new IntersectionObserver(([mark]) => {
      setPastFilters(!mark.isIntersecting)
      // Everything below the top edge counts as seen, so one fast swipe from
      // above the filters to far below them is still noticed.
    }, { rootMargin: '0px 0px 1000000px 0px' })
    seen.observe(filtersTop.current)
    return () => seen.disconnect()
  }, [isMobile])

  const [roster, setRoster] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [lastSynced, setLastSynced] = useState(null)

  const [searchInput, setSearchInput] = useState('')
  // The list re-filters at React's leisure while typing stays responsive —
  // which is what a debounce is for on a phone that repaints 120 rows.
  const query = useDeferredValue(searchInput)
  const [filters, setFilters] = useState(DEFAULT_CLASS_LIST_FILTERS)
  const [sort, setSort] = useState('list_order')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [selecting, setSelecting] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [jumpTo, setJumpTo] = useState('')

  const [dialog, setDialog] = useState(null)      // { mode, learner }
  const [menuLearner, setMenuLearner] = useState(null)
  const [saving, setSaving] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [bulkConfirm, setBulkConfirm] = useState(null)
  const [syncTarget, setSyncTarget] = useState(null)
  const [showAddSheet, setShowAddSheet] = useState(false)

  // The official first day of the class's term, offered in the Add learner
  // form as a one-tap admission date. Null when the term is not on the
  // published calendar; the form then simply does not offer it.
  const termStartDate = useMemo(
    () => resolveTermInfo({ term: register.term, year: register.year })?.startDate || null,
    [register.term, register.year],
  )

  const onRosterChangeRef = useRef(onRosterChange)
  useEffect(() => { onRosterChangeRef.current = onRosterChange })

  useEffect(() => {
    setLoading(true)
    setLoadError(false)
    const unsub = subscribe(
      classId,
      (rows) => {
        setRoster(rows)
        setLoading(false)
        setLoadError(false)
        setLastSynced(new Date())
        onRosterChangeRef.current?.(rows.filter((r) => r.status === 'active').length)
      },
      (err) => {
        // Surfaced rather than swallowed: a dropped permission error here is
        // indistinguishable from an empty class, and once hid a real bug.
        console.warn('[ClassListWorkspace] subscribe failed', err)
        setLoading(false)
        setLoadError(true)
      },
    )
    return unsub
  }, [classId, subscribe])

  // A phone shows the whole class on the page itself.
  const rowsPerPage = isMobile ? 'all' : pageSize
  const view = useMemo(
    () => buildClassListView(roster, { filters: { ...filters, query }, sort, page, pageSize: rowsPerPage }),
    [roster, filters, query, sort, page, rowsPerPage],
  )
  const numberOf = useMemo(() => learnerNumbers(roster), [roster])

  // "40 learners" is the class as it is today, the number the register and
  // the class page give. Those who left stay on the list, and are said apart.
  const inClass = useMemo(() => {
    const now = roster.filter(isActiveLearner)
    return {
      total: now.length,
      girls: now.filter((l) => l.gender === 'F').length,
      boys: now.filter((l) => l.gender === 'M').length,
      missingPhone: now.filter((l) => !String(l.parentPhone ?? '').trim()).length,
      left: roster.length - now.length,
    }
  }, [roster])

  // Any change to what is being shown resets the page, so a teacher is never
  // left looking at page 4 of a one-page result.
  useEffect(() => { setPage(1) }, [query, filters, sort, pageSize])

  const selectedLearners = useMemo(
    () => roster.filter((l) => selectedIds.has(l.id)),
    [roster, selectedIds],
  )

  const toggleSelect = useCallback((id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }, [])

  const pageIds = view.rows.map((l) => l.id)
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))

  function toggleAll() {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allSelected) pageIds.forEach((id) => next.delete(id))
      else pageIds.forEach((id) => next.add(id))
      return next
    })
  }

  function clearSelection() {
    setSelectedIds(new Set())
    setSelecting(false)
  }

  function handleJump(e) {
    e.preventDefault()
    const hit = pageForLearnerNumber(
      view.visible.map((l) => ({ ...l, learnerNumber: numberOf.get(l.id) })), jumpTo, pageSize,
    )
    if (!hit) {
      toast.info(`No learner is numbered ${jumpTo} on this list.`)
      return
    }
    setPage(hit.page)
    toast.success(`${hit.learner.fullName} is on page ${hit.page}.`)
    setJumpTo('')
  }

  /**
   * Save the learner form. Resolves to `{ ok, keepOpen }` so the form knows
   * whether it is staying open for the next learner ("Save and add another").
   */
  async function handleSave(patch, { addAnother = false } = {}) {
    setSaving(true)
    try {
      if (dialog.mode === 'add') {
        const newId = await addRosterEntry(classId, currentUser.uid, patch)
        toast.success(`${patch.fullName} added to ${className}.`)
        // If this class already has marking records this term, offer to bring
        // the new learner into them — existing marks are never touched.
        let missing = []
        try {
          missing = await recordsMissingLearner(classId, newId, newLearnerScope(register))
        } catch (err) {
          console.warn('[ClassListWorkspace] record sync check failed', err)
        }
        // That offer is a question about THIS learner, so it comes first: the
        // form closes for it even when the teacher asked to add another.
        const keepOpen = addAnother && missing.length === 0
        if (!keepOpen) setDialog(null)
        if (missing.length > 0) setSyncTarget({ learner: { id: newId, ...patch }, records: missing })
        return { ok: true, keepOpen }
      }
      await updateRosterEntry(classId, dialog.learner.id, patch)
      toast.success('Learner updated.')
      setDialog(null)
      return { ok: true, keepOpen: false }
    } catch (err) {
      toast.error(`Could not save: ${err.message || 'unexpected error'}`)
      return { ok: false, keepOpen: false }
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmRecord(learner) {
    try {
      await updateRosterEntry(classId, learner.id, { needsReview: false, reviewReasons: [] })
      toast.success(`${learner.fullName} confirmed.`)
    } catch (err) {
      toast.error(`Could not confirm: ${err.message || 'unexpected error'}`)
    } finally {
      setMenuLearner(null)
    }
  }

  async function handleRemove() {
    try {
      await removeRosterEntry(classId, confirmRemove.id)
      toast.success('Learner removed from the class list.')
    } catch (err) {
      toast.error(`Could not remove: ${err.message || 'unexpected error'}`)
    } finally {
      setConfirmRemove(null)
    }
  }

  function openBulkConfirm(status) {
    const plan = planBulkStatusChange(selectedLearners, status)
    // Leaving needs a date, or the register guesses it from the last day marked.
    const needDate = plan.nextStatus !== 'active' && plan.changing.some((l) => !l.leftClassOn)
    setBulkConfirm({ ...plan, leftOn: needDate ? localTodayIso() : null })
  }

  async function applyBulk() {
    const { changing, nextStatus, leftOn } = bulkConfirm
    setSaving(true)
    let done = 0
    try {
      for (const learner of changing) {
        // A learner who already has a leaving date keeps it.
        const leftClassOn = leftOn && !learner.leftClassOn ? { leftClassOn: leftOn } : {}
        await updateRosterEntry(classId, learner.id, { status: nextStatus, ...leftClassOn })
        done += 1
      }
      toast.success(`${done} learner${done === 1 ? '' : 's'} set to ${learnerStatusLabel(nextStatus)}.`)
      clearSelection()
    } catch (err) {
      // An honest partial result: some rows changed, and saying "failed" would
      // send the teacher back to redo work that is already done.
      toast.error(`Changed ${done} of ${changing.length}. ${err.message || 'The rest could not be saved.'}`)
    } finally {
      setSaving(false)
      setBulkConfirm(null)
    }
  }

  function handleDownload() {
    // The whole list in list order, whatever is filtered on screen — a
    // download that silently left learners out would be a wrong record.
    downloadCsv(classListFileName(className), buildRosterCsv(sortLearners(roster, 'list_order')))
      .then(() => toast.success(`Downloaded ${plural(roster.length, 'learner')}.`))
      .catch(() => toast.error('Could not save the class list. Please try again.'))
  }

  // Somebody who joined after the last day typed: a slip to put right first.
  const joinedLater = bulkConfirm?.leftOn
    ? bulkConfirm.changing.find((l) => !l.leftClassOn && l.admissionDate > bulkConfirm.leftOn)
    : null

  const { counts } = view
  const quickKey = quickFilterKey(filters)
  // The quick filters have their own row; this counts only what is tucked
  // away behind the Filters button.
  const activeFilterCount = (filters.statuses.length ? 1 : 0)
    + (filters.needsReview ? 1 : 0) + (filters.duplicates ? 1 : 0)
  const anyFilterOn = activeFilterCount > 0 || quickKey !== 'all'
  const openAdd = () => setDialog({ mode: 'add', learner: null })

  const inputCls = 'rounded-radius-sm border theme-border theme-card theme-text px-3 text-sm min-h-[44px]'

  // ── the ways in ────────────────────────────────────────────────
  //
  // Add learner leads because it is what a teacher does on an ordinary day;
  // the three bulk routes are for the first day of a new class.
  const otherActions = [
    { key: 'import', label: 'Import from Excel', Icon: Upload, onClick: onImportFile, hint: 'Excel, CSV, PDF or a photo' },
    { key: 'paste', label: 'Paste names', Icon: ClipboardPaste, onClick: onPasteNames, hint: 'One learner per line' },
    { key: 'capture', label: 'Capture class list', Icon: Camera, onClick: handleCapture, hint: 'Photograph a written register' },
    { key: 'download', label: 'Download list', Icon: Download, onClick: handleDownload, hint: 'A file that opens in Excel', needsLearners: true },
  ]

  const syncedPill = (
    <span className="inline-flex items-center gap-1.5 rounded-radius-pill bg-emerald-50 text-emerald-800 border border-emerald-300 px-3 py-2 text-[13px] font-bold">
      <CheckCircle2 size={14} aria-hidden="true" />
      Linked to Class Register{lastSynced && !isMobile ? ` · updated ${relativeTime(lastSynced)}` : ''}
    </span>
  )

  const summaryLine = counts.total > 0 && (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm theme-text-muted" data-testid="class-list-summary">
      <span className="font-bold theme-text">{plural(inClass.total, 'learner')}</span>
      {inClass.left > 0 && <span>+ {inClass.left} who left</span>}
      <span>{plural(inClass.girls, 'girl')}</span>
      <span>{plural(inClass.boys, 'boy')}</span>
      {inClass.missingPhone > 0 && <span>{inClass.missingPhone} missing a parent phone</span>}
    </p>
  )

  return (
    <div className="space-y-4">
      {/* ── who this list belongs to ── */}
      <p className="theme-text-muted text-sm">
        {register.year} Academic Year
        {register.school ? ` · ${register.school}` : ''}
        {register.classTeacherName ? ` · Class teacher: ${register.classTeacherName}` : ''}
      </p>

      {/* ── the ways in ── */}
      {isMobile ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {!loading && !loadError && (
            <Button type="button" onClick={openAdd} className="w-full justify-center min-h-[48px]"
              leadingIcon={<Plus size={18} aria-hidden="true" />}>
              Add learner
            </Button>
          )}
          {syncedPill}
          <Link to={`/teacher/register/${classId}/attendance`} className="theme-accent-text text-[13px] font-black underline min-h-[44px] inline-flex items-center">
            Open the register
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" onClick={openAdd} leadingIcon={<Plus size={16} aria-hidden="true" />}>
            Add learner
          </Button>
          {otherActions.map(({ key, label, Icon, onClick, needsLearners }) => (
            <Button key={key} type="button" variant="secondary" onClick={onClick}
              disabled={needsLearners && counts.total === 0}
              leadingIcon={<Icon size={16} aria-hidden="true" />}>
              {label}
            </Button>
          ))}
          <span className="flex-1" />
          {syncedPill}
          <Link to={`/teacher/register/${classId}/attendance`} className="theme-accent-text text-sm font-black underline">
            Open the register
          </Link>
        </div>
      )}

      {/* ── search, quick filters, more filters ── */}
      <span ref={filtersTop} aria-hidden="true" className="block h-px" />
      <div className="space-y-2 sticky top-[env(safe-area-inset-top,0px)] z-20 theme-bg-subtle -mx-1 px-1 py-2 rounded-radius-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} aria-hidden="true"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 theme-text-muted pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isMobile ? 'Search learners' : 'Search by name, admission number or phone'}
              aria-label="Search learners"
              className={`${inputCls} w-full pl-10 ${isMobile ? 'text-base min-h-[46px]' : ''}`}
            />
          </div>
          {!isMobile && QUICK_FILTERS.map((f) => (
            <QuickFilter key={f.key} active={quickKey === f.key}
              count={f.key === 'missing' && counts.missingInfo > 0 ? counts.missingInfo : null}
              onClick={() => setFilters((cur) => applyQuickFilter(cur, f.key))}>
              {f.label}
            </QuickFilter>
          ))}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-label={isMobile ? 'More filters' : undefined}
            className={`${inputCls} inline-flex items-center gap-1.5 font-bold shrink-0 ${isMobile ? 'min-h-[46px]' : ''}`}
          >
            <Filter size={16} aria-hidden="true" />
            {!isMobile && 'More filters'}
            {activeFilterCount > 0 && (
              <span className="theme-accent-fill theme-on-accent rounded-radius-pill px-1.5 text-[11px] tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {isMobile && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Show">
            {QUICK_FILTERS.map((f) => (
              <QuickFilter key={f.key} compact active={quickKey === f.key}
                count={f.key === 'missing' && counts.missingInfo > 0 ? counts.missingInfo : null}
                onClick={() => setFilters((cur) => applyQuickFilter(cur, f.key))}>
                {f.label}
              </QuickFilter>
            ))}
          </div>
        )}

        {showFilters && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {LEARNER_STATUSES.filter((s) => !s.adminOnly || isAdmin).map((s) => (
              <FilterChip
                key={s.value}
                active={filters.statuses.includes(s.value)}
                count={counts[s.value]}
                onClick={() => setFilters((f) => ({
                  ...f,
                  statuses: f.statuses.includes(s.value)
                    ? f.statuses.filter((v) => v !== s.value)
                    : [...f.statuses, s.value],
                }))}
              >
                {s.label}
              </FilterChip>
            ))}
            <FilterChip tone="warning" active={filters.needsReview} count={counts.needsReview}
              onClick={() => setFilters((f) => ({ ...f, needsReview: !f.needsReview }))}>
              Needs review
            </FilterChip>
            <FilterChip tone="warning" active={filters.duplicates} count={counts.duplicates}
              onClick={() => setFilters((f) => ({ ...f, duplicates: !f.duplicates }))}>
              Possible duplicates
            </FilterChip>
            {anyFilterOn && (
              <button type="button" onClick={() => setFilters(DEFAULT_CLASS_LIST_FILTERS)}
                className="shrink-0 inline-flex items-center gap-1 px-3 min-h-[44px] text-xs font-black theme-text-muted">
                <X size={14} aria-hidden="true" /> Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── standing warnings ── */}
      {counts.duplicates > 0 && !filters.duplicates && (
        <button type="button" onClick={() => { setShowFilters(true); setFilters((f) => ({ ...f, duplicates: true })) }}
          className="w-full flex items-center gap-2 rounded-radius-sm border border-amber-300 bg-amber-50 px-3 py-2.5 text-left min-h-[44px]">
          <AlertTriangle size={16} className="text-amber-700 shrink-0" aria-hidden="true" />
          <span className="text-amber-900 text-sm font-bold flex-1">
            {counts.duplicates} learner{counts.duplicates === 1 ? '' : 's'} may be recorded twice
          </span>
          <span className="text-amber-900 text-xs font-black underline">Review</span>
        </button>
      )}

      {/* ── bulk action bar ── */}
      {selectedIds.size > 0 && (
        <div role="region" aria-label="Bulk actions"
          className="flex flex-wrap items-center gap-2 rounded-radius-sm theme-card border theme-border px-3 py-2 sticky top-16 z-20">
          <span className="theme-text text-sm font-black">
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap gap-2 ml-auto">
            {LEARNER_STATUSES.filter((s) => !s.adminOnly || isAdmin).filter((s) => s.value !== 'active').map((s) => (
              <Button key={s.value} type="button" size="sm" variant="secondary"
                leadingIcon={<UserMinus size={14} aria-hidden="true" />}
                onClick={() => openBulkConfirm(s.value)}>
                Mark {s.label.toLowerCase()}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={clearSelection}>Clear</Button>
          </div>
        </div>
      )}

      {/* ── the list ── */}
      {loading ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 rounded-radius-sm" />)}</div>
      ) : loadError ? (
        <div role="alert" className="theme-card border border-red-300 rounded-radius-md p-6 text-center">
          <p className="theme-text font-black">Couldn’t load this class list</p>
          <p className="theme-text-muted text-sm mt-1">
            Something went wrong reading the learners. Refresh the page, and if it keeps
            happening let support know.
          </p>
        </div>
      ) : counts.total === 0 ? (
        <div className="theme-card border theme-border rounded-radius-lg p-8 text-center">
          <span className="inline-grid place-items-center w-14 h-14 rounded-radius-md theme-bg-subtle theme-text-muted mx-auto">
            <Users size={26} aria-hidden="true" />
          </span>
          <p className="theme-text font-black text-lg mt-3">No learners yet</p>
          <p className="theme-text-muted text-sm mt-1 max-w-md mx-auto">
            Photograph the pages of your written register, upload a file, paste a list of
            names, or add learners one at a time. You only have to do this once — the
            register, results and reports all read this list.
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-4">
            <Button type="button" onClick={handleCapture} leadingIcon={<Camera size={16} aria-hidden="true" />}>
              Capture class list
            </Button>
            <Button type="button" variant="secondary" onClick={onPasteNames}
              leadingIcon={<ClipboardPaste size={16} aria-hidden="true" />}>
              Paste names
            </Button>
            <Button type="button" variant="secondary" onClick={onImportFile}
              leadingIcon={<Upload size={16} aria-hidden="true" />}>
              Import from Excel
            </Button>
          </div>
        </div>
      ) : view.visible.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-8 text-center">
          <p className="theme-text font-black">No learner matches these filters</p>
          <p className="theme-text-muted text-sm mt-1">
            {counts.total} {counts.total === 1 ? 'name is' : 'names are'} on this class list.
          </p>
          <Button type="button" size="sm" variant="ghost" className="mt-3"
            onClick={() => { setFilters(DEFAULT_CLASS_LIST_FILTERS); setSearchInput('') }}>
            Clear search and filters
          </Button>
        </div>
      ) : isMobile ? (
        <>
          <div className="flex items-center gap-2">
            <p className="theme-text-muted text-[13px] tabular-nums flex-1 min-w-0">
              <span className="font-black theme-text">{plural(inClass.total, 'learner')}</span>
              {inClass.left > 0 ? ` + ${inClass.left} who left` : ''}
              {` · ${plural(inClass.girls, 'girl')} · ${plural(inClass.boys, 'boy')}`}
              {view.visible.length !== counts.total ? ` · showing ${view.visible.length}` : ''}
            </p>
            <button type="button" onClick={() => setSelecting((v) => !v)}
              className="text-[13px] font-black theme-text-muted min-h-[44px] px-1">
              {selecting ? 'Done' : 'Select'}
            </button>
            <button type="button" onClick={() => setShowAddSheet(true)}
              className="text-[13px] font-black theme-accent-text min-h-[44px] px-1">
              Import
            </button>
          </div>
          <ClassListMobileList
            rows={view.rows}
            numberOf={numberOf}
            selecting={selecting}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onEdit={(learner) => setDialog({ mode: 'edit', learner })}
            onOpenMenu={setMenuLearner}
          />
          {inClass.missingPhone > 0 && (
            <p className="theme-text-muted text-xs">{inClass.missingPhone} missing a parent phone</p>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="theme-text-muted text-xs font-bold tabular-nums">
              Showing {view.rangeStart}–{view.rangeEnd} of {view.visible.length}
            </p>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-black theme-text-muted">
                Sort
                <select value={sort} onChange={(e) => setSort(e.target.value)}
                  className={`${inputCls} font-bold`} aria-label="Sort learners">
                  {CLASS_LIST_SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              <form onSubmit={handleJump} className="flex items-center gap-1.5">
                <label htmlFor="jump-to-learner" className="text-xs font-black theme-text-muted">Go to no.</label>
                <input id="jump-to-learner" value={jumpTo} onChange={(e) => setJumpTo(e.target.value)}
                  inputMode="numeric" className={`${inputCls} w-20`} placeholder="24" />
              </form>
            </div>
          </div>
          <ClassListTable
            rows={view.rows}
            numberOf={numberOf}
            duplicateIds={view.duplicateIds}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleAll={toggleAll}
            allSelected={allSelected}
            onEdit={(learner) => setDialog({ mode: 'edit', learner })}
            onOpenMenu={(learner) => setMenuLearner(learner)}
            sort={sort}
            onSort={setSort}
          />
          {summaryLine}
        </>
      )}

      {/* ── pagination ── */}
      {view.pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-xs font-black theme-text-muted">
            Rows per page
            <select value={String(pageSize)} onChange={(e) => {
              const v = e.target.value
              setPageSize(v === 'all' ? 'all' : Number(v))
            }} className={`${inputCls} font-bold`}>
              {ROWS_PER_PAGE_OPTIONS.map((n) => (
                <option key={String(n)} value={String(n)}>{n === 'all' ? 'All' : n}</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1">
            <button type="button" disabled={view.page <= 1} onClick={() => setPage((p) => p - 1)}
              aria-label="Previous page"
              className="w-11 h-11 grid place-items-center rounded-radius-sm border theme-border theme-card theme-text disabled:opacity-30">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="text-xs font-black theme-text-muted tabular-nums px-2">
              Page {view.page} of {view.pageCount}
            </span>
            <button type="button" disabled={view.page >= view.pageCount} onClick={() => setPage((p) => p + 1)}
              aria-label="Next page"
              className="w-11 h-11 grid place-items-center rounded-radius-sm border theme-border theme-card theme-text disabled:opacity-30">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* ── phone: Add learner again, once the button at the top has scrolled
          away. Before that it would only cover the filters. ── */}
      {isMobile && !loading && !loadError && pastFilters && (
        <div className="cl-addbar">
          <Button type="button" onClick={openAdd} className="w-full justify-center min-h-[54px] text-base"
            leadingIcon={<Plus size={18} aria-hidden="true" />}>
            Add learner
          </Button>
        </div>
      )}

      {/* ── dialogs ──
          Inside a `contents` wrapper so the page's vertical spacing rule does
          not push the full-screen layers down by a row gap. */}
      <div className="contents">
      {showAddSheet && (
        <ResponsiveModal onClose={() => setShowAddSheet(false)} labelledBy="add-learners-title">
          <div className="px-5 pt-5 pb-5 sm:px-6">
          <h2 id="add-learners-title" className="theme-text font-black text-base pr-10">Import or download</h2>
          <p className="theme-text-muted text-xs mt-0.5">You check every name before anything is saved.</p>
          <div className="mt-3 divide-y divide-[var(--border)]">
            {otherActions.map(({ key, label, Icon, onClick, hint, needsLearners }) => (
              <button key={key} type="button"
                disabled={needsLearners && counts.total === 0}
                onClick={() => { setShowAddSheet(false); onClick?.() }}
                className="w-full flex items-center gap-3 text-left px-1 py-3 min-h-[56px] disabled:opacity-40">
                <span className="shrink-0 w-10 h-10 rounded-radius-sm grid place-items-center theme-bg-subtle theme-text">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block theme-text text-sm font-bold">{label}</span>
                  <span className="block theme-text-muted text-xs">{hint}</span>
                </span>
              </button>
            ))}
          </div>
          </div>
        </ResponsiveModal>
      )}

      {dialog && (
        <LearnerFormDialog
          mode={dialog.mode}
          learner={dialog.learner}
          className={className}
          isAdmin={isAdmin}
          saving={saving}
          termStartDate={termStartDate}
          onSave={handleSave}
          onClose={() => setDialog(null)}
        />
      )}

      {menuLearner && (
        <ResponsiveModal onClose={() => setMenuLearner(null)} labelledBy="learner-menu-title">
          <div className="px-5 pt-5 pb-5 sm:px-6">
          <h2 id="learner-menu-title" className="theme-text font-black text-base pr-10">{menuLearner.fullName}</h2>
          <p className="theme-text-muted text-xs mt-0.5">
            {menuLearner.admissionNumber || 'No admission number'} · {learnerStatusLabel(menuLearner.status)}
            {updatedLabel(menuLearner) ? ` · Updated ${updatedLabel(menuLearner)}` : ''}
          </p>
          <div className="mt-3 divide-y divide-[var(--border)]">
            {[
              { label: 'Edit learner', onClick: () => { setDialog({ mode: 'edit', learner: menuLearner }); setMenuLearner(null) } },
              menuLearner.needsReview
                ? { label: 'Confirm this record', onClick: () => handleConfirmRecord(menuLearner) }
                : null,
              { label: 'Record that they have left', onClick: () => { setDialog({ mode: 'leave', learner: menuLearner }); setMenuLearner(null) } },
              { label: 'Remove from class list', danger: true, onClick: () => { setConfirmRemove(menuLearner); setMenuLearner(null) } },
            ].filter(Boolean).map((item) => (
              <button key={item.label} type="button" onClick={item.onClick}
                className={`w-full text-left px-1 py-3 min-h-[48px] text-sm font-bold ${item.danger ? 'text-red-600' : 'theme-text'}`}>
                {item.label}
              </button>
            ))}
          </div>
          </div>
        </ResponsiveModal>
      )}

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove this learner from the class list?"
        message={confirmRemove
          ? `${confirmRemove.fullName} will be taken off ${className}. Attendance and marks already recorded keep their snapshot — but if this learner has simply left the class, record their departure instead so the register shows Not applicable rather than losing them.`
          : ''}
        confirmLabel="Remove"
        onConfirm={handleRemove}
        onCancel={() => setConfirmRemove(null)}
      />

      <ConfirmDialog
        open={Boolean(bulkConfirm)}
        title={bulkConfirm ? `Mark ${bulkConfirm.changing.length} learner${bulkConfirm.changing.length === 1 ? '' : 's'} as ${learnerStatusLabel(bulkConfirm.nextStatus)}?` : ''}
        message={bulkConfirm
          ? <BulkStatusMessage plan={bulkConfirm} joinedLater={joinedLater}
            onDate={(leftOn) => setBulkConfirm((b) => ({ ...b, leftOn }))} />
          : ''}
        confirmLabel="Apply"
        confirmDisabled={bulkConfirm?.leftOn != null && (!bulkConfirm.leftOn || Boolean(joinedLater))}
        loading={saving}
        onConfirm={applyBulk}
        onCancel={() => setBulkConfirm(null)}
      />

      {syncTarget && (
        <NewLearnerSyncModal
          register={register}
          learner={syncTarget.learner}
          records={syncTarget.records}
          onClose={() => setSyncTarget(null)}
          onDone={() => setSyncTarget(null)}
        />
      )}
      </div>
    </div>
  )
}
