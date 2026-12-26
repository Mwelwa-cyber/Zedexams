/**
 * MarkAttendanceView — marking one day's register for a class of 80 or more.
 *
 * EXCEPTION-FIRST (§11). In a Zambian classroom nearly everybody is present
 * nearly every day, so the workflow is: press Mark all present once, then
 * touch only the four children who are not. Tapping eighty-six buttons to
 * record eighty-two present learners is the thing this screen exists to
 * abolish, and every other decision here follows from it — the progress bar
 * says how much of the class is done, the filters lead with Unmarked and
 * Absent, and Undo is always one press away.
 *
 * FIVE BUTTONS, IN WORDS. Each learner carries Present, Absent, Sick, Late and
 * Excused on the row itself. Late and Excused used to sit behind a More menu,
 * which made the two marks a teacher needs on a wet Monday the two that took
 * three taps. Tap one to mark; tap it again to take the mark off. Only "Not
 * applicable" and the note stay behind More — they are rare, and a sixth
 * button does not fit a phone.
 *
 * UNMARKED IS NOT ABSENT, anywhere, ever. A learner nobody has marked is a
 * piece of paperwork that is not finished; a learner marked absent is a
 * statement about a child. They are counted separately, coloured differently
 * (an unmarked row stays amber until it is dealt with), filtered separately,
 * and the summary and the printed register keep them apart. Collapsing the
 * two would silently accuse every child on a day the teacher ran out of time.
 *
 * Three ways to work, and the teacher chooses:
 *   list         — scroll the class (the default everywhere)
 *   one-by-one   — one learner filling the screen, for calling the roll
 *   keyboard     — P/A/S/L/E and Delete on a desktop, one row at a time
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { daysNotFinished, learnersAwayNow } from '../../lib/attendanceInsights'
import { markableLearnersOn } from '../../lib/attendanceDayCore'
import { weekNumberOf } from '../../lib/registerWeeksCore'
import {
  ATTENDANCE_ERROR_MESSAGES, ATTENDANCE_STATUS_ORDER, ATTENDANCE_STATUSES,
} from '../../../../utils/attendanceConstants'
import { learnerMatchesQuery } from '../../../../utils/classListCore'
import {
  formatDateLong, nearestMarkableDate, registerDays,
} from '../../../../utils/attendanceCalendarResolver'
import { useToast } from '../../../../shared/components/Toast'
import Button from '../../../../shared/components/Button'
import useIsMobile from '../../../../shared/hooks/useIsMobile'
import {
  AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight,
  CloudOff, MoreVertical, Search, Undo2,
} from '../../../../shared/icons/classListIcons'

const BLOCK_REASON_COPY = {
  future: 'This date is in the future — the register opens on the day.',
  non_teaching: 'This is not a scheduled teaching day, so there is nothing to mark.',
  locked: 'This term’s register is locked. Only ZedExams support can reopen it.',
  outside_term: 'This date falls outside the selected term.',
  no_day: 'Pick a date inside the term to mark the register.',
}

const SAVE_STATE_COPY = {
  idle: null,
  dirty: { label: 'Saved on this device — waiting to synchronise', tone: 'theme-text-muted' },
  saving: { label: 'Synchronising…', tone: 'theme-text-muted' },
  saved: { label: 'All changes saved', tone: 'text-emerald-700', ok: true },
  offline: { label: 'Saved on this device — will synchronise when you are back online', tone: 'text-amber-700', offline: true },
  rejected: { label: 'Some changes were rejected by the server', tone: 'text-red-700' },
  conflict: { label: 'Two devices marked the same learner. Choose which mark to keep.', tone: 'text-amber-700' },
  error: { label: 'Save failed', tone: 'text-red-700' },
}

/** The five marks on every row; "Not applicable" stays behind More (§11). */
const ROW_STATUSES = ['present', 'absent', 'sick', 'late', 'excused']

/** Desktop keyboard shortcuts. Delete/Backspace clears (§11). */
const KEY_TO_STATUS = {
  p: 'present', a: 'absent', s: 'sick', l: 'late', e: 'excused', n: 'not_applicable',
}

const ROW_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'unmarked', label: 'Unmarked' },
  { value: 'absent', label: 'Absent' },
  { value: 'sick', label: 'Sick' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'edited', label: 'Recently edited' },
]

/** 'Bwalya Banda' → 'BB'. Two letters at most, so the circle never overflows. */
function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  const first = words[0][0] || ''
  const last = words.length > 1 ? words[words.length - 1][0] || '' : ''
  return `${first}${last}`.toUpperCase()
}

