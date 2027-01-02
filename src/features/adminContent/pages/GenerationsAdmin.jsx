import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  countGenerations,
  listGenerationsPage,
  loadOwnerDirectory,
  PAGE_SIZE,
  ownerDisplay,
  setAdminFlag,
  resolveGeneration,
  isUnresolvedFailure,
  deleteGeneration,
  exportGenerationsCsv,
  formatDate,
  STATUS_COLOURS,
  TOOL_META,
} from '../../../utils/adminGenerationsService'
import { TOOL_META as TOOL_ROUTES } from '../../../utils/teacherLibraryService'
import { describeGeneration, humanizeTool } from '../lib/generationRowCore'
import { subjectSlugOf } from '../../../shared/utils/curriculumSelectorConstants'
import LoadedCountBar from '../../../shared/components/LoadedCountBar'
import useStudioAvailability from '../../../hooks/useStudioAvailability'
import { buildGeneratorQueryString } from '../../../utils/useFormDefaultsFromUrl'
// From the taxonomy module, not utils/teacherTools: that one sets up the
// generator callables, which the admin list doesn't use.
import { TEACHER_GRADES, TEACHER_SUBJECTS } from '../../../config/teacherTaxonomy'
import ActionMenu from '../../../shared/components/ActionMenu'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

/** Admin label first, then the teacher library's, then the tool id in words. */
function toolMeta(tool) {
  const label = TOOL_META[tool]?.label || TOOL_ROUTES[tool]?.label || humanizeTool(tool)
  const icon = TOOL_META[tool]?.icon || TOOL_ROUTES[tool]?.icon || '📄'
  return { label, icon }
}

const FILTER_KEYS = ['tool', 'status', 'grade', 'subject', 'search']

// The status as an admin reads it.
const STATUS_WORDS = { complete: 'Made', failed: 'Failed', flagged: 'To check', generating: 'Being made' }

/** Load-all stops here so one click can't read the whole collection forever. */
const LOAD_ALL_CAP = 5000

/**
 * Admin-only ops page at /admin/generations.
 * See what teachers are generating, spot problems, export for review.
 */
