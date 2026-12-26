/**
 * AttendanceWorkspace — the working surface of the Class Register Studio for
 * one class + term: context bar (class · term · register state), section
 * switcher (Mark Attendance · Register Grid · Term Summary ·
 * Print & Export; finalising and locking live in Term Summary, beside the
 * list of what is still to finish), and the calendar-not-configured empty state with custom
 * term dates.
 *
 * Mounted by both the standalone studio page (/teacher/attendance) and the
 * Attendance tab of a Class Register.
 */

import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../../contexts/AuthContext'
import useClassRegister from '../../hooks/useClassRegister'
import { policyForTerm, resolveAttendancePolicy, REGISTER_STATES } from '../../../../utils/attendanceConstants'
import { canMarkDay } from '../../lib/attendanceDayCore'
import {
  calendarMetaForTerm, formatDateLong, groupDaysByMonth, isValidIsoDate, markableDays, registerDays,
} from '../../../../utils/attendanceCalendarResolver'
import { buildTermWeeks } from '../../lib/registerWeeksCore'
import { classDisplayName } from '../../../../shared/schemas/classRegister'
import { saveAttendanceTermSettings, setAttendanceTermState } from '../../services/attendanceService'
import { classMarkingText } from '../../../../utils/attendanceMarkingText'
import { computeClassSummary } from '../../../../utils/attendanceCalculator'
import { isActiveLearner } from '../../../../utils/learnerStatus'
import { whatsAppHelpUrl } from '../../../../shared/utils/whatsAppHelpCore'
import { validateRegisterHook } from '../../lib/registerValidationCore'
import { useToast } from '../../../../shared/components/Toast'
import Button from '../../../../shared/components/Button'
import Chip from '../../../../shared/components/Chip'
import ConfirmDialog from '../../../../shared/components/ConfirmDialog'
import Skeleton from '../../../../shared/components/Skeleton'
import { useStudioDialog } from '../../../../shared/hooks/useStudioDialog'
import { LoadFailed, StillLoading } from '../LoadState'
import MarkAttendanceView from './MarkAttendanceView'
import AttendanceGridView from './AttendanceGridView'
import AttendanceSummaryPanel from './AttendanceSummaryPanel'
import AttendanceInsightsPanel from './AttendanceInsightsPanel'
import RegisterValidationPanel from './RegisterValidationPanel'
import RegisterPrintView from './RegisterPrintView'
import RegisterPaperPreview from './RegisterPaperPreview'
import TermWeekSummary from './TermWeekSummary'

/**
 * Four tabs, and there is deliberately no Roster among them (§10).
 *
 * Learner membership belongs to the Class List and nowhere else. A Roster tab
 * inside the register is a second, editable copy of every learner's name, and
 * a second copy is a copy that disagrees — the register showing "Chanda
 * Mulenga" while the class list, the results and the reports show "Chanda M.
 * Mulenga". The register READS the class list and links to it.
 */
// `short` is what a phone shows: four full names do not fit 390px, and a tab
// strip that scrolls hides the tab a teacher is looking for.
const SECTIONS = [
  { key: 'daily', label: 'Mark Attendance', short: 'Mark' },
  { key: 'grid', label: 'Register Grid', short: 'Grid' },
  { key: 'summary', label: 'Term Summary', short: 'Summary' },
  { key: 'export', label: 'Print & Export', short: 'Print' },
]

// Register lifecycle state → Chip variant (colours carry meaning: amber =
// still being worked on, blue = handed in, red = closed).
const STATE_CHIP_VARIANT = {
  draft: 'amber',
  submitted: 'blue',
  locked: 'red',
  reopened: 'amber',
}

function defaultSection() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches) return 'grid'
  return 'daily'
}

/**
 * "Try again" starts the whole workspace afresh, listeners included. Marks not
 * sent yet are safe: they are kept on the device and picked up again.
 */
export default function AttendanceWorkspace(props) {
  const [attempt, setAttempt] = useState(0)
  return <Workspace key={attempt} {...props} onRetry={() => setAttempt((n) => n + 1)} />
}

