/**
 * /teacher/register/:classId[/:tab] — a single Class Register.
 *
 * Tab shell for the in-class surfaces: Class List · Attendance · SBA · Results ·
 * Mark Schedules · Reports · Progress. They all read the same roster, so
 * learner names never get retyped.
 *
 * ON A PHONE every tab but Class List is daily work, so the class title is one
 * line and Edit, Move up, the term, Archive and Delete sit behind one "More"
 * menu. The computer and the Class List tab show them all.
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  getRegister,
  archiveRegister,
  unarchiveRegister,
  deleteRegister,
  deleteRegisterErrorMessage,
  updateRegister,
} from '../../../utils/classRegister'
import { SUBJECTS } from '../../../config/curriculum'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import { nextRegisterGrade, promotedClassName } from '../lib/classPromotion'
import { promoteClass } from '../lib/promoteClass'
import { TERMS, nextPeriod, formatPeriod } from '../../../utils/classTerms'
import { useToast } from '../../../shared/components/Toast'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import ActionMenu from '../../../shared/components/ActionMenu'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import { ClassListPanel } from '../../classList/index'
import { useRegisterUnsavedGuard, RegisterUnsavedGuardProvider } from '../components/registerUnsavedGuard'
import AttendanceTab from '../components/AttendanceTab'
import MarkSchedulesTab from '../components/MarkSchedulesTab'
import ReportsTab from '../components/ReportsTab'
import SbaTab from '../components/SbaTab'
import AssessmentResultsTab from '../components/AssessmentResultsTab'
import ProgressTab from '../components/ProgressTab'
import { LoadFailed, StillLoading } from '../components/LoadState'
import DeleteClassMessage from '../components/DeleteClassMessage'

const TABS = [
  { key: 'class-list', label: 'Class List' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'sba', label: 'SBA' },
  { key: 'results', label: 'Results' },
  { key: 'schedules', label: 'Mark Schedules' },
  { key: 'reports', label: 'Reports' },
  { key: 'progress', label: 'Progress' },
]

export default function ClassRegisterDetail() {
  const { classId, tab } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const activeTab = TABS.some((t) => t.key === tab) ? tab : 'class-list'

  const [reg, setReg] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Set when the server refuses a delete because a term is locked.
  const [deleteLocked, setDeleteLocked] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmMoveUp, setConfirmMoveUp] = useState(false)
  const [movingUp, setMovingUp] = useState(false)
  const [newName, setNewName] = useState('')
  const moveUpInFlight = useRef(false)

  const isMobile = useIsMobile()
  const compact = isMobile && activeTab !== 'class-list'
  const [termOpen, setTermOpen] = useState(false)

  // Seven tabs do not fit a phone: keep the open one in view in the strip.
  // Only the strip moves, never the page.
  const tabsRef = useRef(null)
  useEffect(() => {
    const strip = tabsRef.current
    const tabLink = strip?.querySelector('[aria-current="page"]')
    if (!strip || !tabLink) return
    strip.scrollLeft = tabLink.offsetLeft - strip.offsetLeft - (strip.clientWidth - tabLink.offsetWidth) / 2
  }, [activeTab, reg])

  // Unsaved-marks guard: MarkEntryGrid (mounted deep inside a tab) publishes
  // its dirty flag here so the tab links / back / Edit / Archive confirm before
  // an SPA navigation unmounts the grid and discards typed-but-unsaved marks.
  const guard = useRegisterUnsavedGuard()
  const guardLink = (e) => { if (!guard.confirmDiscardIfDirty()) e.preventDefault() }

  useEffect(() => {
    let cancelled = false
    // The class as saved on this device, if the server is slow to answer.
    let saved = null
    setLoading(true)
    setLoadError(false)
    getRegister(classId, {
      onSaved: (r) => { if (!cancelled) { saved = r; setReg(r); setLoading(false) } },
    })
      .then((r) => {
        // Keep the object already on screen when nothing in it has changed.
        if (!cancelled && !(saved && JSON.stringify(saved) === JSON.stringify(r))) setReg(r)
      })
      .catch((err) => {
        console.warn('[ClassRegisterDetail] load failed', err)
        // The rules refuse a class that is gone just as they refuse somebody
        // else's, so a refusal is "not found" and only the rest is a failure.
        const gone = err?.code === 'permission-denied'
        if (cancelled || (saved && !gone)) return
        setReg(null)
        setLoadError(!gone)
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [classId, attempt])

  // Switch the class's current term/year. New marking records file under the
  // new period; existing records keep the period they were created in, so past
  // terms stay intact. The record/report/progress views default to this period.
  async function savePeriod(term, year) {
    const prev = { term: reg.term, year: reg.year }
    setReg((r) => ({ ...r, term, year })) // optimistic
    try {
      await updateRegister(classId, { term, year })
      toast.success(`Now in ${formatPeriod({ term, year })}.`)
    } catch (err) {
      setReg((r) => ({ ...r, ...prev })) // roll back
      toast.error(`Could not switch term: ${err.message || 'unexpected error'}`)
    }
  }

  async function handleMoveUp() {
    if (moveUpInFlight.current) return // a second click before React re-renders
    moveUpInFlight.current = true
    setMovingUp(true)
    try {
      const { id, fields, added, leftBehind } = await promoteClass(reg, reg.teacherUid, { className: newName })
      toast.success(`${fields.className} is ready with ${added} learner${added === 1 ? '' : 's'}${leftBehind ? ` (${leftBehind} not carried over)` : ''}.`)
      setConfirmMoveUp(false)
      navigate(`/teacher/register/${id}`)
    } catch (err) {
      setConfirmMoveUp(false)
      toast.error(err.message || 'Could not move the class up.')
      const openId = err.newClassId || err.existingClassId
      if (openId) navigate(`/teacher/register/${openId}`)
    } finally {
      // The ref IS the in-flight guard, so resetting it after the await is the point.
      // eslint-disable-next-line require-atomic-updates
      moveUpInFlight.current = false
      setMovingUp(false)
    }
  }

  async function handleArchive() {
    try {
      await archiveRegister(classId)
      toast.success('Class archived.')
      navigate('/teacher/register')
    } catch (err) {
      toast.error(`Could not archive: ${err.message || 'unexpected error'}`)
    } finally {
      setConfirmArchive(false)
      setDeleteLocked(false)
    }
  }

  async function handleRestore() {
    try {
      await unarchiveRegister(classId)
      setReg((r) => (r ? { ...r, status: 'active' } : r))
      toast.success('Class restored to your active list.')
    } catch (err) {
      toast.error(`Could not restore: ${err.message || 'unexpected error'}`)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    try {
      await deleteRegister(classId)
      toast.success('Class deleted.')
      setConfirmDelete(false)
      navigate('/teacher/register')
    } catch (err) {
      // An archived class is already where a locked one has to stay.
      if (err?.details?.code === 'ATTENDANCE_LOCKED' && reg.status !== 'archived') setDeleteLocked(true)
      else toast.error(deleteRegisterErrorMessage(err))
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return <StillLoading><Skeleton className="h-10" /><Skeleton className="h-64" /></StillLoading>
  }
  if (loadError) {
    return (
      <LoadFailed title="Couldn’t load this class" note="Your class is safe. Check your internet connection, then try again."
        onRetry={() => setAttempt((n) => n + 1)}>
        <Link to="/teacher/register" className="theme-accent-text text-sm font-black inline-block">← Back to my classes</Link>
      </LoadFailed>
    )
  }
  if (!reg) {
    return (
      <div className="theme-card border theme-border rounded-radius-md p-8 text-center">
        <p className="theme-text font-black">Class not found</p>
        <p className="theme-text-muted text-sm mt-2">This class was deleted, or it belongs to another account.</p>
        <Link to="/teacher/register" className="theme-accent-text text-sm font-black mt-2 inline-block">← Back to my classes</Link>
      </div>
    )
  }

  const subjectMeta = SUBJECTS.find((s) => s.id === reg.subject || s.label === reg.subject)
  // A small window of academic years around now + whatever the class is set to.
  const thisYear = new Date().getFullYear()
  const yearOptions = [...new Set([thisYear - 1, thisYear, thisYear + 1, thisYear + 2, Number(reg.year) || thisYear])]
    .filter(Boolean)
    .sort((a, b) => a - b)

  const nextGrade = nextRegisterGrade(reg.grade)
  const archived = reg.status === 'archived'
  // Marks typed but not saved are asked about before any of these leave the tab.
  const guarded = (fn) => () => { if (guard.confirmDiscardIfDirty()) fn() }
  const openMoveUp = guarded(() => { setNewName(promotedClassName(reg)); setConfirmMoveUp(true) })
  const openArchive = guarded(() => setConfirmArchive(true))
  const openDelete = guarded(() => setConfirmDelete(true))
  const learnerWords = `${reg.learnerCount || 0} learner${reg.learnerCount === 1 ? '' : 's'}`

  return (
    // Marks this subtree as "already guards its own links" (the tab links,
    // ← Class List and Edit all call guardLink; Archive gates imperatively).
    // TeacherLayout's shell-nav capture listener exempts exactly this region so
    // it doesn't double-prompt here — while still gating shared chrome rendered
    // inside <main> (e.g. TeacherTopBar's Quick Create links), which is NOT
    // register-owned and would otherwise discard unsaved marks.
    <div className={compact ? 'space-y-3' : 'space-y-5'} data-register-self-guarded>
      <SeoHelmet title={reg.className} path={`/teacher/register/${classId}`} noIndex />

      {compact && (
        <div className="flex items-center gap-1">
          <Link to="/teacher/register" onClick={guardLink} aria-label="Back to Class List"
            className="-ml-3 grid place-items-center w-11 h-11 shrink-0 theme-text-muted text-xl font-black">
            ←
          </Link>
          <h1 className="min-w-0 flex-1 truncate theme-text font-display font-black text-lg">
            {reg.className}
            <span className="theme-text-muted text-xs font-bold ml-2">{reg.term ? `${reg.term} · ` : ''}{learnerWords}</span>
          </h1>
          <ActionMenu
            label="⋯"
            ariaLabel="More for this class"
            buttonClassName="grid place-items-center w-11 h-11 theme-text text-2xl font-black leading-none"
            items={[
              { label: 'Edit class', onSelect: guarded(() => navigate(`/teacher/register/${classId}/edit`)) },
              { label: 'Change term or year', hint: `Now ${formatPeriod(reg)}`, onSelect: () => setTermOpen(true) },
              nextGrade && { label: 'Move class up', onSelect: openMoveUp },
              archived ? { label: 'Restore', onSelect: handleRestore } : { label: 'Archive', onSelect: openArchive },
              { label: 'Delete', danger: true, onSelect: openDelete },
            ]}
          />
        </div>
      )}

      {!compact && (
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/teacher/register" onClick={guardLink} className="theme-text-muted text-xs font-black uppercase tracking-wider hover:theme-accent-text max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center">
            ← Class List
          </Link>
          <h1 className="theme-text font-display font-black text-2xl sm:text-3xl mt-1 truncate">{reg.className}</h1>
          <p className="theme-text-muted text-sm mt-1">
            {formatClassGrade(reg.grade)}
            {subjectMeta ? ` · ${subjectMeta.label}` : ''}
            {reg.school ? ` · ${reg.school}` : ''}
            {` · ${learnerWords}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/teacher/register/${classId}/edit`} onClick={guardLink}
            className="text-sm font-black theme-text-muted hover:theme-accent-text px-3 py-1.5 max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center">
            Edit
          </Link>
          {nextGrade && (
            <button type="button" onClick={openMoveUp}
              className="text-sm font-black theme-accent-text px-3 py-1.5 max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center">
              Move class up ▸
            </button>
          )}
          {archived ? (
            <button type="button" onClick={handleRestore}
              className="text-sm font-black theme-accent-text px-3 py-1.5 max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center">
              Restore
            </button>
          ) : (
            <button type="button" onClick={openArchive}
              className="text-sm font-black theme-text-muted hover:text-red-500 px-3 py-1.5 max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center">
              Archive
            </button>
          )}
          <button type="button" onClick={openDelete}
            className="text-sm font-black text-red-600 hover:text-red-700 px-3 py-1.5 max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center">
            Delete
          </button>
        </div>
      </div>
      )}

      {/* Current term/year — new records file under this period; switching
          here never touches records already saved in other terms. */}
      {(!compact || termOpen) && (
      <div className="theme-card border theme-border rounded-radius-md p-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-black theme-text-muted uppercase tracking-wider">Current term</span>
        <select
          value={reg.term || ''}
          onChange={(e) => savePeriod(e.target.value, reg.year)}
          className="rounded-radius-md border theme-border theme-card theme-text px-2 py-1.5 text-sm font-bold"
          aria-label="Term"
        >
          {!TERMS.includes(reg.term) && <option value={reg.term || ''}>{reg.term || 'No term'}</option>}
          {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select
          value={reg.year || ''}
          onChange={(e) => savePeriod(reg.term, Number(e.target.value))}
          className="rounded-radius-md border theme-border theme-card theme-text px-2 py-1.5 text-sm font-bold"
          aria-label="Year"
        >
          {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button
          type="button"
          onClick={() => { const np = nextPeriod({ term: reg.term, year: reg.year }); savePeriod(np.term, np.year) }}
          className="theme-accent-text text-xs font-black px-2 py-1.5 max-sm:min-h-[44px]"
        >
          Advance to next term ▸
        </button>
        {compact && (
          <button type="button" onClick={() => setTermOpen(false)} className="theme-text-muted text-xs font-black px-2 py-1.5 ml-auto min-h-[44px]">
            Close
          </button>
        )}
      </div>
      )}

      {/* Tab nav — horizontally scrollable on small screens */}
      <nav ref={tabsRef} aria-label="Class pages" className="flex gap-1 overflow-x-auto -mx-1 px-1 border-b theme-border">
        {TABS.map((t) => {
          const isActive = t.key === activeTab
          return (
            <Link
              key={t.key}
              to={`/teacher/register/${classId}/${t.key}`}
              onClick={guardLink}
              aria-current={isActive ? 'page' : undefined}
              className={`whitespace-nowrap px-3 py-2.5 text-sm font-black border-b-2 transition-colors ${
                isActive ? 'theme-accent-text border-current' : 'theme-text-muted border-transparent hover:theme-text'
              }`}
            >
              {t.label}
            </Link>
          )
        })}
      </nav>

      {/* The grid that produces unsaved marks lives under these tabs; the
          provider lets it publish its dirty flag up to `guard` above. */}
      <RegisterUnsavedGuardProvider value={guard.contextValue}>
        {activeTab === 'class-list' && (
          <ClassListPanel register={reg} onRosterChange={(count) => setReg((r) => (r ? { ...r, learnerCount: count } : r))} />
        )}
        {activeTab === 'attendance' && <AttendanceTab register={reg} />}
        {activeTab === 'sba' && <SbaTab register={reg} />}
        {activeTab === 'results' && <AssessmentResultsTab register={reg} />}
        {activeTab === 'schedules' && <MarkSchedulesTab register={reg} />}
        {activeTab === 'reports' && <ReportsTab register={reg} />}
        {activeTab === 'progress' && <ProgressTab register={reg} />}
      </RegisterUnsavedGuardProvider>

      <ConfirmDialog
        open={confirmMoveUp}
        variant="primary"
        title={`Move ${reg.className} up to ${formatClassGrade(nextGrade)}?`}
        message={(
          <>
            <label htmlFor="move-up-name" className="block theme-text text-xs font-black mb-1">Name of the new class</label>
            <input id="move-up-name" value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)}
              className="w-full rounded-radius-md border theme-border theme-card theme-text px-3 min-h-[44px] text-sm font-bold mb-3" />
            This makes a new {formatClassGrade(nextGrade)} class for {(Number(reg.year) || thisYear) + 1} and
            copies the active learners into it. {reg.className} and all its marks stay exactly as they are, and
            last year&apos;s SBA marks fill in automatically when you build the Final SBA.
          </>
        )}
        confirmLabel="Move class up"
        loading={movingUp}
        confirmDisabled={!newName.trim()}
        onConfirm={handleMoveUp}
        onCancel={() => setConfirmMoveUp(false)}
      />
      <ConfirmDialog
        open={confirmArchive}
        title="Archive this class?"
        message="The class and its roster are kept for your records, but it moves out of your active list. You can restore it later."
        confirmLabel="Archive"
        onConfirm={handleArchive}
        onCancel={() => setConfirmArchive(false)}
      />
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${reg.className}?`}
        message={<DeleteClassMessage />}
        confirmLabel="Delete class"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        open={deleteLocked}
        variant="primary"
        title="This class can’t be deleted"
        message="This class has a locked attendance register, so it can only be archived. The class and its learners are kept for your records, out of your active list."
        confirmLabel="Archive class"
        onConfirm={handleArchive}
        onCancel={() => setDeleteLocked(false)}
      />
    </div>
  )
}

