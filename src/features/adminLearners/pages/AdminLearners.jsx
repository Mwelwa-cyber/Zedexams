import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Search, Download, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Users } from '../../../shared/components/icons'
import { useFirestore, ADMIN_QUERY_LIMIT } from '../../../hooks/useFirestore'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import Icon from '../../../shared/components/Icon'
import Skeleton from '../../../shared/components/Skeleton'
import { downloadCSV } from '../../../utils/csvExport'
import { useAdminUsersPaged } from '../../../hooks/useAdminUsersPaged.js'
import LoadedCountBar from '../../../shared/components/LoadedCountBar'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useOnlineNow } from '../../../hooks/useOnlineNow'
import AdminOnlineNow from '../../../components/ui/AdminOnlineNow'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'

// The learner catalogue's grades, from the canonical model — a documented
// FILTER on the one ladder (quizzes and lessons are authored for upper
// primary only), never a list of its own.
const GRADES = gradesForFeature('learner-catalogue').map((g) => gradeNumberOf(g.code))
const PAGE_SIZE_OPTIONS = [20, 50, 100]
const DEFAULT_PAGE_SIZE = 20
const RESULTS_WINDOW = 1000

function pctColor(p) {
  if (p >= 70) return 'text-green-600'
  if (p >= 50) return 'text-yellow-600'
  return 'text-red-500'
}

function StatCard({ icon, label, value, color = 'green', loading, hint }) {
  const colors = {
    green:  'bg-green-50  text-green-600  border-green-100',
    blue:   'bg-blue-50   text-blue-600   border-blue-100',
    orange: 'bg-orange-50 text-orange-600 border-orange-100',
    purple: 'bg-purple-50 text-purple-600 border-purple-100',
    yellow: 'bg-yellow-50 text-yellow-600 border-yellow-100',
    red:    'bg-red-50    text-red-600    border-red-100',
  }
  return (
    <div className={`rounded-2xl border p-4 shadow-elev-sm ${colors[color]}`}>
      <div className="text-2xl mb-1" aria-hidden="true">{icon}</div>
      <div className="text-gray-800 font-black" style={{ fontSize: 20 }}>
        {loading ? <Skeleton height={20} width={40} /> : value}
      </div>
      <div className="text-xs font-bold mt-0.5" style={{ color: 'inherit' }}>{label}</div>
      {/* Wraps rather than truncating: "Avg < 50% (min 2 attempts)" was cut
          to "Avg < 50% (…" on the narrow six-card row. */}
      {hint && <div className="text-xs text-gray-500 mt-0.5 leading-snug break-words">{hint}</div>}
    </div>
  )
}

function Pill({ children, color }) {
  return <span className={`inline-block whitespace-nowrap text-xs font-bold px-2 py-0.5 rounded-full ${color}`}>{children}</span>
}

// A learner who signed up (often with Google) but has not finished the setup
// wizard has no `grade` on their profile yet — the wizard asks for it.
function hasGrade(l) {
  return l.grade !== null && l.grade !== undefined && String(l.grade).trim() !== ''
}