function Workspace({ register, termSelection, onRetry }) {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const uid = currentUser?.uid
  const toast = useToast()
  const [section, setSection] = useState(defaultSection)
  // ONE date control for the whole grid tab: the week strip chooses the weeks
  // in the grid, and the grid reports the month they belong to so the paper
  // preview underneath shows the same stretch of the term (D3). `null` until
  // the grid has said — the default is the month containing today, else the last.
  const [pickedMonthKey, setPickedMonthKey] = useState(null)
  const [lockConfirm, setLockConfirm] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [reopenReason, setReopenReason] = useState('')
  const [stateBusy, setStateBusy] = useState(false)
  const reopenRef = useRef(null)
  const closeReopen = () => { setReopenOpen(false); setReopenReason('') }
  useStudioDialog(reopenRef, { open: reopenOpen, onEscape: () => { if (!stateBusy) closeReopen() } })
  const [customDates, setCustomDates] = useState({ start: '', end: '' })

  const registerHook = useClassRegister({
    register,
    termSelection,
    uid,
    onConflict: ({ date, learnerIds }) => {
      toast.info(`Another device also changed ${learnerIds.length} learner${learnerIds.length === 1 ? '' : 's'} on ${formatDateLong(date)}. Choose which marks to keep in Mark Attendance.`)
    },
  })
  const {
    termInfo, termId, termState, termDocLoaded, days, selectedDate, hydrated, loadError,
  } = registerHook

  const policy = useMemo(
    () => resolveAttendancePolicy(policyForTerm(registerHook.termDoc)),
    [registerHook.termDoc],
  )

  // Default month = the one containing today, else the last register month —
  // the same rule the grid used when it owned this state.
  const monthKey = useMemo(() => {
    if (pickedMonthKey) return pickedMonthKey
    const months = groupDaysByMonth(days)
    const current = months.find((m) => m.key === registerHook.todayIso?.slice(0, 7))
    return (current || months[months.length - 1])?.key || null
  }, [pickedMonthKey, days, registerHook.todayIso])

  const selectedDay = days.find((d) => d.date === selectedDate) || null
  const canMark = useMemo(
    () => canMarkDay({ day: selectedDay, termInfo, termState }),
    [selectedDay, termInfo, termState],
  )
  const stateInfo = REGISTER_STATES[termState] || REGISTER_STATES.draft
  const canEdit = stateInfo.editable

  const termMeta = { termId, term: termSelection?.term, year: termSelection?.year, teacherUid: register.teacherUid }

  async function moveState(state, reason = '') {
    setStateBusy(true)
    try {
      await setAttendanceTermState(register.id, uid, termMeta, { state, reason })
      toast.success(`Register ${REGISTER_STATES[state].label.toLowerCase()}.`)
    } catch (err) {
      toast.error(`Could not update the register state: ${err.message || 'unexpected error'}`)
    } finally {
      setStateBusy(false)
      setLockConfirm(false)
      setReopenOpen(false)
      setReopenReason('')
    }
  }

  /** Locking runs the same checks as finalising: once locked, marks still
      waiting on this device could never be sent. */
  function askToLock() {
    if (validateRegisterHook(registerHook).canFinalise) {
      setLockConfirm(true)
      return
    }
    toast.error('This register is not ready to lock. See what to fix under "Before you finalise".')
  }

  async function saveCustomDates(e) {
    e.preventDefault()
    if (!isValidIsoDate(customDates.start) || !isValidIsoDate(customDates.end) || customDates.start > customDates.end) {
      toast.error('Enter a valid start and end date (start before end).')
      return
    }
    try {
      await saveAttendanceTermSettings(register.id, uid, termMeta, {
        customStartDate: customDates.start,
        customEndDate: customDates.end,
        // Provenance metadata — printed registers and audits can always say
        // which calendar produced these dates.
        calendarSource: 'custom',
        calendarDatasetId: null,
        calendarVersion: null,
      })
      toast.success('Term dates saved — the register calendar is ready.')
    } catch (err) {
      toast.error(`Could not save term dates: ${err.message || 'unexpected error'}`)
    }
  }

  if (loadError) {
    return (
      <LoadFailed title="Couldn’t load the register."
        note="Your marks are safe. Check your internet connection, then try again."
        onRetry={onRetry} />
    )
  }

  // Calendar not configured: no MoE data for this year/term and no custom dates yet.
  if (!termInfo) {
    if (!termDocLoaded) {
      return <StillLoading><Skeleton className="h-10" /><Skeleton className="h-40" /></StillLoading>
    }
    return (
      <div className="theme-card border theme-border rounded-radius-md p-6 space-y-3">
        <p className="theme-text font-black">
          No official calendar preset exists for {termSelection?.term} {termSelection?.year}.
        </p>
        <p className="theme-text-muted text-sm">
          The bundled MoE presets cover 2026–2030; dates are never reused from another year. Enter this term&apos;s
          dates below (stored as school-customised dates), or review the{' '}
          <Link to="/teacher/calendar" className="theme-accent-text font-black">School Calendar</Link> page.
          When an official preset for {termSelection?.year} is released it can be added as a new versioned dataset.
        </p>
        <form onSubmit={saveCustomDates} className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="theme-text-muted text-xs font-black uppercase tracking-wider">Term start</span>
            <input type="date" value={customDates.start} onChange={(e) => setCustomDates((d) => ({ ...d, start: e.target.value }))}
              className="mt-1 block rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm" required />
          </label>
          <label className="block">
            <span className="theme-text-muted text-xs font-black uppercase tracking-wider">Term end</span>
            <input type="date" value={customDates.end} onChange={(e) => setCustomDates((d) => ({ ...d, end: e.target.value }))}
              className="mt-1 block rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm" required />
          </label>
          <Button type="submit" size="sm">Save term dates</Button>
        </form>
      </div>
    )
  }

  const teachingDayCount = registerDays(days).length
  const weekCount = buildTermWeeks(days, termInfo.startDate).length
  // Learners in class now. The register also keeps those who left, for the
  // days they were here, so they are counted apart.
  const inClass = registerHook.roster.filter(isActiveLearner).length
  const whoLeft = registerHook.roster.length - inClass
  const termRunning = registerHook.todayIso <= termInfo.endDate
  const marking = lockConfirm
    ? computeClassSummary({
      learners: registerHook.roster,
      days: markableDays(registerHook.daysWithRecords),
      term: { startDate: termInfo.startDate, endDate: termInfo.endDate },
      policy,
    }).marking
    : null
  const className = classDisplayName(register)
  const reopenUrl = whatsAppHelpUrl(
    `Hi ZedExams, please reopen the attendance register for ${className}, ${termSelection?.term} ${termSelection?.year}. Reason: `,
  )

  // What a finalised or reopened register can do next. A draft shows Finalise.
  const lifecycle = termState === 'submitted' || termState === 'reopened' ? (
    <>
      <Button type="button" variant="secondary" loading={stateBusy} disabled={!hydrated} onClick={askToLock} className="min-h-[48px]">Lock register</Button>
      {termState === 'submitted' && (
        <Button type="button" variant="ghost" loading={stateBusy} onClick={() => moveState('draft')} className="min-h-[48px]">Back to draft</Button>
      )}
    </>
  ) : null

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* context bar: who this register is for, the term, its state. On a
          phone the page above already names the class, so this is one line. */}
      <div className="sm:theme-card sm:border theme-border sm:rounded-radius-lg sm:p-4 flex flex-wrap items-start gap-2 sm:gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="hidden sm:block theme-text font-display font-black text-lg sm:text-xl">
            {className}
          </p>
          <p className="hidden sm:block theme-text-muted text-sm">
            {termSelection?.term}, {termSelection?.year}
            {register.school ? ` · ${register.school}` : ''}
            {register.classTeacherName ? ` · Class teacher: ${register.classTeacherName}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip variant={STATE_CHIP_VARIANT[termState] || STATE_CHIP_VARIANT.draft}>
              {stateInfo.label}
            </Chip>
            {/* Teacher-friendly term dates first; the calendar's dataset version
                is diagnostic detail and lives in the tooltip (§17). */}
            <span
              className="zx-chip zx-chip--neutral max-sm:hidden"
              title={`${formatDateLong(termInfo.startDate)} → ${formatDateLong(termInfo.endDate)} · Calendar source: ${calendarMetaForTerm(termInfo).label}`}
            >
              <span className="tabular-nums">{teachingDayCount}</span>&nbsp;teaching days
              {' · '}<span className="tabular-nums">{weekCount}</span>&nbsp;weeks
            </span>
            {/* The class list is the source of truth, and the register says so
                rather than keeping learners of its own (§9). */}
            {registerHook.rosterLoaded && (
              <Link
                to={`/teacher/register/${register.id}/class-list`}
                className="zx-chip zx-chip--green relative max-sm:after:absolute max-sm:after:-inset-y-3 max-sm:after:inset-x-0 max-sm:after:content-['']"
              >
                ✓ {inClass} learner{inClass === 1 ? '' : 's'} from Class List
              </Link>
            )}
            {registerHook.rosterLoaded && whoLeft > 0 && (
              <span className="theme-text-muted text-xs">+ {whoLeft} who left</span>
            )}
          </div>
          <p className="hidden sm:block theme-text-muted text-xs">
            {formatDateLong(termInfo.startDate)} → {formatDateLong(termInfo.endDate)}
          </p>
        </div>
        {termState === 'locked' && (
          <div className="flex flex-wrap items-center gap-x-3">
            {isAdmin ? (
              <Button type="button" size="sm" variant="secondary" loading={stateBusy} onClick={() => setReopenOpen(true)} className="min-h-[44px]">Reopen…</Button>
            ) : (
              <>
                <span className="theme-text-muted text-xs font-bold">You can view and print this register.</span>
                <a href={reopenUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center min-h-[44px] theme-accent-text text-sm font-black underline">
                  Ask ZedExams support to reopen it
                </a>
              </>
            )}
          </div>
        )}
      </div>

      {/* section switcher */}
      <nav className="flex gap-1 border-b theme-border" aria-label="Register sections">
        {SECTIONS.map((s) => (
          <button key={s.key} type="button" onClick={() => setSection(s.key)}
            aria-current={s.key === section ? 'page' : undefined}
            aria-label={s.label}
            className={`flex-1 sm:flex-none whitespace-nowrap px-2 sm:px-4 min-h-[44px] sm:py-3 text-sm sm:text-[15px] font-black border-b-[3px] -mb-px transition-colors ${
              s.key === section ? 'theme-accent-text border-current' : 'theme-text-muted border-transparent hover:theme-text'
            }`}>
            <span className="sm:hidden">{s.short}</span>
            <span className="hidden sm:inline">{s.label}</span>
          </button>
        ))}
      </nav>

      {!hydrated && <StillLoading><Skeleton className="h-10" /><Skeleton className="h-64" /></StillLoading>}

      {hydrated && section === 'daily' && (
        <MarkAttendanceView registerHook={registerHook} canMark={canMark} />
      )}
      {hydrated && section === 'grid' && (
        <AttendanceGridView
          registerHook={registerHook}
          canEdit={canEdit}
          policy={policy}
          onMonthChange={setPickedMonthKey}
        />
      )}
      {/* The paper preview belongs to the grid, not to daily marking. On a
          phone it was a permanently-visible, unreadably small sheet under the
          attendance rows (§24); the Print & Export tab is where a teacher goes
          when they want to see the page. It previews the month the weeks in
          the grid belong to — one date control for the whole tab (D3). */}
      {hydrated && section === 'grid' && (
        <RegisterPaperPreview
          registerHook={registerHook}
          register={register}
          uid={uid}
          teacherName={userProfile?.displayName || ''}
          fallbackSchoolName={userProfile?.school || ''}
          policy={policy}
          monthKey={monthKey}
        />
      )}
      {hydrated && section === 'summary' && (
        <div className="space-y-4">
          <TermWeekSummary registerHook={registerHook} policy={policy} />
          <RegisterValidationPanel
            registerHook={registerHook}
            stage={termState}
            canFinalise={canEdit}
            finalising={stateBusy}
            onFinalise={() => moveState('submitted')}
            actions={lifecycle}
          />
          <AttendanceInsightsPanel registerHook={registerHook} policy={policy} />
          {/* Everything the summary showed before the week table arrived —
              enrolment, today, the monthly trend, the mid-term break and the
              warning level — is still here, one press away. */}
          <details className="theme-card border theme-border rounded-radius-lg">
            <summary className="cursor-pointer select-none px-4 py-3 theme-text font-black text-sm min-h-[44px]">
              More figures and register settings
              <span className="theme-text-muted font-bold"> · enrolment, monthly trend, mid-term break, warning level</span>
            </summary>
            <div className="px-3 pb-3 sm:px-4 sm:pb-4">
              <AttendanceSummaryPanel registerHook={registerHook} policy={policy} uid={uid} canEdit={canEdit} />
            </div>
          </details>
        </div>
      )}
      {hydrated && section === 'export' && (
        <RegisterPrintView
          registerHook={registerHook}
          register={register}
          uid={uid}
          teacherName={userProfile?.displayName || ''}
          fallbackSchoolName={userProfile?.school || ''}
          policy={policy}
        />
      )}

      <ConfirmDialog
        open={lockConfirm}
        title="Lock this term's register?"
        message={(
          <>
            {marking && (marking.none > 0 || marking.part > 0) && (
              <strong className="block theme-text mb-1.5">{classMarkingText(marking)}</strong>
            )}
            {termRunning && (
              <strong className="block theme-text mb-1.5">The term runs until {formatDateLong(termInfo.endDate)}. Days still to come could not be marked.</strong>
            )}
            Lock the register when it is complete. You can still view and print it, but only ZedExams support can reopen it.
          </>
        )}
        confirmLabel="Lock register"
        cancelLabel="Not yet"
        loading={stateBusy}
        onConfirm={() => moveState('locked')}
        onCancel={() => setLockConfirm(false)}
      />

      {reopenOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" ref={reopenRef} role="dialog" aria-modal="true" aria-label="Reopen register" tabIndex={-1}>
          <div className="theme-card border theme-border rounded-radius-md w-full max-w-md p-4 space-y-3">
            <h2 className="theme-text font-black text-lg">Reopen locked register</h2>
            <p className="theme-text-muted text-sm">A reason is required and will be recorded in the audit trail.</p>
            <textarea value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} rows={3} maxLength={200}
              placeholder="Reason for reopening…"
              className="w-full rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={closeReopen}>Cancel</Button>
              <Button type="button" size="sm" loading={stateBusy} disabled={!reopenReason.trim()}
                onClick={() => moveState('reopened', reopenReason)}>
                Reopen register
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
