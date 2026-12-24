/**
 * AttendanceGridView — the register book on a screen: learners down the side,
 * the term across the top as Week 1, Week 2 … and inside every week Monday to
 * Friday with the day's name and date ("Mon 11").
 *
 * WEEKS, NOT MONTHS. The paper register a class teacher fills in is ruled by
 * week, so this grid is too: a strip of week buttons (Wk 1 … Wk 13) chooses
 * which weeks are on screen — three side by side on a computer, one on a
 * phone — and any earlier week can be opened and corrected. The week layout
 * comes from registerWeeksCore, the same module the Term Summary reads, so
 * "Week 7" is the same five days on both tabs.
 *
 * A DAY NOBODY TEACHES KEEPS ITS BOX. A public holiday shows an H, a closure a
 * C, and a learner who had not joined yet N/A — never a missing column, which
 * would make Tuesday look like Monday.
 *
 * Only the weeks on screen are mounted, so a 13-week term with 60 learners
 * never mounts thousands of interactive cells at once; rows are memoised so
 * marking one box re-renders one row. The "Present" and "Rate" figures always
 * cover the WHOLE term so far, from the same attendanceCalculator engine as
 * every other surface.
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ATTENDANCE_STATUSES, ATTENDANCE_STATUS_ORDER, MARKABLE_STATUSES } from '../../../../utils/attendanceConstants'
import { classPercentageNote, countsMarkedDaysOnly } from '../../../../utils/attendanceMarkingText'
import { computeClassSummary, computeLearnerTotals, formatPercent, isLearnerEligibleOn } from '../../../../utils/attendanceCalculator'
import { markableDays } from '../../../../utils/attendanceCalendarResolver'
import {
  buildTermWeeks, defaultWeekIndex, formatDayMonth, weekWindowStart,
} from '../../lib/registerWeeksCore'
import useIsMobile from '../../../../shared/hooks/useIsMobile'
import { ChevronLeft, ChevronRight } from '../../../../shared/icons/classListIcons'
import { stickyHeadTopVar } from './stickyOffsetsCore'

/** Weeks side by side: three on a computer or tablet, one on a phone. */
const WEEKS_ON_DESKTOP = 3
const WEEKS_ON_PHONE = 1

/** The per-mark term totals behind the "Totals by mark" switch. */
const MARK_TOTALS = [
  ['present', 'presentDays'], ['absent', 'absentDays'], ['sick', 'sickDays'],
  ['late', 'lateDays'], ['excused', 'excusedDays'],
]

// Click cycles through the statuses in marking order; keyboard uses the same.
function nextStatus(current) {
  const i = MARKABLE_STATUSES.indexOf(current)
  return MARKABLE_STATUSES[(i + 1) % MARKABLE_STATUSES.length]
}

/**
 * How a marked box is painted. Absent and Sick are the two a teacher scans
 * the page for, so they are filled solid; the rest are a soft wash.
 */
function markClass(status) {
  const cfg = ATTENDANCE_STATUSES[status]
  if (!cfg) return ''
  return status === 'absent' || status === 'sick' ? cfg.activeClass : cfg.chipClass
}

const BOX = 'inline-grid place-items-center w-9 h-[34px] rounded-lg text-xs font-black leading-none'
const QUIET_BOX = `${BOX} theme-bg-subtle theme-text-muted`

