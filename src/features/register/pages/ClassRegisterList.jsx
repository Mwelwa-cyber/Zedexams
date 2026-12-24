/**
 * /teacher/register — "My Classes": the teacher's Class Registers.
 *
 * Each register is one official class (e.g. "Grade 4 Blue") whose roster
 * drives SBA, Assessment Studio, mark schedules, reports, and progress.
 */

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import {
  listTeacherRegisters,
  unarchiveRegister,
  deleteRegister,
  deleteRegisterErrorMessage,
} from '../../../utils/classRegister'
import { countActiveRoster } from '../../../utils/classRoster'
import { settleWithin } from '../../../hooks/firestore/resultOutbox.js'
import { SUBJECTS } from '../../../config/curriculum'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import { Users } from '../../../shared/components/icons'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { LoadFailed } from '../components/LoadState'
import DeleteClassMessage from '../components/DeleteClassMessage'

// How long a card waits for the live learner count before showing the number
// stored on the class instead.
const LIVE_COUNT_WAIT_MS = 8000
// When the skeleton has been up this long, say that the list is still coming.
const SLOW_LOAD_NOTICE_MS = 3000
const COUNT_UNAVAILABLE = 'unavailable'

/**
 * The learner count a card shows: the live count of Active learners on the
 * roster (what the class page shows), or — when that could not be read — the
 * count stored on the class. `null` while the live count is still on its way.
 */
function cardLearnerCount(klass, live) {
  if (typeof live === 'number') return live
  if (live === COUNT_UNAVAILABLE) return Number(klass.learnerCount) || 0
  return null
}

function classMeta(klass) {
  const subjectMeta = SUBJECTS.find((s) => s.id === klass.subject || s.label === klass.subject)
  return `${formatClassGrade(klass.grade)}${klass.term ? ` · ${klass.term}` : ''}${klass.year ? ` · ${klass.year}` : ''}${subjectMeta ? ` · ${subjectMeta.label}` : (klass.subject ? ` · ${klass.subject}` : '')}`
}

/** An archived class: out of the active list, restorable or deletable here. */
function ArchivedRow({ klass, busy, onRestore, onDelete }) {
  return (
    <li className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-4">
      <div className="flex-1 min-w-0">
        <Link to={`/teacher/register/${klass.id}`} className="theme-text font-black text-sm truncate hover:theme-accent-text block">
          {klass.className}
        </Link>
        <p className="theme-text-muted text-xs mt-1">{classMeta(klass)}</p>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" disabled={busy} onClick={() => onRestore(klass)}
          className="text-sm font-black theme-accent-text px-3 py-1.5 disabled:opacity-50">
          Restore
        </button>
        <button type="button" disabled={busy} onClick={() => onDelete(klass)}
          className="text-sm font-black text-red-600 hover:text-red-700 px-3 py-1.5 disabled:opacity-50">
          Delete
        </button>
      </div>
    </li>
  )
}

function RegisterRow({ klass, liveCount }) {
  const count = cardLearnerCount(klass, liveCount)
  return (
    <li>
      <Link
        to={`/teacher/register/${klass.id}`}
        className="flex flex-wrap sm:flex-nowrap items-start gap-3 p-4 hover:theme-bg-subtle transition-colors"
      >
        <span className="flex-shrink-0 w-10 h-10 rounded-xl theme-accent-fill theme-on-accent grid place-items-center">
          <Users size={20} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="theme-text font-black text-sm truncate">{klass.className}</p>
          <p className="theme-text-muted text-xs mt-1">{classMeta(klass)}</p>
          <p className="theme-text-muted text-[11px] mt-1">
            {count === null
              ? 'Counting learners…'
              : `${count} learner${count === 1 ? '' : 's'}`}
            {klass.school ? ` · ${klass.school}` : ''}
          </p>
        </div>
        <span className="theme-accent-text text-xs font-black uppercase tracking-wider self-center">Open →</span>
      </Link>
    </li>
  )
}