/** 24-hour clock, the way every time on this platform is written. */
function clockTime(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** 'Present' / 'No mark' — one side of a conflict, in a word. */
function markWord(record) {
  return ATTENDANCE_STATUSES[record?.status]?.label || 'No mark'
}

/**
 * Two of the teacher's devices marked the same learner differently. Each one
 * is shown with both marks, and pressing a mark keeps it.
 */
function ConflictRows({ issue, nameOf, onResolve }) {
  const button = 'min-h-[44px] px-3 rounded-radius-sm border border-amber-400 bg-white text-amber-950 text-[13px] font-black text-left'
  return (
    <ul className="space-y-2">
      {issue.rows.map(({ learnerId, mine, theirs }) => (
        <li key={learnerId} className="space-y-1">
          <span className="block font-black text-sm">{nameOf(learnerId)}</span>
          <span className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => onResolve(issue.date, 'mine', learnerId)}
              aria-label={`Keep ${markWord(mine)} from this device for ${nameOf(learnerId)}`}>
              This device: {markWord(mine)}
            </button>
            <button type="button" className={button} onClick={() => onResolve(issue.date, 'theirs', learnerId)}
              aria-label={`Keep ${markWord(theirs)} from the other device for ${nameOf(learnerId)}`}>
              Other device: {markWord(theirs)}
            </button>
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * One quiet line above the class: earlier days with marks missing, and
 * learners who have been away for days. Closed it is a single row, because the
 * first learner to mark has to stay near the top of a phone; opened it gives
 * the days to go to and the numbers to call. Nothing to say, nothing shown.
 */
function DayNotes({ unfinished, away, onOpenDay }) {
  const [open, setOpen] = useState(false)
  if (!unfinished.length && !away.length) return null
  const shown = unfinished.slice(-5).reverse()
  const summary = [
    unfinished.length > 0 && `${unfinished.length} earlier day${unfinished.length === 1 ? '' : 's'} not finished`,
    away.length > 0 && `${away.length} away 3 days or more`,
  ].filter(Boolean).join(' · ')
  return (
    <section aria-label="Worth a look" className="theme-card border theme-border rounded-radius-sm">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="w-full flex items-center gap-2 px-3 min-h-[44px] text-left theme-text text-[13px] font-bold">
        <span className="flex-1 min-w-0">{summary}</span>
        <span className="shrink-0 theme-accent-text font-black">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-3 text-sm theme-text">
          {unfinished.length > 0 && (
            <div>
              <p className="font-bold">Days with marks missing</p>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {shown.map((day) => (
                  <button key={day.date} type="button" onClick={() => onOpenDay(day.date)}
                    className="min-h-[44px] px-3 rounded-radius-sm border theme-border theme-accent-text text-[13px] font-black">
                    {formatDateLong(day.date)}
                  </button>
                ))}
              </div>
              {unfinished.length > shown.length && (
                <p className="theme-text-muted text-xs mt-1.5">
                  And {unfinished.length - shown.length} before that. The Register Grid shows them all.
                </p>
              )}
            </div>
          )}
          {away.length > 0 && (
            <div>
              <p className="font-bold">Away 3 days or more</p>
              <ul className="mt-0.5">
                {away.map(({ learner, days: n }) => (
                  <li key={learner.id} className="flex flex-wrap items-center gap-x-3 min-h-[44px]">
                    <span>{learner.fullName}, {n} days</span>
                    {learner.parentPhone && (
                      <a href={`tel:${String(learner.parentPhone).replace(/[^\d+]/g, '')}`}
                        className="inline-flex items-center min-h-[44px] theme-accent-text font-black underline">
                        Call {learner.parentPhone}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function StatusButton({ status, active, onClick, disabled, learnerName, compact }) {
  const cfg = ATTENDANCE_STATUSES[status]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      // The accessible name carries the learner, so a screen reader moving
      // through eighty-six "Present" buttons can tell them apart.
      aria-label={`${cfg.label} — ${learnerName}`}
      className={`rounded-radius-sm border font-black transition-colors disabled:opacity-40 ${
        compact
          ? 'h-12 px-0 flex flex-col items-center justify-center gap-px'
          : 'h-10 min-w-[84px] px-2.5 text-[13px]'
      } ${active ? cfg.activeClass : 'theme-card theme-border theme-text-muted'}`}
    >
      {compact ? (
        <>
          <span aria-hidden="true" className="text-base leading-none">{cfg.symbol}</span>
          <span aria-hidden="true" className="text-[10px] leading-tight">{cfg.label}</span>
        </>
      ) : cfg.label}
    </button>
  )
}

/**
 * The rare things: Not applicable, a note, and taking a mark off. The trigger
 * carries aria-haspopup + aria-expanded and the menu closes on Escape, which
 * is what the Android back button looks for before it leaves the page.
 */
function MoreMenu({ learner, status, hasNote, onStatus, onToggleNote, disabled }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const notApplicable = status === 'not_applicable'
  const cfg = ATTENDANCE_STATUSES.not_applicable

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More attendance options for ${learner.fullName}`}
        className={`h-10 min-w-[40px] px-2 grid place-items-center rounded-radius-sm border text-xs font-black disabled:opacity-40 ${
          notApplicable ? cfg.activeClass : 'theme-card theme-border theme-text-muted'
        }`}
      >
        {notApplicable ? cfg.shortLabel : <MoreVertical size={16} aria-hidden="true" />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-56 theme-card border theme-border rounded-radius-sm shadow-lg py-1">
          <button type="button" role="menuitem"
            onClick={() => { onStatus(learner.id, notApplicable ? null : 'not_applicable'); setOpen(false) }}
            className="w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-bold theme-text hover:theme-bg-subtle">
            <span className="inline-block w-5 font-black">{cfg.symbol}</span>
            {cfg.label}
          </button>
          <button type="button" role="menuitem"
            onClick={() => { onToggleNote(); setOpen(false) }}
            disabled={!status}
            className="w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-bold theme-text hover:theme-bg-subtle disabled:opacity-40">
            <span aria-hidden="true" className="inline-block w-5">✎</span>
            {hasNote ? 'Edit note' : 'Add a note'}
          </button>
          <button type="button" role="menuitem"
            onClick={() => { onStatus(learner.id, null); setOpen(false) }}
            disabled={!status}
            className="w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-bold theme-text-muted hover:theme-bg-subtle disabled:opacity-40 border-t theme-border">
            Clear status
          </button>
        </div>
      )}
    </div>
  )
}

/** One learner, in list mode. Memoised so marking one does not repaint 86. */
function LearnerRow({
  learner, position, record, onStatus, onNote, disabled, pending, focused, onFocus, compact,
}) {
  const status = record?.status || null
  const [noteOpen, setNoteOpen] = useState(Boolean(record?.note))
  const cfg = status ? ATTENDANCE_STATUSES[status] : null

  const buttons = ROW_STATUSES.map((s) => (
    <StatusButton key={s} status={s} active={status === s} disabled={disabled}
      learnerName={learner.fullName} compact={compact}
      onClick={() => onStatus(learner.id, status === s ? null : s)} />
  ))
  const more = (
    <MoreMenu learner={learner} status={status} hasNote={Boolean(record?.note)}
      onStatus={onStatus} onToggleNote={() => setNoteOpen((v) => !v)} disabled={disabled} />
  )
  const note = noteOpen && status && (
    <input
      type="text"
      value={record?.note || ''}
      onChange={(e) => onNote(learner.id, e.target.value)}
      disabled={disabled}
      maxLength={200}
      placeholder="Note — e.g. sick note received"
      aria-label={`Note for ${learner.fullName}`}
      className="w-full rounded-radius-sm border theme-border theme-card theme-text px-2.5 py-2 text-sm min-h-[44px]"
    />
  )
  const notSynced = pending && (
    <span className="text-amber-700 text-[11px] font-black">Not yet synchronised</span>
  )

  // Phone: one card per learner — name on top, five big buttons underneath.
  if (compact) {
    return (
      <li
        onFocus={onFocus}
        onClick={onFocus}
        data-unmarked={status ? undefined : 'true'}
        className={`rounded-radius-lg border p-3 space-y-2.5 ${
          status ? 'theme-card theme-border' : 'bg-amber-50 border-amber-300'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="flex-1 min-w-0">
            <span className="block theme-text font-bold text-[15px] truncate">
              <span className="tabular-nums">{position}.</span> {learner.fullName}
            </span>
            {record?.note && <span className="block theme-accent-text text-xs truncate">{record.note}</span>}
          </span>
          <span className={`shrink-0 text-xs font-black ${status ? 'theme-text-muted' : 'text-amber-700'}`}>
            {cfg ? cfg.label : 'Not marked'}
          </span>
          {more}
        </div>
        <div role="group" aria-label={`Attendance for ${learner.fullName}`} className="grid grid-cols-5 gap-1.5">
          {buttons}
        </div>
        {notSynced}
        {note}
      </li>
    )
  }

  return (
    <li
      onFocus={onFocus}
      onClick={onFocus}
      data-unmarked={status ? undefined : 'true'}
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 lg:px-5 py-2 border-b theme-border last:border-b-0 first:rounded-t-[var(--radius-lg)] last:rounded-b-[var(--radius-lg)] ${
        focused ? 'ring-1 ring-inset ring-current/20' : ''
      } ${status ? (focused ? 'theme-bg-subtle' : '') : 'bg-amber-50'}`}
    >
      <span className="w-6 shrink-0 theme-text-muted text-xs font-black tabular-nums text-right">{position}</span>
      <span aria-hidden="true"
        className="hidden lg:grid w-9 h-9 shrink-0 place-items-center rounded-full theme-bg-subtle theme-text text-xs font-black">
        {initialsOf(learner.fullName)}
      </span>
      <span className="flex-1 min-w-[140px]">
        <span className="block theme-text font-bold text-[15px] truncate">{learner.fullName}</span>
        <span className="block theme-text-muted text-xs tabular-nums truncate">
          {learner.admissionNumber || 'No admission number'}
        </span>
        {record?.note && <span className="block theme-accent-text text-xs truncate">{record.note}</span>}
      </span>

      {notSynced}

      <span role="group" aria-label={`Attendance for ${learner.fullName}`} className="flex items-center gap-1.5 shrink-0">
        {buttons}
        {more}
      </span>

      {note}
    </li>
  )
}

// Memoised: marking one learner must not repaint the other eighty-five.
const MemoLearnerRow = memo(LearnerRow)

export default function MarkAttendanceView({ registerHook, canMark }) {
  const {
    roster, termInfo, days, daysWithRecords, todayIso,
    selectedDate, setSelectedDate, displayedRecords,
    setStatus, setNote, markAllPresent, undoLast, canUndo,
    saveState, pendingCount, pendingLearnerIds, syncIssues, retry, saveNow, hydrated,
    remoteEditNotice, dismissRemoteEditNotice,
    resolveConflict, retryRejected, discardRejected,
  } = registerHook

  const toast = useToast()
  const isMobile = useIsMobile()
  const [search, setSearch] = useState('')
  const [rowFilter, setRowFilter] = useState('all')
  const [mode, setMode] = useState('list')        // 'list' | 'one'
  const [oneIndex, setOneIndex] = useState(0)
  const [focusedId, setFocusedId] = useState(null)
  const [correctionReason, setCorrectionReason] = useState('')
  const [recentlyEdited, setRecentlyEdited] = useState(() => new Set())
  const [oneNoteOpen, setOneNoteOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false) // phones: find, filter, date
  // Past days this teacher started marking on this visit. Filling in a day that
  // was missed is not correcting it, so no reason is asked for.
  const [startedDays, setStartedDays] = useState(() => new Set())

  const nameOf = useCallback(
    (learnerId) => roster.find((l) => l.id === learnerId)?.fullName || learnerId,
    [roster],
  )

  const isPastDate = selectedDate && selectedDate < todayIso
  const dayHasMarks = useMemo(
    () => Object.values(displayedRecords).some((record) => record?.status),
    [displayedRecords],
  )
  const correcting = Boolean(isPastDate && dayHasMarks && !startedDays.has(selectedDate))
  const markOpts = useMemo(() => (correcting ? { correctionReason } : {}), [correcting, correctionReason])
  const noteStarted = useCallback(() => {
    if (isPastDate && !dayHasMarks) setStartedDays((prev) => new Set(prev).add(selectedDate))
  }, [isPastDate, dayHasMarks, selectedDate])

  /** Learners enrolled on this date, in register order. */
  const eligible = useMemo(
    () => markableLearnersOn(roster, selectedDate, termInfo).sort((a, b) => (a.order || 0) - (b.order || 0)),
    [roster, selectedDate, termInfo],
  )

  const counts = useMemo(() => {
    const c = Object.fromEntries(ATTENDANCE_STATUS_ORDER.map((s) => [s, 0]))
    c.unmarked = 0
    for (const learner of eligible) {
      const status = displayedRecords[learner.id]?.status
      // An unmarked learner is counted as unmarked — never folded into absent.
      if (status && status in c) c[status] += 1
      else c.unmarked += 1
    }
    c.total = eligible.length
    c.marked = eligible.length - c.unmarked
    return c
  }, [eligible, displayedRecords])

  const visible = useMemo(() => {
    let rows = eligible
    if (rowFilter === 'unmarked') rows = rows.filter((l) => !displayedRecords[l.id]?.status)
    else if (rowFilter === 'absent') rows = rows.filter((l) => displayedRecords[l.id]?.status === 'absent')
    else if (rowFilter === 'sick') rows = rows.filter((l) => displayedRecords[l.id]?.status === 'sick')
    else if (rowFilter === 'needs_review') rows = rows.filter((l) => l.needsReview)
    else if (rowFilter === 'edited') rows = rows.filter((l) => recentlyEdited.has(l.id))
    if (search.trim()) rows = rows.filter((l) => learnerMatchesQuery(l, search))
    return rows
  }, [eligible, rowFilter, search, displayedRecords, recentlyEdited])

  // One by one: a filter or search can shorten the list under the counter, so
  // every step starts from the learner actually on screen.
  const lastIndex = Math.max(0, visible.length - 1)
  const currentIndex = Math.min(oneIndex, lastIndex)
  useEffect(() => { setOneIndex(0) }, [rowFilter, search, selectedDate])

  /** Move on after a mark. When the mark takes this learner OUT of the filtered
      list the next one slides into their place, so the counter stays put. */
  const advanceAfter = useCallback((status) => {
    const leavesList = rowFilter === 'unmarked'
      || ((rowFilter === 'absent' || rowFilter === 'sick') && status !== rowFilter)
    setOneIndex(leavesList ? currentIndex : Math.min(currentIndex + 1, lastIndex))
  }, [rowFilter, currentIndex, lastIndex])

  const disabled = !canMark.allowed || !hydrated

  const handleStatus = useCallback((learnerId, status) => {
    noteStarted()
    setStatus(learnerId, status, markOpts)
    setRecentlyEdited((prev) => {
      const next = new Set(prev)
      next.add(learnerId)
      return next
    })
  }, [setStatus, markOpts, noteStarted])

  const handleNote = useCallback(
    (learnerId, note) => setNote(learnerId, note, markOpts),
    [setNote, markOpts],
  )

  // "All changes saved at 07:42" — the time is taken when a save finishes in
  // THIS session; a register opened and not touched has nothing to time.
  const [savedAt, setSavedAt] = useState(null)
  const lastSaveStateRef = useRef(saveState)
  useEffect(() => {
    const previous = lastSaveStateRef.current
    lastSaveStateRef.current = saveState
    if (saveState === 'saved' && previous !== 'saved') setSavedAt(clockTime(new Date()))
  }, [saveState])

  // "First day of term · Week 1" under the date, so a teacher always knows
  // which block of the paper register this day belongs to.
  const daySubtitle = useMemo(() => {
    if (!selectedDate) return ''
    const parts = []
    if (registerDays(days)[0]?.date === selectedDate) parts.push('First day of term')
    const week = weekNumberOf(selectedDate, termInfo?.startDate)
    if (week) parts.push(`Week ${week}`)
    if (selectedDate === todayIso) parts.push('Today')
    return parts.join(' · ')
  }, [selectedDate, days, termInfo, todayIso])

  // ── keyboard ───────────────────────────────────────────────────
  //
  // Bound at the document, but suppressed the moment the teacher is typing
  // into any field (§11) — otherwise searching for "Phiri" would mark four
  // learners present, sick, and absent on the way.
  useEffect(() => {
    if (isMobile || disabled) return undefined
    function onKey(e) {
      const el = e.target
      const typing = el instanceof HTMLElement && (
        el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
      )
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      const rows = mode === 'one' ? visible.slice(currentIndex, currentIndex + 1) : visible
      const current = mode === 'one'
        ? rows[0]
        : (visible.find((l) => l.id === focusedId) || visible[0])
      if (!current) return

      const key = e.key.toLowerCase()
      if (KEY_TO_STATUS[key]) {
        e.preventDefault()
        handleStatus(current.id, KEY_TO_STATUS[key])
        if (mode === 'one') advanceAfter(KEY_TO_STATUS[key])
        else {
          const index = visible.indexOf(current)
          if (index >= 0 && index + 1 < visible.length) setFocusedId(visible[index + 1].id)
        }
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        handleStatus(current.id, null)
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault()
        if (mode === 'one') setOneIndex(Math.min(currentIndex + 1, lastIndex))
        else {
          const index = visible.indexOf(current)
          setFocusedId(visible[Math.min(index + 1, visible.length - 1)]?.id ?? null)
        }
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault()
        if (mode === 'one') setOneIndex(Math.max(currentIndex - 1, 0))
        else {
          const index = visible.indexOf(current)
          setFocusedId(visible[Math.max(index - 1, 0)]?.id ?? null)
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isMobile, disabled, mode, visible, focusedId, currentIndex, lastIndex, advanceAfter, handleStatus])

  const prevDate = selectedDate ? nearestMarkableDate(days, selectedDate, -1) : null
  const nextDate = selectedDate ? nearestMarkableDate(days, selectedDate, +1) : null
  const saveCopy = SAVE_STATE_COPY[saveState]
  // The save line says when a mark is kept on this device, so the app's own
  // offline note (OfflineIndicator), which lay on top of it, stays away.
  const showSaveLine = !(isMobile && saveState === 'saved' && !canUndo && !savedAt)
  useEffect(() => {
    if (!isMobile || !showSaveLine) return undefined
    document.documentElement.dataset.ownOfflineNote = ''
    return () => { delete document.documentElement.dataset.ownOfflineNote }
  }, [isMobile, showSaveLine])

  // What the marks so far say about earlier days and about who is away.
  const unfinished = useMemo(
    () => daysNotFinished({ learners: roster, days: daysWithRecords }).filter((d) => d.date < todayIso && d.date !== selectedDate),
    [roster, daysWithRecords, todayIso, selectedDate],
  )
  const away = useMemo(
    () => learnersAwayNow({ learners: roster, days: daysWithRecords }),
    [roster, daysWithRecords],
  )

  // Bring a new conflict into view: it is above a list that can be long.
  const conflictRef = useRef(null)
  const conflictCount = (syncIssues || []).filter((issue) => issue.kind === 'conflict').length
  const showConflict = () => conflictRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  useEffect(() => {
    if (conflictCount > 0) conflictRef.current?.scrollIntoView?.({ block: 'center' })
  }, [conflictCount])

  function handleMarkAll() {
    noteStarted()
    const n = markAllPresent(markOpts)
    if (n > 0) toast.success(`${n} learner${n === 1 ? '' : 's'} marked present. Now change only the exceptions.`)
    else toast.info('Everyone already has a mark for this day.')
  }

  const oneLearner = visible[currentIndex] || null

  // No markable day yet: the term has not started, or every day so far is a
  // holiday or closure. There is no date to mark, so say when marking opens.
  if (!selectedDate) {
    const notStarted = termInfo?.startDate && todayIso && termInfo.startDate > todayIso
    return (
      <div role="status" className="theme-card border theme-border rounded-radius-md p-6 flex flex-col items-center text-center gap-2">
        <span className="grid place-items-center w-12 h-12 rounded-radius-sm theme-accent-fill theme-on-accent">
          <CalendarDays size={22} aria-hidden="true" />
        </span>
        <p className="theme-text font-display font-black text-lg">
          {notStarted ? `${termInfo.termLabel || 'This term'} starts on ${formatDateLong(termInfo.startDate)}` : 'No school day to mark yet'}
        </p>
        <p className="theme-text-muted text-sm max-w-md">
          {notStarted
            ? `You can mark attendance from the first school day. Your ${roster.length} learner${roster.length === 1 ? ' is' : 's are'} ready on the register.`
            : 'Attendance opens on the next teaching day of this term.'}
        </p>
      </div>
    )
  }

  // Never fold away a search, a filter or a mode that is changing the list.
  const toolsShown = !isMobile || toolsOpen || rowFilter !== 'all' || search !== '' || mode === 'one'
  const percentMarked = counts.total ? Math.round((counts.marked / counts.total) * 100) : 0
  const stepButton = 'grid place-items-center w-11 h-11 shrink-0 rounded-radius-sm border theme-border theme-card theme-text disabled:opacity-30'
  const filterCount = (value) => (value === 'all' ? counts.total
    : value === 'unmarked' ? counts.unmarked
      : value === 'absent' ? counts.absent
        : value === 'sick' ? counts.sick
          : value === 'needs_review' ? eligible.filter((l) => l.needsReview).length
            : recentlyEdited.size)

  return (
    <div className="space-y-3">
      {/* ── the day: date, how far through the class, one big button ── */}
      <section aria-label="Register day" className="theme-card border theme-border rounded-radius-lg p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <button type="button" disabled={!prevDate} onClick={() => prevDate && setSelectedDate(prevDate)}
              aria-label="Previous school day" className={stepButton}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1 sm:flex-none text-center sm:text-left">
              <p className="theme-text font-display font-black text-base sm:text-xl">
                {formatDateLong(selectedDate)}
              </p>
              {daySubtitle && <p className="theme-text-muted text-xs sm:text-sm">{daySubtitle}</p>}
            </div>
            <button type="button" disabled={!nextDate} onClick={() => nextDate && setSelectedDate(nextDate)}
              aria-label="Next school day" className={stepButton}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>

          <div className="w-full sm:w-64 sm:ml-auto">
            <div className="flex justify-between text-sm font-black mb-1 sm:mb-1.5">
              <span className="theme-text tabular-nums">{counts.marked} of {counts.total} marked</span>
              <span className="theme-text-muted tabular-nums">{counts.unmarked} left</span>
            </div>
            <div
              role="progressbar"
              aria-label="Learners marked"
              aria-valuemin={0}
              aria-valuemax={counts.total}
              aria-valuenow={counts.marked}
              className="h-1.5 sm:h-2.5 rounded-full theme-bg-subtle border theme-border overflow-hidden"
            >
              <div className="h-full rounded-full theme-accent-fill transition-[width]" style={{ width: `${percentMarked}%` }} />
            </div>
          </div>

          <Button type="button" onClick={handleMarkAll} disabled={disabled}
            className="flex-1 sm:flex-none min-h-[48px]">
            Mark all present
          </Button>
          {isMobile && (
            <Button type="button" variant="secondary" onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={toolsShown} aria-controls="mark-tools"
              leadingIcon={<Search size={16} aria-hidden="true" />} className="min-h-[48px]">
              Find
            </Button>
          )}
        </div>

        {/* ── live totals. Unmarked is its own pill, and is never absent. ── */}
        {(!isMobile || counts.marked > 0) && <ul className="flex flex-wrap gap-1.5 sm:gap-2" aria-label="Attendance totals for this day">
          {ATTENDANCE_STATUS_ORDER.map((s) => (
            // Not applicable is rare: it earns a pill only on a day it was used.
            // A phone has room for the marks in use and no more.
            ((s !== 'not_applicable' && !isMobile) || counts[s] > 0) && (
              <li key={s} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-0.5 sm:py-1 text-xs sm:text-[13px] font-black ${ATTENDANCE_STATUSES[s].chipClass}`}>
                <span>{ATTENDANCE_STATUSES[s].shortLabel}</span>
                <span className="tabular-nums">{counts[s]}</span>
              </li>
            )
          ))}
          <li className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-0.5 sm:py-1 text-xs sm:text-[13px] font-black ${
            counts.unmarked ? 'bg-amber-50 border-amber-300 text-amber-900' : 'theme-card theme-border theme-text-muted'
          }`}>
            <span>Unmarked</span>
            <span className="tabular-nums">{counts.unmarked}</span>
          </li>
        </ul>}
      </section>

      {/* ── blockers and notices ── */}
      {!canMark.allowed && (
        <p role="status" className="flex items-start gap-2 rounded-radius-sm border theme-border theme-card px-3 py-2.5 theme-text text-sm font-bold">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
          {BLOCK_REASON_COPY[canMark.reason] || 'Marking is unavailable for this date.'}
        </p>
      )}

      {(syncIssues || []).map((issue) => (
        <div key={`${issue.kind}-${issue.date}`} role="alert"
          ref={issue.kind === 'conflict' ? conflictRef : undefined}
          className={`rounded-radius-sm border px-3 py-2 text-xs space-y-1.5 ${
            issue.kind === 'conflict' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-red-300 bg-red-50 text-red-800'
          }`}>
          <p className="font-bold">
            {issue.kind === 'conflict'
              ? `${formatDateLong(issue.date)}: another device also changed ${issue.rows?.length ? 'these marks. Press the one to keep.' : `${issue.learnerIds.map(nameOf).join(', ')}.`}`
              : `${formatDateLong(issue.date)}: ${ATTENDANCE_ERROR_MESSAGES[issue.code] || 'The server rejected this change.'}`}
          </p>
          {issue.kind === 'conflict' && issue.rows?.length > 0 && (
            <ConflictRows issue={issue} nameOf={nameOf} onResolve={resolveConflict} />
          )}
          <div className="flex flex-wrap gap-x-4">
            {issue.kind === 'conflict' ? !(issue.rows?.length === 1) && (
              <>
                <button type="button" className="font-black underline min-h-[44px]" onClick={() => resolveConflict(issue.date, 'mine')}>{issue.rows?.length ? 'Keep all from this device' : 'Keep my marks'}</button>
                <button type="button" className="font-black underline min-h-[44px]" onClick={() => resolveConflict(issue.date, 'theirs')}>{issue.rows?.length ? 'Keep all from the other device' : 'Keep theirs'}</button>
              </>
            ) : (
              <>
                <button type="button" className="font-black underline min-h-[44px]" onClick={() => retryRejected(issue.date)}>Retry</button>
                <button type="button" className="font-black underline min-h-[44px]" onClick={() => discardRejected(issue.date)}>Discard my changes</button>
              </>
            )}
          </div>
        </div>
      ))}

      {remoteEditNotice && (
        <div role="status" className="rounded-radius-sm border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold px-3 py-2 flex justify-between gap-2">
          <span>Another device updated this day’s register — the latest marks are shown.</span>
          <button type="button" className="font-black underline" onClick={dismissRemoteEditNotice}>Dismiss</button>
        </div>
      )}

      <DayNotes unfinished={unfinished} away={away} onOpenDay={setSelectedDate} />

      {correcting && canMark.allowed && (
        <div className="rounded-radius-sm border border-amber-300 bg-amber-50 px-3 py-2 space-y-1.5">
          <p className="text-amber-900 text-xs font-bold">
            This day already has marks. A change is recorded in the audit trail.
          </p>
          <input type="text" value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)}
            placeholder="Reason for the correction (optional)" maxLength={200}
            aria-label="Reason for correcting a past day"
            className="w-full rounded-radius-sm border theme-border theme-card theme-text px-2.5 py-2 text-xs min-h-[44px]" />
        </div>
      )}

      {/* ── find and filter. On a phone these wait behind Find, so the first
          learner to mark is on the screen when the day opens. ── */}
      {toolsShown && <div id="mark-tools" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} aria-hidden="true"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 theme-text-muted pointer-events-none" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a learner by name or admission number" aria-label="Search learner"
            className="w-full h-11 pl-10 pr-3 rounded-radius-sm border theme-border theme-card theme-text text-sm" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto max-w-full -mx-1 px-1 pb-1 sm:pb-0" role="group" aria-label="Show learners">
          {ROW_FILTERS.map((f) => (
            <button key={f.value} type="button" onClick={() => setRowFilter(f.value)}
              aria-pressed={rowFilter === f.value}
              className={`shrink-0 inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full border text-[13px] font-black ${
                rowFilter === f.value ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-card theme-border theme-text'
              }`}>
              {f.label} <span className="tabular-nums opacity-80">{filterCount(f.value)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── how to work: jump to a date, list or one by one ── */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 theme-text-muted text-xs font-black">
          <CalendarDays size={15} aria-hidden="true" />
          <span>Go to date</span>
          <input type="date" value={selectedDate || ''} min={termInfo?.startDate} max={termInfo?.endDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            aria-label="Choose a date"
            className="h-11 px-3 rounded-radius-sm border theme-border theme-card theme-text text-sm font-bold" />
        </label>
        <div className="inline-flex rounded-radius-sm border theme-border overflow-hidden ml-auto">
          {[{ value: 'list', label: 'List' }, { value: 'one', label: 'One by one' }].map((m) => (
            <button key={m.value} type="button" onClick={() => { setMode(m.value); setOneIndex(0) }}
              aria-pressed={mode === m.value}
              className={`h-11 px-3 text-xs font-black ${mode === m.value ? 'theme-accent-fill theme-on-accent' : 'theme-card theme-text-muted'}`}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      </div>}

      {/* ── the learners ── */}
      {eligible.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-lg p-6 text-center">
          <p className="theme-text font-black text-sm">No learners are enrolled for this date.</p>
          <p className="theme-text-muted text-xs mt-1">
            Add learners on the Class List, or check their admission and leaving dates.
          </p>
        </div>
      ) : visible.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-lg p-6 text-center">
          <p className="theme-text font-black text-sm">Nothing matches this filter.</p>
          <button type="button" onClick={() => { setRowFilter('all'); setSearch('') }}
            className="theme-accent-text text-xs font-black mt-2 min-h-[44px]">Show everyone</button>
        </div>
      ) : mode === 'one' && oneLearner ? (
        /* ── one-by-one: calling the roll ── */
        <div className="theme-card border theme-border rounded-radius-lg p-5 text-center space-y-4">
          <p className="theme-text-muted text-xs font-black uppercase tracking-wider tabular-nums">
            Learner {currentIndex + 1} of {visible.length}
          </p>
          <div>
            <p className="theme-text font-display font-black text-2xl">{oneLearner.fullName}</p>
            <p className="theme-text-muted text-sm tabular-nums mt-0.5">
              {oneLearner.admissionNumber || 'No admission number'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {ROW_STATUSES.map((s) => {
              const cfg = ATTENDANCE_STATUSES[s]
              const active = displayedRecords[oneLearner.id]?.status === s
              return (
                <button key={s} type="button" disabled={disabled}
                  aria-pressed={active}
                  onClick={() => {
                    handleStatus(oneLearner.id, s)
                    advanceAfter(s)
                  }}
                  className={`min-w-[104px] min-h-[56px] px-4 rounded-radius-md border text-base font-black disabled:opacity-40 ${
                    active ? cfg.activeClass : 'theme-card theme-border theme-text'
                  }`}>
                  {cfg.label}
                </button>
              )
            })}
            <div className="inline-flex items-center">
              <MoreMenu learner={oneLearner} status={displayedRecords[oneLearner.id]?.status || null}
                hasNote={Boolean(displayedRecords[oneLearner.id]?.note)}
                onStatus={handleStatus} onToggleNote={() => setOneNoteOpen((v) => !v)} disabled={disabled} />
            </div>
          </div>
          {(oneNoteOpen || displayedRecords[oneLearner.id]?.note) && displayedRecords[oneLearner.id]?.status && (
            <input
              type="text"
              value={displayedRecords[oneLearner.id]?.note || ''}
              onChange={(e) => handleNote(oneLearner.id, e.target.value)}
              disabled={disabled}
              maxLength={200}
              placeholder="Note — e.g. sick note received"
              aria-label={`Note for ${oneLearner.fullName}`}
              className="w-full rounded-radius-sm border theme-border theme-card theme-text px-2.5 py-2 text-sm min-h-[44px]"
            />
          )}
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button type="button" variant="secondary" disabled={currentIndex === 0}
              onClick={() => setOneIndex(Math.max(0, currentIndex - 1))}
              leadingIcon={<ChevronLeft size={16} aria-hidden="true" />} className="min-h-[48px]">
              Previous learner
            </Button>
            <Button type="button" variant="secondary" disabled={currentIndex >= lastIndex}
              onClick={() => setOneIndex(Math.min(lastIndex, currentIndex + 1))}
              className="min-h-[48px]">
              Next learner
            </Button>
          </div>
        </div>
      ) : (
        <ul
          className={isMobile ? 'space-y-2.5' : 'theme-card border theme-border rounded-radius-lg overflow-visible'}
          aria-label="Learners"
        >
          {visible.map((learner) => (
            <MemoLearnerRow
              key={learner.id}
              learner={learner}
              position={eligible.indexOf(learner) + 1}
              record={displayedRecords[learner.id]}
              onStatus={handleStatus}
              onNote={handleNote}
              disabled={disabled}
              pending={saveState !== 'saved' && Boolean(pendingLearnerIds?.has(learner.id))}
              focused={!isMobile && focusedId === learner.id}
              onFocus={() => setFocusedId(learner.id)}
              compact={isMobile}
            />
          ))}
        </ul>
      )}

      {/* ── save state + undo. On a phone this bar rides just above the
          site's bottom dock (.reg-savebar in dashboardV2.css), so Undo is in
          reach without scrolling to the end of a long class. It appears with
          the first change: until then it would only cover a learner. ── */}
      {showSaveLine && (
      <div className={`flex items-center gap-x-3 gap-y-2 ${
        isMobile ? 'reg-savebar theme-card border theme-border rounded-radius-md px-3 py-1' : 'flex-wrap py-1'
      }`}>
        {saveCopy && (
          <span role="status" className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold ${saveCopy.tone}`}>
            {saveCopy.ok ? <CheckCircle2 size={14} aria-hidden="true" />
              : saveCopy.offline ? <CloudOff size={14} aria-hidden="true" /> : null}
            {saveCopy.ok && savedAt ? `${saveCopy.label} at ${savedAt}` : saveCopy.label}
          </span>
        )}
        {!isMobile && !disabled && (
          <span className="hidden lg:inline theme-text-muted text-xs ml-auto"
            title="N marks Not applicable, Delete clears a mark, and the arrow keys move between learners. Shortcuts pause while you are typing in a field.">
            Keys: P present · A absent · S sick · L late · E excused
          </span>
        )}
        <div className={`flex items-center gap-2 ${!isMobile && !disabled ? 'ml-auto lg:ml-0' : 'ml-auto'}`}>
          <Button type="button" size="sm" variant="secondary" onClick={() => {
            if (undoLast()) toast.info('Last change undone.')
          }} disabled={!canUndo} aria-label="Undo last" leadingIcon={<Undo2 size={15} aria-hidden="true" />} className="min-h-[40px] whitespace-nowrap">
            {isMobile ? 'Undo' : 'Undo last'}
          </Button>
          {saveState === 'conflict' ? (
            <Button type="button" size="sm" onClick={showConflict} className="min-h-[40px]">Choose</Button>
          ) : (saveState === 'error' || saveState === 'offline' || saveState === 'rejected') ? (
            <Button type="button" size="sm" onClick={retry} className="min-h-[40px]">Retry</Button>
          ) : (!isMobile || pendingCount > 0) && (
            <Button type="button" size="sm" variant="ghost" onClick={() => saveNow()} disabled={pendingCount === 0} className="min-h-[40px] whitespace-nowrap">
              Save now
            </Button>
          )}
        </div>
      </div>
      )}
    </div>
  )
}