const GridRow = memo(function GridRow({
  learner, position, weeks, termWindow, totals, hasMarks, disabled, onCell, registerRef,
  firstCellKey, showSummary, showMarkTotals, daysTitle,
}) {
  return (
    <tr className="border-b theme-border last:border-b-0">
      <th scope="row" title={learner.admissionNumber || learner.learnerNumber || undefined}
        className="sticky left-0 z-10 theme-card px-2 sm:px-3 py-1 text-left text-sm font-bold theme-text whitespace-nowrap max-w-[7.25rem] sm:max-w-[13rem] truncate">
        <span className="theme-text-muted tabular-nums font-black text-xs mr-1">{position}.</span>
        {learner.fullName}
      </th>
      {weeks.map((week) => week.slots.map((slot, si) => {
        const edge = si === 0 ? 'border-l-2 theme-border' : ''
        const dayLabel = `${slot.label} ${formatDayMonth(slot.date).split(' ')[1] || ''}`.trim()
        if (slot.kind === 'outside') {
          return <td key={slot.date} className={`px-0.5 py-1 text-center ${edge}`} />
        }
        if (slot.kind !== 'school') {
          const holiday = slot.kind === 'holiday'
          return (
            <td key={slot.date} className={`px-0.5 py-1 text-center ${edge}`}>
              <span className={QUIET_BOX} title={slot.note}
                aria-label={`${learner.fullName}, ${dayLabel}: ${holiday ? 'public holiday' : 'no school'}${slot.note ? ` (${slot.note})` : ''}`}>
                {holiday ? 'H' : 'C'}
              </span>
            </td>
          )
        }
        const day = slot.day
        const eligible = isLearnerEligibleOn(learner, day.date, termWindow)
        if (!eligible) {
          return (
            <td key={slot.date} className={`px-0.5 py-1 text-center ${edge}`}>
              <span className={`${QUIET_BOX} text-[10px]`} aria-label={`${learner.fullName}, ${dayLabel}: not in the class on this day`}>
                N/A
              </span>
            </td>
          )
        }
        const record = day.records?.[learner.id]
        const cfg = record?.status ? ATTENDANCE_STATUSES[record.status] : null
        const editable = !disabled && day.markable
        const cellKey = `${learner.id}|${day.date}`
        const look = cfg
          ? `border ${markClass(record.status)}`
          : day.markable
            // A school day that has passed with no mark: unfinished paperwork.
            ? 'border border-dashed border-amber-400 bg-amber-50 text-amber-700'
            : 'border border-dashed theme-border theme-text-muted opacity-60'
        return (
          <td key={slot.date} className={`px-0.5 py-1 text-center ${edge}`}>
            <button
              type="button"
              ref={(el) => registerRef(cellKey, el)}
              data-cell={cellKey}
              disabled={!editable && !cfg}
              tabIndex={cellKey === firstCellKey ? 0 : -1}
              title={`${learner.fullName} — ${dayLabel}${record?.note ? ` · ${record.note}` : ''}`}
              aria-label={`${learner.fullName}, ${dayLabel}: ${cfg ? cfg.label : day.markable ? 'unmarked' : 'not yet'}`}
              onClick={() => { if (editable) onCell(day.date, learner.id, nextStatus(record?.status)) }}
              className={`${BOX} ${look} focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                editable ? 'cursor-pointer' : 'cursor-default'
              } ${day.isToday ? 'ring-1 ring-current' : ''}`}
            >
              {cfg ? cfg.symbol : day.markable ? '·' : ''}
            </button>
          </td>
        )
      }))}
      {showSummary && (
        <>
          {/* No marks yet → the formula has nothing to say, so neither does the row. */}
          <td className="px-2 py-1 text-xs font-black text-center theme-text whitespace-nowrap border-l-2 theme-border tabular-nums"
            title={hasMarks ? daysTitle : 'Calculates as you mark'}>
            {hasMarks ? `${totals.attendedDays} of ${totals.eligibleDays}` : '—'}
          </td>
          <td className="px-2 py-1 text-xs font-black text-center theme-text whitespace-nowrap tabular-nums"
            title={hasMarks ? undefined : 'Calculates as you mark'}>
            {hasMarks ? formatPercent(totals.attendancePercentage) : '—'}
          </td>
        </>
      )}
      {showMarkTotals && MARK_TOTALS.map(([status, key], i) => (
        // Status inks via the --att-*-fg tokens (attendanceConstants
        // screenColor) so a lone zero still reads on the Night surface.
        <td key={status}
          className={`px-2 py-1 text-xs font-black text-center tabular-nums ${i === 0 ? 'border-l-2 theme-border' : ''}`}
          style={{ color: ATTENDANCE_STATUSES[status].screenColor }}>
          {totals[key]}
        </td>
      ))}
    </tr>
  )
})