function fmtDate(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function AdminLearners() {
  // Learners come a page at a time with the true total beside them
  // (useAdminUsersPaged). Test counts and averages are built from the most
  // recent RESULTS_WINDOW results of the last 90 days — a window, and the
  // page says so when it is full.
  const { getResultsInWindow } = useFirestore()
  const {
    users, total, loading: usersLoading, loadingMore, error: usersError, done, loadMore, loadAll,
  } = useAdminUsersPaged('learner')

  const [results, setResults] = useState([])
  const [resultsLoading, setResultsLoading] = useState(true)
  const [resultsFailed, setResultsFailed] = useState(false)
  const [resultsReload, setResultsReload] = useState(0)
  const loading = usersLoading || resultsLoading

  const [search, setSearch]   = useState('')
  const debouncedSearch = useDebouncedValue(search, 200)
  const [gradeF, setGradeF]   = useState('')
  const [statusF, setStatusF] = useState('')
  const online = useOnlineNow({ group: 'learner' })
  const [sortBy, setSortBy]   = useState('registered_desc')
  const [page, setPage]       = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  useEffect(() => {
    let cancelled = false
    getResultsInWindow(RESULTS_WINDOW).then((r) => {
      if (cancelled) return
      setResults(r)
      setResultsFailed(false)
      setResultsLoading(false)
    }).catch(() => {
      if (cancelled) return
      setResultsFailed(true)
      setResultsLoading(false)
      // "Has tests" and "no tests" cannot be answered without the results.
      setStatusF(v => (v === 'active' || v === 'inactive' ? '' : v))
    })
    return () => { cancelled = true }
  }, [getResultsInWindow, resultsReload])

  // Map: userId → { count, avg, best, weakest, last }
  const perLearner = useMemo(() => {
    const map = {}
    results.forEach(r => {
      const uid = r.userId
      if (!uid) return
      if (!map[uid]) map[uid] = { count: 0, totalPct: 0, subjects: {}, last: null }
      const m = map[uid]
      m.count += 1
      m.totalPct += Number(r.percentage) || 0
      const subj = r.subject || 'Unknown'
      if (!m.subjects[subj]) m.subjects[subj] = { totalPct: 0, count: 0 }
      m.subjects[subj].totalPct += Number(r.percentage) || 0
      m.subjects[subj].count += 1
      const ts = r.completedAt?.toMillis?.() ?? (r.completedAt ? new Date(r.completedAt).getTime() : 0)
      if (!m.last || ts > m.last) m.last = ts
    })
    Object.values(map).forEach(m => {
      m.avg = m.count > 0 ? Math.round(m.totalPct / m.count) : 0
      const subjEntries = Object.entries(m.subjects).map(([s, v]) => ({
        subject: s,
        avg: v.count > 0 ? Math.round(v.totalPct / v.count) : 0,
        count: v.count,
      }))
      if (subjEntries.length) {
        m.best    = subjEntries.slice().sort((a, b) => b.avg - a.avg)[0]
        m.weakest = subjEntries.slice().sort((a, b) => a.avg - b.avg)[0]
      }
    })
    return map
  }, [results])

  // Exclude suspended + soft-deleted accounts so the row count here
  // matches the "Learners" tile on the admin dashboard. Docs missing
  // the lifecycle `status` field are treated as active (same convention
  // as AdminUsersList and the user-create firestore rule default).
  const learners = useMemo(
    () => users.filter(u => {
      if (u.role !== 'learner' && u.role !== 'student') return false
      const status = u.status || 'active'
      return status !== 'suspended' && status !== 'deleted'
    }),
    [users],
  )

  // Summary stats
  const summary = useMemo(() => {
    const totalLearners = learners.length
    const totalTests    = results.length
    const activeIds     = new Set(results.map(r => r.userId))
    const inactive      = learners.filter(l => !activeIds.has(l.id)).length
    const noGrade       = learners.filter(l => !hasGrade(l)).length

    // Most attempted subject
    const subjectCounts = {}
    results.forEach(r => {
      const s = r.subject || 'Unknown'
      subjectCounts[s] = (subjectCounts[s] || 0) + 1
    })
    const mostAttempted = Object.entries(subjectCounts).sort((a, b) => b[1] - a[1])[0]

    // Highest-scoring learner (min 2 attempts, by avg)
    const rankable = learners
      .map(l => ({ learner: l, agg: perLearner[l.id] }))
      .filter(x => x.agg && x.agg.count >= 2)
      .sort((a, b) => b.agg.avg - a.agg.avg)
    const topScorer = rankable[0]

    // Struggling (avg < 50, min 2 attempts)
    const struggling = rankable.filter(x => x.agg.avg < 50).length

    return {
      totalLearners,
      totalTests,
      inactive,
      mostAttempted: mostAttempted ? `${mostAttempted[0]} (${mostAttempted[1]})` : '—',
      topScorer: topScorer
        ? `${topScorer.learner.displayName || 'Learner'} — ${topScorer.agg.avg}%`
        : '—',
      struggling,
      noGrade,
    }
  }, [learners, results, perLearner])

  // Filter + sort
  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase()
    const rows = learners.filter(l => {
      if (gradeF === 'none') { if (hasGrade(l)) return false }
      else if (gradeF && String(l.grade) !== gradeF) return false
      if (statusF === 'premium' && !hasPremiumAccess(l)) return false
      if (statusF === 'free'    && hasPremiumAccess(l))  return false
      if (statusF === 'active'  && !perLearner[l.id]?.count)     return false
      if (statusF === 'inactive' && perLearner[l.id]?.count)     return false
      if (statusF === 'online'  && !online.onlineIds.has(l.id))  return false
      if (q) {
        const hay = [
          l.displayName, l.email, l.id, l.school, l.grade, l.username,
        ].filter(Boolean).join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    rows.sort((a, b) => {
      const aAgg = perLearner[a.id] || {}
      const bAgg = perLearner[b.id] || {}
      switch (sortBy) {
        case 'name_asc':       return (a.displayName || '').localeCompare(b.displayName || '')
        case 'name_desc':      return (b.displayName || '').localeCompare(a.displayName || '')
        case 'tests_desc':     return (bAgg.count || 0) - (aAgg.count || 0)
        case 'avg_desc':       return (bAgg.avg   || 0) - (aAgg.avg   || 0)
        case 'avg_asc':        return (aAgg.avg   || 0) - (bAgg.avg   || 0)
        case 'registered_asc': {
          const ax = a.createdAt?.toMillis?.() ?? 0
          const bx = b.createdAt?.toMillis?.() ?? 0
          return ax - bx
        }
        case 'registered_desc':
        default: {
          const ax = a.createdAt?.toMillis?.() ?? 0
          const bx = b.createdAt?.toMillis?.() ?? 0
          return bx - ax
        }
      }
    })
    return rows
  }, [learners, perLearner, debouncedSearch, gradeF, statusF, sortBy, online.onlineIds])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage   = Math.min(page, totalPages)
  const pageRows   = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  // Reset to page 1 whenever the filter or page size changes — otherwise
  // the user can end up parked on an empty page beyond the new last page.
  useEffect(() => { setPage(1) }, [debouncedSearch, gradeF, statusF, sortBy, pageSize])

  function handleExport() {
    const rows = filtered.map(l => {
      const agg = perLearner[l.id] || {}
      return {
        id: l.id,
        name: l.displayName || '',
        email: l.email || '',
        grade: l.grade ?? '',
        school: l.school || '',
        plan: hasPremiumAccess(l) ? 'premium' : 'free',
        registeredAt: fmtDate(l.createdAt),
        testsWritten: resultsFailed ? '' : (agg.count || 0),
        averageScore: agg.count ? `${agg.avg}%` : '',
        bestSubject: agg.best ? `${agg.best.subject} (${agg.best.avg}%)` : '',
      }
    })
    downloadCSV(`zedexams-learners-${new Date().toISOString().slice(0, 10)}.csv`, rows)
  }

  return (
    <div className="space-y-5">
      <SeoHelmet title="Learners" noIndex />
      <div>
        <p className="text-eyebrow">Admin overview</p>
        <h1 className="text-display-xl text-gray-800 mt-1 flex items-center gap-2">
          <Icon as={Users} size="md" /> Learners
        </h1>
        <p className="text-body-sm text-gray-500 mt-1">
          Registered learners, their tests, and performance at a glance.
        </p>
      </div>

      <AdminOnlineNow
        group="learner"
        rows={online.rows}
        loading={online.loading}
        error={online.error}
        refreshedAt={online.refreshedAt}
        onRefresh={online.refresh}
        onlineOnly={statusF === 'online'}
        onToggleOnlineOnly={() => setStatusF(v => (v === 'online' ? '' : 'online'))}
      />

      {usersError && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 text-red-700 p-3 text-xs font-bold">
          {usersError}
        </div>
      )}

      {!loading && (
        <LoadedCountBar
          loaded={users.length}
          total={total}
          done={done}
          loadingMore={loadingMore}
          onLoadMore={loadMore}
          onLoadAll={loadAll}
          noun="learner accounts"
          pageSize={ADMIN_QUERY_LIMIT}
        />
      )}

      {!loading && resultsFailed && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 text-red-700 p-3 text-xs font-bold">
          Could not load test results, so test counts and averages are not shown.{' '}
          <button
            type="button"
            onClick={() => { setResultsLoading(true); setResultsReload(n => n + 1) }}
            className="underline"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && results.length >= RESULTS_WINDOW && (
        <div className="rounded-2xl border border-yellow-200 bg-yellow-50 text-yellow-800 p-3 text-xs font-bold">
          Test counts and averages use the most recent {RESULTS_WINDOW.toLocaleString()} results
          from the last 90 days. Open a learner to see their full history.
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          icon="👥" label="Total Learners" value={summary.totalLearners} color="green" loading={loading}
          hint={[!done ? 'Loaded so far' : '', summary.noGrade ? `${summary.noGrade} with no grade yet` : ''].filter(Boolean).join(' · ') || undefined}
        />
        <StatCard icon="📝" label="Tests Written"    value={resultsFailed ? '—' : summary.totalTests} color="blue"   loading={loading} hint="Last 90 days" />
        <StatCard icon="🔥" label="Most Attempted"   value={summary.mostAttempted}        color="orange" loading={loading} />
        <StatCard icon="🏆" label="Top Scorer"       value={summary.topScorer}            color="purple" loading={loading} />
        <StatCard icon="📭" label="No Tests"         value={resultsFailed ? '—' : summary.inactive}   color="yellow" loading={loading} hint="Last 90 days" />
        <StatCard icon="⚠️" label="Below Expected"   value={resultsFailed ? '—' : summary.struggling} color="red"    loading={loading} hint="Average under 50%, 2+ tests" />
      </div>

      {/* Filter bar */}
      <div className="bg-white border theme-border rounded-2xl p-3 shadow-elev-sm">
        <div className="flex flex-wrap gap-2 items-stretch">
          <div className="flex-1 min-w-[200px] relative">
            <Icon as={Search} size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, email, ID, school…"
              aria-label="Search learners"
              className="w-full border-2 border-gray-200 rounded-xl pl-9 pr-3 py-2 text-sm focus:border-green-500 focus:outline-none"
            />
          </div>
          <select
            value={gradeF}
            onChange={e => setGradeF(e.target.value)}
            aria-label="Filter by grade"
            className="border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
          >
            <option value="">All Grades</option>
            {GRADES.map(g => <option key={g} value={g}>Grade {g}</option>)}
            <option value="none">No grade yet</option>
          </select>
          <select
            value={statusF}
            onChange={e => setStatusF(e.target.value)}
            aria-label="Filter by status"
            className="border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
          >
            <option value="">All Status</option>
            <option value="online">Online now</option>
            <option value="active" disabled={resultsFailed}>Has tests in the last 90 days</option>
            <option value="inactive" disabled={resultsFailed}>No tests in the last 90 days</option>
            <option value="premium">Premium</option>
            <option value="free">Free</option>
          </select>
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
            aria-label="Sort learners"
            className="border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
          >
            <option value="registered_desc">Newest first</option>
            <option value="registered_asc">Oldest first</option>
            <option value="name_asc">Name A→Z</option>
            <option value="name_desc">Name Z→A</option>
            <option value="tests_desc">Most tests</option>
            <option value="avg_desc">Highest avg</option>
            <option value="avg_asc">Lowest avg</option>
          </select>
          <button
            type="button"
            onClick={handleExport}
            disabled={loading || !filtered.length}
            title="Exports the rows currently visible after filters and search"
            className="inline-flex items-center gap-2 border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Icon as={Download} size="sm" /> Export filtered ({filtered.length}) CSV
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white rounded-2xl border theme-border p-4 shadow-elev-sm h-16" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border theme-border shadow-elev-sm p-10 text-center">
          <div className="text-5xl mb-3" aria-hidden="true">🔍</div>
          <p className="font-black text-gray-700">No learners found</p>
          <p className="text-gray-400 text-sm mt-1">
            {learners.length === 0 ? 'No learners have registered yet.' : 'Try clearing your filters.'}
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border theme-border overflow-hidden shadow-elev-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b theme-border">
                    <th className="text-left px-4 py-3 font-black text-gray-600 text-xs">Learner</th>
                    <th className="text-left px-4 py-3 font-black text-gray-600 text-xs">Grade</th>
                    <th className="text-left px-4 py-3 font-black text-gray-600 text-xs">Registered</th>
                    <th className="text-left px-4 py-3 font-black text-gray-600 text-xs">Status</th>
                    <th className="text-left px-4 py-3 font-black text-gray-600 text-xs">Tests</th>
                    <th className="text-left px-4 py-3 font-black text-gray-600 text-xs">Avg Score</th>
                    <th className="text-right px-4 py-3 font-black text-gray-600 text-xs">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {pageRows.map(l => {
                    const agg = perLearner[l.id] || {}
                    const isPremium = hasPremiumAccess(l)
                    return (
                      <tr key={l.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-green-100 text-green-700 flex items-center justify-center font-black text-xs flex-shrink-0">
                              {((l.displayName || l.email || 'L').charAt(0) || 'L').toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-black text-gray-800 text-xs truncate max-w-[180px] flex items-center gap-1.5">
                                {online.onlineIds.has(l.id) && <span title="Online now" aria-label="Online now" className="h-2 w-2 shrink-0 rounded-full bg-green-500" />}
                                <span className="truncate">{l.displayName || 'Learner'}</span>
                              </p>
                              <p className="text-gray-400 text-xs truncate max-w-[180px]">{l.email || l.id}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {hasGrade(l)
                            ? <Pill color="bg-green-100 text-green-700">Grade {l.grade}</Pill>
                            : <span className="text-gray-400 text-xs whitespace-nowrap" title="Has not picked a grade in the setup steps yet">Not set</span>}
                        </td>
                        <td className="px-4 py-3 text-gray-600 text-xs">{fmtDate(l.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            <Pill color={isPremium ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-600'}>
                              {isPremium ? '⭐ Premium' : 'Free'}
                            </Pill>
                            {resultsFailed ? null : agg.count ? (
                              <Pill color="bg-blue-100 text-blue-700">Active</Pill>
                            ) : (
                              <Pill color="bg-gray-100 text-gray-500">No tests in 90 days</Pill>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-black text-gray-800">{resultsFailed ? '—' : (agg.count || 0)}</td>
                        <td className="px-4 py-3">
                          {agg.count ? (
                            <span className={`font-black ${pctColor(agg.avg)}`}>{agg.avg}%</span>
                          ) : (
                            <span className="text-gray-400 text-xs">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/admin/learners/${l.id}`}
                            className="inline-flex items-center gap-1 text-green-600 text-xs font-black hover:underline"
                          >
                            View <Icon as={ChevronRight} size="xs" />
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <p className="text-xs text-gray-500">
                Showing <span className="font-black text-gray-700">{(safePage - 1) * pageSize + 1}</span>
                –<span className="font-black text-gray-700">{Math.min(safePage * pageSize, filtered.length)}</span>
                {' '}of <span className="font-black text-gray-700">{filtered.length}</span> learners
              </p>
              <label className="text-xs text-gray-500 flex items-center gap-1.5">
                <span className="sr-only sm:not-sr-only">Per page</span>
                <select
                  value={pageSize}
                  onChange={e => setPageSize(Number(e.target.value))}
                  aria-label="Rows per page"
                  className="border-2 border-gray-200 rounded-lg px-2 py-1 text-xs font-bold text-gray-700 focus:border-green-500 focus:outline-none"
                >
                  {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n} / page</option>)}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage(1)}
                disabled={safePage <= 1}
                aria-label="First page"
                title="First page"
                className="inline-flex items-center gap-1 border-2 border-gray-200 rounded-xl px-2 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Icon as={ChevronsLeft} size="xs" />
              </button>
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                aria-label="Previous page"
                className="inline-flex items-center gap-1 border-2 border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Icon as={ChevronLeft} size="xs" /> Prev
              </button>
              <span className="text-xs font-black text-gray-600">Page {safePage} / {totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next page"
                className="inline-flex items-center gap-1 border-2 border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next <Icon as={ChevronRight} size="xs" />
              </button>
              <button
                onClick={() => setPage(totalPages)}
                disabled={safePage >= totalPages}
                aria-label="Last page"
                title="Last page"
                className="inline-flex items-center gap-1 border-2 border-gray-200 rounded-xl px-2 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Icon as={ChevronsRight} size="xs" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