export default function ClassRegisterList() {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [classes, setClasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [errored, setErrored] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // Archived classes load only when the teacher opens that section.
  const [showArchived, setShowArchived] = useState(false)
  const [archived, setArchived] = useState(null)
  const [archivedErrored, setArchivedErrored] = useState(false)
  const [archivedAttempt, setArchivedAttempt] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  // classId → live Active-learner count, or COUNT_UNAVAILABLE.
  const [liveCounts, setLiveCounts] = useState({})
  const countRequested = useRef(new Set())
  const unmounted = useRef(false)
  useEffect(() => {
    unmounted.current = false
    return () => { unmounted.current = true }
  }, [])
  const [slowLoad, setSlowLoad] = useState(false)

  useEffect(() => {
    if (!currentUser) return undefined
    let cancelled = false
    setLoading(true)
    listTeacherRegisters(currentUser.uid, { status: 'active', limit: 100, preferCache: true })
      .then((rows) => { if (!cancelled) setClasses(rows) })
      .catch((err) => {
        console.warn('[ClassRegisterList] load failed', err)
        if (!cancelled) setErrored(true)
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [currentUser, attempt])

  useEffect(() => {
    if (!loading) return undefined
    const timer = setTimeout(() => setSlowLoad(true), SLOW_LOAD_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [loading])

  // Count each class's learners from its roster (read-only). The number stored
  // on the class is only a cache that can go stale; the class page counts the
  // roster, so the card does too.
  // A count is asked for once per class and always lands (a number, or
  // COUNT_UNAVAILABLE after LIVE_COUNT_WAIT_MS), so a card never stays on
  // "Counting learners…" — only unmounting drops the answer.
  useEffect(() => {
    async function loadCount(classId) {
      let count
      try {
        count = await settleWithin(countActiveRoster(classId), LIVE_COUNT_WAIT_MS, COUNT_UNAVAILABLE)
      } catch (err) {
        console.warn('[ClassRegisterList] learner count failed', err)
        count = COUNT_UNAVAILABLE
      }
      if (!unmounted.current) setLiveCounts((prev) => ({ ...prev, [classId]: count }))
    }
    for (const klass of classes) {
      if (countRequested.current.has(klass.id)) continue
      countRequested.current.add(klass.id)
      loadCount(klass.id)
    }
  }, [classes])

  useEffect(() => {
    if (!currentUser || !showArchived || archived !== null) return undefined
    let cancelled = false
    setArchivedErrored(false)
    listTeacherRegisters(currentUser.uid, { status: 'archived', limit: 100 })
      .then((rows) => { if (!cancelled) setArchived(rows) })
      .catch((err) => {
        console.warn('[ClassRegisterList] archived load failed', err)
        if (!cancelled) setArchivedErrored(true)
      })
    return () => { cancelled = true }
  }, [currentUser, showArchived, archived, archivedAttempt])

  async function handleRestore(klass) {
    setBusyId(klass.id)
    try {
      await unarchiveRegister(klass.id)
      setArchived((rows) => (rows || []).filter((r) => r.id !== klass.id))
      setClasses((rows) => [{ ...klass, status: 'active' }, ...rows])
      toast.success(`${klass.className} is back in your class list.`)
    } catch (err) {
      toast.error(`Could not restore: ${err.message || 'unexpected error'}`)
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete() {
    const klass = pendingDelete
    if (!klass) return
    setBusyId(klass.id)
    try {
      await deleteRegister(klass.id)
      setArchived((rows) => (rows || []).filter((r) => r.id !== klass.id))
      toast.success(`${klass.className} deleted.`)
    } catch (err) {
      toast.error(deleteRegisterErrorMessage(err))
    } finally {
      setBusyId(null)
      setPendingDelete(null)
    }
  }

  return (
    <div className="space-y-5">
      <SeoHelmet title="Class List" path="/teacher/register" noIndex />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="theme-text font-display font-black text-2xl sm:text-3xl">Class List</h1>
          <p className="theme-text-muted text-sm mt-1 max-w-prose">
            Build one official class list per class. Enter it once — then SBA,
            mark schedules, results, and reports load every learner for you, so
            you never type names twice.
          </p>
        </div>
        <Link
          to="/teacher/register/new"
          className="theme-accent-fill theme-on-accent rounded-full px-4 py-2 text-sm font-black hover:opacity-90"
        >
          + New class
        </Link>
      </div>

      {loading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-radius-md" />)}
          <p role="status" className="theme-text-muted text-xs">
            {slowLoad
              ? 'Still loading your classes. This can take a few seconds on a slow connection.'
              : 'Loading your classes…'}
          </p>
        </div>
      ) : errored ? (
        <LoadFailed title="Couldn’t load your classes" onRetry={() => { setErrored(false); setAttempt((n) => n + 1) }} />
      ) : classes.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-8 text-center">
          <div className="text-5xl mb-3">📋</div>
          <h2 className="theme-text font-black text-lg">No classes yet</h2>
          <p className="theme-text-muted text-sm mt-2 max-w-md mx-auto">
            Create your first class — for example &ldquo;Grade 4 Blue&rdquo; — then
            add learners by typing, pasting names, uploading an Excel file or
            taking a photo of your list.
          </p>
          <Link
            to="/teacher/register/new"
            className="mt-4 inline-block theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 text-sm font-black hover:opacity-90"
          >
            Create my first class
          </Link>
        </div>
      ) : (
        <ul className="theme-card border theme-border rounded-radius-md divide-y divide-[var(--border)] overflow-hidden">
          {classes.map((k) => <RegisterRow key={k.id} klass={k} liveCount={liveCounts[k.id]} />)}
        </ul>
      )}

      {!loading && !errored && (
        <section className="space-y-2">
          <button
            type="button"
            aria-expanded={showArchived}
            onClick={() => setShowArchived((v) => !v)}
            className="theme-text-muted text-xs font-black uppercase tracking-wider hover:theme-accent-text"
          >
            {showArchived ? '▾' : '▸'} Archived classes
          </button>
          {showArchived && (
            archivedErrored ? (
              <LoadFailed title="Couldn’t load your archived classes" onRetry={() => setArchivedAttempt((n) => n + 1)} />
            ) : archived === null ? (
              <Skeleton className="h-16 rounded-radius-md" />
            ) : archived.length === 0 ? (
              <p className="theme-text-muted text-sm">No archived classes.</p>
            ) : (
              <ul className="theme-card border theme-border rounded-radius-md divide-y divide-[var(--border)] overflow-hidden">
                {archived.map((k) => (
                  <ArchivedRow
                    key={k.id}
                    klass={k}
                    busy={busyId === k.id}
                    onRestore={handleRestore}
                    onDelete={setPendingDelete}
                  />
                ))}
              </ul>
            )
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete ${pendingDelete?.className || 'this class'}?`}
        message={<DeleteClassMessage />}
        confirmLabel="Delete class"
        loading={Boolean(pendingDelete) && busyId === pendingDelete.id}
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