export default function AttendanceGridView({
  registerHook, canEdit, policy, onMonthChange = null,
}) {
  const { roster, termInfo, daysWithRecords, todayIso, setStatusOn } = registerHook
  const isMobile = useIsMobile()
  const span = isMobile ? WEEKS_ON_PHONE : WEEKS_ON_DESKTOP

  const weeks = useMemo(
    () => buildTermWeeks(daysWithRecords, termInfo?.startDate),
    [daysWithRecords, termInfo],
  )
  const currentWeek = useMemo(() => defaultWeekIndex(weeks, todayIso), [weeks, todayIso])

  // `null` until the teacher picks: the window then ENDS on this week, so the
  // weeks already taught are the ones beside it — not two empty future weeks.
  const [pickedStart, setPickedStart] = useState(null)
  const start = weekWindowStart(
    pickedStart ?? Math.max(0, currentWeek - (span - 1)), span, weeks.length,
  )
  const shownWeeks = useMemo(() => weeks.slice(start, start + span), [weeks, start, span])
  const [showMarkTotals, setShowMarkTotals] = useState(false)

  // Thirteen week buttons do not fit a phone, so the strip scrolls; keep the
  // week on screen in view inside it. Only the strip moves, never the page.
  const stripRef = useRef(null)
  useEffect(() => {
    const strip = stripRef.current
    const chip = strip?.querySelector('[aria-pressed="true"]')
    if (!strip || !chip) return
    strip.scrollLeft = chip.offsetLeft - strip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2
  }, [start, span])
  // A phone has room for the week and nothing else; the totals join it on request.
  const showSummary = !isMobile || showMarkTotals

  // Coarse pointer (touch) → "tap" wording, no keyboard hint. Detected once —
  // the input class of a device doesn't change mid-session.
  const [coarsePointer] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)')?.matches),
  )

  const learners = useMemo(
    () => [...roster].sort((a, b) => (a.order || 0) - (b.order || 0)),
    [roster],
  )
  const termWindow = useMemo(
    () => ({ startDate: termInfo?.startDate, endDate: termInfo?.endDate }),
    [termInfo],
  )

  /** The school days on screen, in order — what the arrow keys walk across. */
  const shownDays = useMemo(
    () => shownWeeks.flatMap((w) => w.schoolDays),
    [shownWeeks],
  )

  // The paper preview under the grid shows one month: the month of the latest
  // week on screen that has begun, so the sheet follows the weeks being marked.
  const shownMonthKey = useMemo(() => {
    const started = [...shownWeeks].reverse().find((w) => w.schoolDays.some((d) => d.markable))
    const week = started || shownWeeks[0]
    const anchor = week?.schoolDays[0]?.date || week?.startDate
    return anchor ? anchor.slice(0, 7) : null
  }, [shownWeeks])
  useEffect(() => {
    if (onMonthChange && shownMonthKey) onMonthChange(shownMonthKey)
  }, [onMonthChange, shownMonthKey])

  // Whole-term totals per learner (the shared engine — matches print/exports).
  // Totals run over MARKABLE days only (teaching days up to today) — the raw
  // calendar includes weekends/holidays/future dates, which would inflate the
  // "out of" figure and make the rate meaningless. Every other surface (Term
  // Summary, exports) filters the same way. `hasMarks` gates both columns: no
  // marks → nothing to say.
  const countableDays = useMemo(() => markableDays(daysWithRecords), [daysWithRecords])
  const totalsByLearner = useMemo(() => {
    const map = new Map()
    for (const learner of learners) {
      map.set(learner.id, {
        totals: computeLearnerTotals({ learner, days: countableDays, term: termWindow, policy }),
        hasMarks: daysWithRecords.some((d) => d.records?.[learner.id]?.status),
      })
    }
    return map
  }, [learners, countableDays, daysWithRecords, termWindow, policy])

  const marking = useMemo(
    () => computeClassSummary({ learners, days: countableDays, term: termWindow, policy }).marking,
    [learners, countableDays, termWindow, policy],
  )

  // Class row: how many learners came (present + late) on each day on screen.
  const columnTotals = useMemo(() => {
    const map = new Map()
    for (const day of shownDays) {
      if (!day.markable) continue
      let attended = 0
      for (const learner of learners) {
        const s = day.records?.[learner.id]?.status
        if (s === 'present' || s === 'late') attended += 1
      }
      map.set(day.date, attended)
    }
    return map
  }, [shownDays, learners])

  // ── the day-name row sits under the "Week N" row at its real height ──
  // With the phone's large-text setting the first header row grows; a fixed
  // offset let the pinned second row slide over it. See stickyOffsetsCore.js.
  const headRowRef = useRef(null)
  const [stickyVars, setStickyVars] = useState({})
  useLayoutEffect(() => {
    const measure = () => {
      const next = stickyHeadTopVar(headRowRef.current?.offsetHeight)
      setStickyVars((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined' || !headRowRef.current) return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(headRowRef.current)
    return () => ro.disconnect()
  }, [])

  // ── keyboard navigation: arrows move focus, Enter/Space cycles the cell ──
  const cellRefs = useRef(new Map())
  const registerRef = (key, el) => {
    if (el) cellRefs.current.set(key, el)
    else cellRefs.current.delete(key)
  }
  function handleKeyDown(e) {
    const key = e.target?.dataset?.cell
    if (!key) return
    const [learnerId, date] = key.split('|')
    const row = learners.findIndex((l) => l.id === learnerId)
    const col = shownDays.findIndex((d) => d.date === date)
    if (row === -1 || col === -1) return
    let nextRow = row
    let nextCol = col
    if (e.key === 'ArrowRight') nextCol += 1
    else if (e.key === 'ArrowLeft') nextCol -= 1
    else if (e.key === 'ArrowDown') nextRow += 1
    else if (e.key === 'ArrowUp') nextRow -= 1
    else return
    e.preventDefault()
    const target = learners[nextRow] && shownDays[nextCol]
      ? cellRefs.current.get(`${learners[nextRow].id}|${shownDays[nextCol].date}`)
      : null
    if (target) { target.tabIndex = 0; target.focus() }
  }

  if (!learners.length) {
    return (
      <div className="theme-card border theme-border rounded-radius-lg p-8 text-center">
        <p className="theme-text font-black">No learners on this register yet.</p>
        <p className="theme-text-muted text-sm mt-1">Add learners on the Class List and they appear here.</p>
      </div>
    )
  }
  if (!weeks.length) {
    return (
      <div className="theme-card border theme-border rounded-radius-lg p-8 text-center">
        <p className="theme-text font-black">No register dates in this term yet.</p>
      </div>
    )
  }

  const lastStart = Math.max(0, weeks.length - span)
  const stepButton = 'grid place-items-center w-10 h-10 shrink-0 rounded-radius-sm border theme-border theme-card theme-text disabled:opacity-30'
  const hasClosedDay = weeks.some((w) => w.slots.some((s) => s.kind === 'closed'))
  const hasHoliday = weeks.some((w) => w.slots.some((s) => s.kind === 'holiday'))
  const firstShown = shownWeeks[0]
  const lastShown = shownWeeks[shownWeeks.length - 1]

  return (
    <div className="space-y-3">
      {/* ── which weeks are on screen ── */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPickedStart(Math.max(0, start - 1))} disabled={start === 0}
            aria-label={span === 1 ? 'Previous week' : 'Earlier weeks'} className={stepButton}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          {/* On a phone the week on screen is named between the arrows. */}
          <div className="flex-1 min-w-0 text-center sm:hidden">
            <p className="theme-text font-black text-base">{firstShown.label} of {weeks.length}</p>
            <p className="theme-text-muted text-xs">{firstShown.rangeLabel} {firstShown.startDate.slice(0, 4)}</p>
          </div>
          <div ref={isMobile ? undefined : stripRef} role="group" aria-label="Choose a week"
            className="hidden sm:flex flex-1 min-w-0 gap-1.5 overflow-x-auto py-0.5">
            {weeks.map((week, i) => {
              const on = i >= start && i < start + span
              return (
                <button key={week.key} type="button" aria-pressed={on}
                  title={`${week.label} · ${week.rangeLabel}`}
                  onClick={() => setPickedStart(weekWindowStart(i, span, weeks.length))}
                  className={`shrink-0 h-10 min-w-[52px] px-2 rounded-radius-sm border text-[13px] font-black ${
                    on ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-card theme-border theme-text'
                  } ${i === currentWeek && !on ? 'underline decoration-2 underline-offset-4' : ''}`}>
                  {week.shortLabel}
                </button>
              )
            })}
          </div>
          <button type="button" onClick={() => setPickedStart(Math.min(lastStart, start + 1))} disabled={start >= lastStart}
            aria-label={span === 1 ? 'Next week' : 'Later weeks'} className={stepButton}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <div ref={isMobile ? stripRef : undefined} role="group" aria-label="Choose a week" className="flex sm:hidden gap-1.5 overflow-x-auto pb-1">
          {weeks.map((week, i) => {
            const on = i >= start && i < start + span
            return (
              <button key={week.key} type="button" aria-pressed={on}
                onClick={() => setPickedStart(weekWindowStart(i, span, weeks.length))}
                className={`shrink-0 h-9 min-w-[50px] px-2 rounded-full border text-[13px] font-black ${
                  on ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-card theme-border theme-text'
                }`}>
                {week.shortLabel}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="theme-text-muted text-xs">
            {coarsePointer
              ? 'Tap a box to change it: P → A → S → L → E → –'
              : 'Click a box to change it: P → A → S → L → E → – · arrow keys to move'}
          </p>
          <button type="button" onClick={() => setShowMarkTotals((v) => !v)} aria-pressed={showMarkTotals}
            className="ml-auto theme-accent-text text-xs font-black underline min-h-[36px]">
            {showMarkTotals ? 'Hide totals by mark' : 'Show totals by mark'}
          </button>
        </div>
      </div>

      {/* Both scroll axes live INSIDE this container so `position: sticky`
          pins the week and day headers vertically AND the learner column
          horizontally. Every sticky cell carries an opaque theme-card
          background; the header/learner intersection sits on the highest
          layer so no cell content shows through while scrolling. The print
          documents are separate HTML (attendanceExportService) and never
          inherit any of this positioning. */}
      <div className="overflow-auto max-h-[75vh] theme-card border theme-border rounded-radius-lg" onKeyDown={handleKeyDown}>
        <table className="border-collapse text-left w-max min-w-full" style={stickyVars}
          aria-label={`Register for ${firstShown.label}${lastShown !== firstShown ? ` to ${lastShown.label}` : ''}`}>
          <thead>
            <tr ref={headRowRef} className="border-b theme-border">
              <th scope="col" className="sticky top-0 left-0 z-40 theme-card h-9 px-2 sm:px-3 py-1.5 text-xs font-black theme-text-muted align-bottom">Learner</th>
              {shownWeeks.map((week) => (
                <th key={week.key} scope="colgroup" colSpan={week.slots.length}
                  className="sticky top-0 z-30 theme-card h-9 px-2 py-1.5 text-center text-[13px] font-black theme-text border-l-2 theme-border whitespace-nowrap">
                  {week.label} <span className="theme-text-muted font-bold">· {week.rangeLabel}</span>
                </th>
              ))}
              {showSummary && (
                <th scope="colgroup" colSpan={2}
                  className="sticky top-0 z-30 theme-card h-9 px-2 py-1.5 text-center text-xs font-black theme-text-muted border-l-2 theme-border whitespace-nowrap">
                  Term so far
                </th>
              )}
              {showMarkTotals && (
                <th scope="colgroup" colSpan={MARK_TOTALS.length}
                  className="sticky top-0 z-30 theme-card h-9 px-2 py-1.5 text-center text-xs font-black theme-text-muted border-l-2 theme-border whitespace-nowrap">
                  Totals by mark
                </th>
              )}
            </tr>
            <tr className="border-b theme-border">
              <th className="sticky top-[var(--reg-head-top,2.25rem)] left-0 z-40 theme-card" aria-hidden="true" />
              {shownWeeks.map((week) => week.slots.map((slot, si) => (
                <th key={slot.date} scope="col" title={slot.note || undefined}
                  className={`sticky top-[var(--reg-head-top,2.25rem)] z-30 theme-card px-1 pt-0.5 pb-2 text-center text-xs font-black whitespace-nowrap ${
                    si === 0 ? 'border-l-2 theme-border' : ''
                  } ${slot.isToday ? 'theme-accent-text' : slot.kind === 'school' ? 'theme-text' : 'theme-text-muted'}`}>
                  {slot.weekdayLabel}{isMobile ? <br /> : ' '}{slot.kind === 'outside' ? '' : slot.dayOfMonth}
                </th>
              )))}
              {showSummary && ['Present', 'Rate'].map((h, i) => (
                <th key={h} scope="col"
                  className={`sticky top-[var(--reg-head-top,2.25rem)] z-30 theme-card px-2 pt-0.5 pb-2 text-center text-xs font-black theme-text-muted ${i === 0 ? 'border-l-2 theme-border' : ''}`}>{h}</th>
              ))}
              {showMarkTotals && MARK_TOTALS.map(([status], i) => (
                <th key={status} scope="col" title={ATTENDANCE_STATUSES[status].label}
                  className={`sticky top-[var(--reg-head-top,2.25rem)] z-30 theme-card px-2 pt-0.5 pb-2 text-center text-xs font-black theme-text-muted ${i === 0 ? 'border-l-2 theme-border' : ''}`}>
                  {ATTENDANCE_STATUSES[status].symbol}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {learners.map((learner, i) => (
              <GridRow
                key={learner.id}
                learner={learner}
                position={i + 1}
                weeks={shownWeeks}
                termWindow={termWindow}
                totals={totalsByLearner.get(learner.id).totals}
                hasMarks={totalsByLearner.get(learner.id).hasMarks}
                disabled={!canEdit}
                onCell={setStatusOn}
                registerRef={registerRef}
                firstCellKey={shownDays.length ? `${learners[0].id}|${shownDays[0].date}` : null}
                showSummary={showSummary}
                daysTitle={countsMarkedDaysOnly(policy)
                  ? 'Days present or late, out of the days marked'
                  : 'Days present or late, out of the school days so far'}
                showMarkTotals={showMarkTotals}
              />
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t theme-border">
              <th scope="row" className="sticky left-0 z-10 theme-card px-2 sm:px-3 py-1.5 text-left text-xs font-black theme-text-muted whitespace-nowrap">Class present</th>
              {shownWeeks.map((week) => week.slots.map((slot, si) => (
                <td key={slot.date}
                  className={`text-center text-xs font-black theme-text tabular-nums ${si === 0 ? 'border-l-2 theme-border' : ''}`}>
                  {columnTotals.get(slot.date) ?? ''}
                </td>
              )))}
              {showSummary && <td colSpan={2} className="border-l-2 theme-border" />}
              {showMarkTotals && <td colSpan={MARK_TOTALS.length} className="border-l-2 theme-border" />}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Key — the same colours the boxes are painted in, so the key under the
          grid never disagrees with the grid. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="attendance-grid-legend">
        {ATTENDANCE_STATUS_ORDER.map((id) => {
          const cfg = ATTENDANCE_STATUSES[id]
          return (
            <span key={id} className="inline-flex items-center gap-1.5 theme-text-muted text-xs font-bold">
              <span
                aria-hidden="true"
                className={`inline-flex h-5 w-5 items-center justify-center rounded-md border text-[10px] font-black leading-none ${markClass(id)}`}
              >
                {cfg.symbol}
              </span>
              {cfg.label}
            </span>
          )
        })}
        {hasHoliday && (
          <span className="inline-flex items-center gap-1.5 theme-text-muted text-xs font-bold">
            <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-md theme-bg-subtle text-[10px] font-black leading-none">H</span>
            Public holiday
          </span>
        )}
        {hasClosedDay && (
          <span className="inline-flex items-center gap-1.5 theme-text-muted text-xs font-bold">
            <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-md theme-bg-subtle text-[10px] font-black leading-none">C</span>
            No school
          </span>
        )}
        <span className="theme-text-muted text-xs ml-auto">{classPercentageNote(marking, policy)}</span>
      </div>
    </div>
  )
}