export default function GenerationsAdmin() {
  const toast = useToast()
  const { isAvailable } = useStudioAvailability()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  // uid → { name, email, role } | null. Loaded after the rows so the table
  // never waits on it; until it arrives a row shows the short uid.
  const [owners, setOwners] = useState({})
  const [status, setStatus] = useState('loading')
  const [errorMessage, setErrorMessage] = useState('')
  // Paging: the list used to stop at the newest 200 with no way to see more.
  const [cursor, setCursor] = useState(null)
  const [done, setDone] = useState(true)
  const [total, setTotal] = useState(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const ownersAskedRef = useRef(new Set())
  // In the address, so opening a document and coming back keeps them.
  const [params, setParams] = useSearchParams()
  const filters = useMemo(
    () => Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key) || ''])),
    [params],
  )
  const setFilter = (key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const phone = useIsMobile()
  const [savingIds, setSavingIds] = useState(new Set())
  // Generation row awaiting ConfirmDialog approval before permanent delete.
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  // Names for owners not asked about yet; merged in as they arrive.
  function loadOwners(data) {
    const fresh = [...new Set(data.map((r) => r.ownerUid))]
      .filter((u) => typeof u === 'string' && u && !ownersAskedRef.current.has(u))
    if (fresh.length === 0) return
    fresh.forEach((u) => ownersAskedRef.current.add(u))
    loadOwnerDirectory(fresh)
      .then((dir) => setOwners((prev) => ({ ...prev, ...dir })))
      .catch(() => {
        // names are a nicety; the uid column still works. Let a refresh ask again.
        fresh.forEach((u) => ownersAskedRef.current.delete(u))
      })
  }

  async function load() {
    setStatus('loading')
    ownersAskedRef.current = new Set()
    setOwners({})
    countGenerations().then(setTotal).catch(() => setTotal(null))
    try {
      const page = await listGenerationsPage()
      setRows(page.rows)
      setCursor(page.cursor)
      setDone(page.done)
      setStatus(page.rows.length === 0 ? 'empty' : 'ready')
      loadOwners(page.rows)
    } catch (err) {
      setErrorMessage(serverMessage(err) || 'Check your connection and try again.')
      setStatus('error')
    }
  }

  async function loadMore({ all = false } = {}) {
    if (done || loadingMore) return
    setLoadingMore(true)
    let next = cursor
    let loaded = rows.length
    try {
      do {
        const page = await listGenerationsPage({ cursor: next })
        next = page.cursor
        loaded += page.rows.length
        setRows((rs) => {
          const seen = new Set(rs.map((r) => r.id))
          return [...rs, ...page.rows.filter((r) => !seen.has(r.id))]
        })
        setCursor(page.cursor)
        setDone(page.done)
        loadOwners(page.rows)
        if (page.done) break
      } while (all && loaded < LOAD_ALL_CAP)
    } catch (err) {
      toast.error(`Could not load more. ${serverMessage(err)}`.trim())
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => { load() }, [])

  // Grade, subject and topic read from wherever each tool keeps them (the
  // studio's plan header, a scheme's term), not only from `inputs`.
  const described = useMemo(() => {
    const map = new Map()
    rows.forEach((r) => map.set(r.id, describeGeneration(r)))
    return map
  }, [rows])

  const toolOptions = useMemo(() => {
    const known = ['lesson_plan', 'lesson_plan_studio', 'scheme_of_work', 'weekly_forecast', 'worksheet', 'flashcards', 'rubric']
    const seen = [...new Set([...known, ...rows.map((r) => r.tool).filter(Boolean)])]
    return [
      { value: '', label: 'All tools' },
      ...seen.map((t) => ({ value: t, label: toolMeta(t).label })).sort((a, b) => a.label.localeCompare(b.label)),
    ]
  }, [rows])

  const filtered = useMemo(() => {
    const term = filters.search.trim().toLowerCase()
    const subjectKey = filters.subject ? subjectSlugOf(filters.subject) : ''
    return rows.filter((r) => {
      const d = described.get(r.id) || {}
      if (filters.tool && r.tool !== filters.tool) return false
      if (filters.status && r.status !== filters.status) return false
      if (filters.grade && d.gradeKey !== filters.grade) return false
      if (subjectKey && d.subjectKey !== subjectKey) return false
      if (term) {
        const owner = owners[r.ownerUid]
        const haystack = [
          r.id, d.topic, d.subtopic, d.subject, r.ownerUid, owner?.name, owner?.email,
        ].filter(Boolean).join(' ').toLowerCase()
        if (!haystack.includes(term)) return false
      }
      return true
    })
  }, [rows, filters, owners, described])

  const stats = useMemo(() => {
    const loaded = rows.length
    const complete = rows.filter((r) => r.status === 'complete').length
    // Match the dashboard "Needs attention" count — resolved failures are
    // kept for the audit trail but no longer flagged as outstanding.
    const failed = rows.filter(isUnresolvedFailure).length
    const flagged = rows.filter((r) => r.status === 'flagged' || r.visibility === 'flagged_for_review').length
    const costCents = rows.reduce((acc, r) => acc + Number(r.costUsdCents || 0), 0)
    return {
      total: total ?? loaded,
      loaded,
      complete,
      failed,
      flagged,
      costUsd: (costCents / 100).toFixed(2),
      shown: filtered.length,
    }
  }, [rows, filtered, total])

  async function onToggleFlag(row) {
    setSavingIds((s) => new Set([...s, row.id]))
    const willFlag = row.visibility !== 'flagged_for_review'
    const ok = await setAdminFlag(row.id, willFlag)
    if (ok) {
      setRows((rs) => rs.map((r) =>
        r.id === row.id ?
          { ...r, visibility: willFlag ? 'flagged_for_review' : 'reviewed' } :
          r,
      ))
      toast.success(willFlag ? 'Flagged for a second look.' : 'Flag removed.')
    } else {
      toast.error('Not saved. Check your connection and try again.')
    }
    setSavingIds((s) => { const n = new Set(s); n.delete(row.id); return n })
  }

  async function onToggleResolve(row) {
    setSavingIds((s) => new Set([...s, row.id]))
    const willResolve = !row.adminResolved
    const ok = await resolveGeneration(row.id, willResolve)
    if (ok) {
      setRows((rs) => rs.map((r) =>
        r.id === row.id ? { ...r, adminResolved: willResolve } : r,
      ))
      toast.success(willResolve ? 'Marked as dealt with.' : 'Opened again.')
    } else {
      toast.error('Not saved. Check your connection and try again.')
    }
    setSavingIds((s) => { const n = new Set(s); n.delete(row.id); return n })
  }

  // Retry a failed run by reopening the matching generator with the original
  // inputs prefilled (same mechanism as the library's "Generate similar").
  // A studio that is retired or withdrawn has no retry: the route it names
  // would just redirect. The message already says the right thing.
  function onRetry(row) {
    const route = isAvailable(row.tool) ? TOOL_ROUTES[row.tool]?.route : null
    if (!route) {
      toast.error('This tool can no longer be regenerated.')
      return
    }
    navigate(`${route}${buildGeneratorQueryString(row.inputs || {})}`)
  }

  function onDelete(row) {
    setPendingDelete(row)
  }

  async function performDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    try {
      const ok = await deleteGeneration(pendingDelete.id)
      if (ok) {
        setRows((rs) => rs.filter((r) => r.id !== pendingDelete.id))
        setTotal((n) => (n === null ? n : n - 1))
        toast.success('Deleted.')
      } else {
        toast.error('Not deleted. Check your connection and try again.')
      }
    } finally {
      setDeleteBusy(false)
      setPendingDelete(null)
    }
  }

  function onExport() {
    const withDisplay = filtered.map((r) => {
      const who = ownerDisplay(owners[r.ownerUid], r.ownerUid)
      return {
        ...r,
        display: {
          ...described.get(r.id),
          teacher: who.known ? who.primary : '',
          teacherEmail: owners[r.ownerUid]?.email || '',
        },
      }
    })
    exportGenerationsCsv(withDisplay,
      `zedexams-generations-${new Date().toISOString().slice(0, 10)}.csv`)
  }

  const whoMade = (row) => ownerDisplay(owners[row.ownerUid], row.ownerUid)
  /** "Lesson Plan: Types of Soil, Grade 6 Science" */
  const nameOf = (row) => {
    const d = described.get(row.id) || {}
    return `${toolMeta(row.tool).label}${d.topic ? `: ${d.topic}` : ''}${[d.grade, d.subject].some(Boolean) ? ` (${[d.grade, d.subject].filter(Boolean).join(' ')})` : ''}`
  }
  const isFlaggedRow = (row) => row.status === 'flagged' || row.visibility === 'flagged_for_review'
  /** Everything but View, for a phone card's menu. */
  const menuFor = (row) => [
    ...(row.status === 'failed' ? [
      ...(isAvailable(row.tool) && TOOL_ROUTES[row.tool]?.route ? [{ id: 'retry', label: 'Make it again', onSelect: () => onRetry(row) }] : []),
      { id: 'resolve', label: row.adminResolved ? 'Open it again' : 'Mark as dealt with', onSelect: () => onToggleResolve(row) },
    ] : []),
    { id: 'flag', label: isFlaggedRow(row) ? 'Remove the flag' : 'Flag for a second look', onSelect: () => onToggleFlag(row) },
    { id: 'delete', label: 'Delete', danger: true, onSelect: () => onDelete(row) },
  ]

  return (
    <div className="space-y-5">
      <SeoHelmet title="AI generations" noIndex />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-eyebrow">Admin</p>
          <h1 className="text-display-xl text-gray-800 mt-1">AI Generations</h1>
          <p className="text-body-sm text-gray-500 mt-1">
            Everything people have made with the AI tools, newest first.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold border-2 theme-border hover:bg-slate-50"
          >
            Refresh
          </button>
          <button
            onClick={onExport}
            disabled={filtered.length === 0}
            className="min-h-[44px] px-4 rounded-xl text-sm font-black text-white bg-gradient-to-r from-slate-700 to-slate-900 disabled:opacity-40"
          >
            Save as a spreadsheet ({filtered.length})
          </button>
        </div>
      </header>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Stat label="Total" value={stats.total.toLocaleString()} />
        <Stat label="Made" value={stats.complete} colour="emerald" />
        <Stat label="Failed" value={stats.failed} colour="rose" />
        <Stat label="To check" value={stats.flagged} colour="amber" />
        <Stat label="AI cost" value={`$${stats.costUsd}`} colour="indigo" />
        <Stat label="Showing" value={stats.shown} />
      </div>
      {!done && status === 'ready' && (
        <p className="text-sm text-gray-500">All of these but Total are for the {stats.loaded} loaded so far.</p>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 bg-white border-2 theme-border rounded-2xl p-3">
        <FilterSelect
          label="Tool"
          value={filters.tool}
          options={toolOptions}
          onChange={(v) => setFilter('tool', v)}
        />
        <FilterSelect
          label="Status"
          value={filters.status}
          options={[
            { value: '', label: 'All statuses' },
            { value: 'complete',   label: 'Made' },
            { value: 'failed',     label: 'Failed' },
            { value: 'flagged',    label: 'To check' },
            { value: 'generating', label: 'Being made' },
          ]}
          onChange={(v) => setFilter('status', v)}
        />
        <FilterSelect
          label="Grade"
          value={filters.grade}
          options={[{ value: '', label: 'All grades' }, ...TEACHER_GRADES]}
          onChange={(v) => setFilter('grade', v)}
        />
        <FilterSelect
          label="Subject"
          value={filters.subject}
          options={[{ value: '', label: 'All subjects' }, ...TEACHER_SUBJECTS]}
          onChange={(v) => setFilter('subject', v)}
        />
        <input
          type="search"
          value={filters.search}
          onChange={(e) => setFilter('search', e.target.value)}
          aria-label="Search"
          placeholder="Search a topic, a name or an email"
          className="px-3 py-2 rounded-lg border-2 theme-border focus:outline-none focus:border-emerald-400"
        />
      </div>

      {status === 'ready' && (
        <LoadedCountBar
          loaded={stats.loaded}
          total={total}
          done={done}
          loadingMore={loadingMore}
          onLoadMore={() => loadMore()}
          onLoadAll={() => loadMore({ all: true })}
          noun="documents"
          pageSize={PAGE_SIZE}
        />
      )}

      {status === 'loading' && <Loading />}
      {status === 'error' && <ContentLoadError title="Could not load the documents" message={errorMessage} onRetry={load} />}
      {status === 'empty' && <Empty />}
      {status === 'ready' && filtered.length === 0 && <NoResults />}
      {status === 'ready' && phone && filtered.length > 0 && (
        <ul className="space-y-3">
          {filtered.map((row) => {
            const who = whoMade(row)
            const d = described.get(row.id) || {}
            return (
              <li key={row.id} className="rounded-2xl border-2 bg-white p-4 theme-border">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-base font-black theme-text">{d.topic || toolMeta(row.tool).label}</p>
                  <StatusPill row={row} />
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {[d.topic ? toolMeta(row.tool).label : '', d.grade, d.subject].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 break-words text-sm text-slate-600">
                  {who.known
                    ? <Link to={`/admin/users/${row.ownerUid}`} className="font-bold underline">{who.primary}</Link>
                    : 'Name not known'}
                  {' · '}{formatDate(row.createdAt)}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <Link
                    to={`/admin/generations/${row.id}`}
                    className="inline-flex min-h-[44px] items-center rounded-xl bg-slate-800 px-5 text-sm font-black text-white no-underline"
                  >
                    View
                  </Link>
                  <ActionMenu label="More" caret ariaLabel={`More for ${nameOf(row)}`} items={menuFor(row)} buttonClassName="inline-flex min-h-[44px] items-center gap-1 rounded-xl border-2 px-4 text-sm font-bold theme-border theme-text" />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {status === 'ready' && !phone && filtered.length > 0 && (
        <div className="bg-white border-2 theme-border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b theme-border text-xs font-black uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="text-left px-3 py-2">When</th>
                  <th className="text-left px-3 py-2">Teacher</th>
                  <th className="text-left px-3 py-2">Tool</th>
                  <th className="text-left px-3 py-2">Grade</th>
                  <th className="text-left px-3 py-2">Topic</th>
                  <th className="text-right px-3 py-2">Cost</th>
                  <th className="text-right px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const tool = toolMeta(row.tool)
                  const d = described.get(row.id) || {}
                  const isFailed = row.status === 'failed'
                  const isUnresolved = isUnresolvedFailure(row)
                  const isFlagged = isFlaggedRow(row)
                  return (
                    <tr
                      key={row.id}
                      className={`border-b theme-border last:border-0 hover:bg-slate-50/50 ${
                        isUnresolved ? 'bg-rose-50/30' : isFlagged ? 'bg-amber-50/30' : ''
                      }`}
                    >
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600">{formatDate(row.createdAt)}</td>
                      <td className="px-3 py-2 min-w-[140px] max-w-[200px]" title={row.ownerUid}>
                        {(() => {
                          const who = ownerDisplay(owners[row.ownerUid], row.ownerUid)
                          if (!who.known) {
                            return <span className="text-xs text-slate-500">Name not known</span>
                          }
                          return (
                            <Link to={`/admin/users/${row.ownerUid}`} className="block hover:underline">
                              <span className="block text-xs font-bold theme-text truncate">{who.primary}</span>
                              {who.secondary && (
                                <span className="block text-xs text-slate-500 truncate">{who.secondary}</span>
                              )}
                            </Link>
                          )
                        })()}
                      </td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
                          <span>{tool.icon}</span>
                          <span className="font-bold">{tool.label}</span>
                        </span>
                        <span className="mt-1 block"><StatusPill row={row} /></span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {d.grade || '—'}
                        {d.subject && (
                          <span className="block text-xs text-slate-500 truncate max-w-[140px]">{d.subject}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 max-w-[220px] truncate" title={[d.topic, d.subtopic].filter(Boolean).join(' · ')}>
                        {d.topic || '—'}
                        {d.subtopic && (
                          <span className="block text-xs text-slate-500 truncate">
                            {d.subtopic}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-xs text-slate-600">
                        {row.costUsdCents ? `$${(row.costUsdCents / 100).toFixed(3)}` : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex w-[230px] flex-wrap items-center justify-end">
                        <Link
                          to={`/admin/generations/${row.id}`}
                          className="mr-1 inline-flex min-h-[40px] items-center px-2 text-sm font-bold text-emerald-700 hover:underline"
                        >
                          View
                        </Link>
                        {isFailed && (
                          <>
                            {isAvailable(row.tool) && TOOL_ROUTES[row.tool]?.route && (
                              <button
                                onClick={() => onRetry(row)}
                                className="mr-1 min-h-[40px] px-2 text-sm text-sky-700 hover:underline"
                              >
                                Make again
                              </button>
                            )}
                            <button
                              onClick={() => onToggleResolve(row)}
                              disabled={savingIds.has(row.id)}
                              className="mr-1 min-h-[40px] px-2 text-sm text-slate-600 hover:underline disabled:opacity-50"
                            >
                              {row.adminResolved ? 'Open again' : 'Dealt with'}
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => onToggleFlag(row)}
                          disabled={savingIds.has(row.id)}
                          className="mr-1 min-h-[40px] px-2 text-sm text-amber-600 hover:underline disabled:opacity-50"
                        >
                          {isFlagged ? 'Remove flag' : 'Flag'}
                        </button>
                        <button
                          onClick={() => onDelete(row)}
                          className="ml-3 min-h-[40px] px-2 text-sm text-rose-600 hover:underline"
                        >
                          Delete
                        </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this document?"
        message={pendingDelete ? (
          <>
            <strong className="theme-text">{nameOf(pendingDelete)}</strong>, made by{' '}
            <strong className="theme-text">{whoMade(pendingDelete).known ? whoMade(pendingDelete).primary : 'a teacher whose name we could not load'}</strong>,
            will be gone from their library for good. This cannot be undone.
          </>
        ) : ''}
        confirmLabel="Delete"
        variant="danger"
        loading={deleteBusy}
        onConfirm={performDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}

function StatusPill({ row }) {
  return (
    <span className="shrink-0">
      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-black ${STATUS_COLOURS[row.status] || 'bg-slate-100 text-slate-700'}`}>
        {STATUS_WORDS[row.status] || 'Not known'}
      </span>
      {row.status === 'failed' && row.adminResolved && (
        <span className="ml-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-black text-slate-600">Dealt with</span>
      )}
      {row.status !== 'flagged' && row.visibility === 'flagged_for_review' && (
        <span className="ml-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">To check</span>
      )}
    </span>
  )
}

/* ── Small components ───────────────────────────────────────── */

function Stat({ label, value, colour }) {
  const palette = {
    emerald: 'bg-emerald-50 border-emerald-100 text-emerald-700',
    rose:    'bg-rose-50    border-rose-100    text-rose-700',
    amber:   'bg-amber-50   border-amber-100   text-amber-700',
    indigo:  'bg-indigo-50  border-indigo-100  text-indigo-700',
    default: 'bg-white      theme-border   text-slate-700',
  }
  const cls = palette[colour] || palette.default
  return (
    <div className={`rounded-2xl border p-4 ${cls}`}>
      <div className="text-2xl font-black">{value}</div>
      <div className="text-xs font-black mt-1">{label}</div>
    </div>
  )
}

function FilterSelect({ label, value, options, onChange }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="px-3 py-2 rounded-lg border-2 theme-border focus:outline-none focus:border-emerald-400 bg-white"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}

function Loading() {
  return (
    <div className="bg-white border-2 theme-border rounded-2xl p-12 text-center">
      <div className="text-4xl mb-3 animate-bounce">🔎</div>
      <p className="text-slate-500">Loading…</p>
    </div>
  )
}

function Empty() {
  return (
    <div className="bg-white border-2 theme-border rounded-2xl p-12 text-center">
      <div className="text-5xl mb-3" aria-hidden="true">📄</div>
      <p className="font-black text-slate-800 mb-1">Nothing yet</p>
      <p className="text-sm text-slate-500 max-w-md mx-auto">
        The first thing somebody makes with an AI tool will show here.
      </p>
    </div>
  )
}

function NoResults() {
  return (
    <div className="bg-white border-2 theme-border rounded-2xl p-10 text-center">
      <p className="text-slate-600">Nothing matches in what is loaded.</p>
    </div>
  )
}
