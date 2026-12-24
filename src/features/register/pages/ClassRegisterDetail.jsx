/**
 * /teacher/register/:classId[/:tab] — a single Class Register.
 *
 * Tab shell for the in-class surfaces: Class List · SBA · Assessment Results ·
 * Mark Schedules · Reports · Progress. Class List is live; the rest land in
 * later phases (they read the same roster so learner names never get retyped).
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
import { nextRegisterGrade } from '../lib/classPromotion'
import { promoteClass } from '../lib/promoteClass'
import { TERMS, nextPeriod, formatPeriod } from '../../../utils/classTerms'
import { useToast } from '../../../shared/components/Toast'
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
import DeleteClassMessage from '../components/DeleteClassMessage'

const TABS = [
  { key: 'class-list', label: 'Class List' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'sba', label: 'SBA' },
  { key: 'results', label: 'Assessment Results' },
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
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmMoveUp, setConfirmMoveUp] = useState(false)
  const [movingUp, setMovingUp] = useState(false)
  const moveUpInFlight = useRef(false)

  // Unsaved-marks guard: MarkEntryGrid (mounted deep inside a tab) publishes
  // its dirty flag here so the tab links / back / Edit / Archive confirm before
  // an SPA navigation unmounts the grid and discards typed-but-unsaved marks.
  const guard = useRegisterUnsavedGuard()
  const guardLink = (e) => { if (!guard.confirmDiscardIfDirty()) e.preventDefault() }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(false)
    getRegister(classId)
      .then((r) => { if (!cancelled) setReg(r) })
      .catch((err) => {
        console.warn('[ClassRegisterDetail] load failed', err)
        // The rules refuse a class that is gone just as they refuse somebody
        // else's, so a refusal is "not found" and only the rest is a failure.
        if (!cancelled) setLoadError(err?.code !== 'permission-denied')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [classId])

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
      const { id, fields, added, leftBehind } = await promoteClass(reg, reg.teacherUid)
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
      toast.error(deleteRegisterErrorMessage(err))
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>
  }
  if (loadError) {
    return (
      <div role="alert" className="theme-card border border-red-300 rounded-radius-md p-8 text-center">
        <p className="theme-text font-black">Couldn&apos;t load this class</p>
        <p className="theme-text-muted text-sm mt-2">Your class is safe. Check your internet and try again.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="theme-accent-fill theme-on-accent rounded-xl px-5 py-2.5 text-sm font-black mt-4 mb-1"
        >
          Try again
        </button>
        <br />
        <Link to="/teacher/register" className="theme-accent-text text-sm font-black mt-2 inline-block">← Back to my classes</Link>
      </div>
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

  return (
    // Marks this subtree as "already guards its own links" (the tab links,
    // ← Class List and Edit all call guardLink; Archive gates imperatively).
    // TeacherLayout's shell-nav capture listener exempts exactly this region so
    // it doesn't double-prompt here — while still gating shared chrome rendered
    // inside <main> (e.g. TeacherTopBar's Quick Create links), which is NOT
    // register-owned and would otherwise discard unsaved marks.
    <div className="space-y-5" data-register-self-guarded>
      <SeoHelmet title={reg.className} path={`/teacher/register/${classId}`} noIndex />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/teacher/register" onClick={guardLink} className="theme-text-muted text-xs font-black uppercase tracking-wider hover:theme-accent-text">
            ← Class List
          </Link>
          <h1 className="theme-text font-display font-black text-2xl sm:text-3xl mt-1 truncate">{reg.className}</h1>
          <p className="theme-text-muted text-sm mt-1">
            {formatClassGrade(reg.grade)}
            {subjectMeta ? ` · ${subjectMeta.label}` : ''}
            {reg.school ? ` · ${reg.school}` : ''}
            {` · ${reg.learnerCount || 0} learner${reg.learnerCount === 1 ? '' : 's'}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/teacher/register/${classId}/edit`} onClick={guardLink}
            className="text-sm font-black theme-text-muted hover:theme-accent-text px-3 py-1.5">
            Edit
          </Link>
          {nextRegisterGrade(reg.grade) && (
            <button type="button" onClick={() => { if (guard.confirmDiscardIfDirty()) setConfirmMoveUp(true) }}
              className="text-sm font-black theme-accent-text px-3 py-1.5">
              Move class up ▸
            </button>
          )}
          {reg.status === 'archived' ? (
            <button type="button" onClick={handleRestore}
              className="text-sm font-black theme-accent-text px-3 py-1.5">
              Restore
            </button>
          ) : (
            <button type="button" onClick={() => { if (guard.confirmDiscardIfDirty()) setConfirmArchive(true) }}
              className="text-sm font-black theme-text-muted hover:text-red-500 px-3 py-1.5">
              Archive
            </button>
          )}
          <button type="button" onClick={() => { if (guard.confirmDiscardIfDirty()) setConfirmDelete(true) }}
            className="text-sm font-black text-red-600 hover:text-red-700 px-3 py-1.5">
            Delete
          </button>
        </div>
      </div>

      {/* Current term/year — new records file under this period; switching
          here never touches records already saved in other terms. */}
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
          className="theme-accent-text text-xs font-black px-2 py-1.5"
        >
          Advance to next term ▸
        </button>
      </div>

      {/* Tab nav — horizontally scrollable on small screens */}
      <nav className="flex gap-1 overflow-x-auto -mx-1 px-1 border-b theme-border">
        {TABS.map((t) => {
          const isActive = t.key === activeTab
          return (
            <Link
              key={t.key}
              to={`/teacher/register/${classId}/${t.key}`}
              onClick={guardLink}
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
        title={`Move ${reg.className} up to ${formatClassGrade(nextRegisterGrade(reg.grade))}?`}
        message={`This creates a new ${formatClassGrade(nextRegisterGrade(reg.grade))} class for ${(Number(reg.year) || new Date().getFullYear()) + 1} and copies the active learners into it. ${reg.className} and all its marks stay exactly as they are, and last year's SBA marks fill in automatically when you build the Final SBA.`}
        confirmLabel="Move class up"
        loading={movingUp}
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
    </div>
  )
}

