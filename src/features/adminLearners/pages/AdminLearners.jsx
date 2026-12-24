import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Search, Download, Users } from '../../../shared/components/icons'
import { useFirestore, ADMIN_QUERY_LIMIT } from '../../../hooks/useFirestore'
import Icon from '../../../shared/components/Icon'
import Skeleton from '../../../shared/components/Skeleton'
import { downloadCSV } from '../../../utils/csvExport'
import { useAdminUsersPaged } from '../../../hooks/useAdminUsersPaged.js'
import LoadedCountBar from '../../../shared/components/LoadedCountBar'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore from '../../../shared/components/ShowMore'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useOnlineNow } from '../../../hooks/useOnlineNow'
import AdminOnlineNow from '../../../components/ui/AdminOnlineNow'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation'
import { LEARNER_ACCOUNT_GRADES } from '../../../config/curriculum'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { planLine, searchWords, useListAddress, useReadRest } from '../../adminUsers/index.js'

// The learner catalogue's grades, from the canonical model — a documented
// FILTER on the one ladder (quizzes and lessons are authored for upper
// primary only), never a list of its own.
const GRADES = [...new Set([
  ...gradesForFeature('learner-catalogue').map((g) => gradeNumberOf(g.code)),
  // A learner can be saved in a grade that is still to come.
  ...LEARNER_ACCOUNT_GRADES.map(String),
])]
const STEP = 50
// `tests` = the test results have been asked for. They are up to a thousand
// records, so the list opens without them.
const DEFAULTS = { q: '', grade: '', show_only: '', sort: 'registered_desc', tests: '', show: String(STEP) }
const NEEDS_TESTS = new Set(['active', 'inactive', 'tests_desc', 'avg_desc', 'avg_asc'])
const RESULTS_WINDOW = 1000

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
  // (useAdminUsersPaged). Tests and averages are built from the most recent
  // RESULTS_WINDOW results of the last 90 days, read only when asked for.
  const { getResultsInWindow } = useFirestore()
  const { values, set, text, setText, term, reloadToken } = useListAddress(DEFAULTS)
  const { grade: gradeF, show_only: statusF, sort: sortBy } = values
  const show = Math.max(STEP, Number(values.show) || STEP)
  const change = (patch) => set({ ...patch, show: '', ...(Object.values(patch).some((v) => NEEDS_TESTS.has(v)) ? { tests: '1' } : {}) })
  const wantTests = values.tests === '1' || NEEDS_TESTS.has(statusF) || NEEDS_TESTS.has(sortBy)

  const paged = useAdminUsersPaged('learner', reloadToken)
  const { users, total, loading, loadingMore, error: usersError, done, loadMore, loadAll, reload } = paged

  const [results, setResults] = useState([])
  const [testsState, setTestsState] = useState('off') // off | loading | ready | error
  const [testsAttempt, setTestsAttempt] = useState(0)
  const online = useOnlineNow({ group: 'learner' })

  useEffect(() => {
    if (!wantTests) return undefined
    let cancelled = false
    setTestsState('loading')
    getResultsInWindow(RESULTS_WINDOW).then((r) => {
      if (cancelled) return
      setResults(r)
      setTestsState('ready')
    }).catch(() => { if (!cancelled) setTestsState('error') })
    return () => { cancelled = true }
  }, [getResultsInWindow, wantTests, testsAttempt])
  const testsReady = testsState === 'ready'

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
    const words = searchWords(term)
    const rows = learners.filter(l => {
      if (gradeF === 'none') { if (hasGrade(l)) return false }
      else if (gradeF && String(l.grade) !== gradeF) return false
      if (statusF === 'premium' && !hasPremiumAccess(l)) return false
      if (statusF === 'free'    && hasPremiumAccess(l))  return false
      // Who has tests cannot be answered without the results, so nobody is dropped.
      if (statusF === 'active' && testsReady && !perLearner[l.id]?.count) return false
      if (statusF === 'inactive' && testsReady && perLearner[l.id]?.count) return false
      if (statusF === 'online'  && !online.onlineIds.has(l.id))  return false
      if (words.length) {
        const hay = [
          l.displayName, l.email, l.school, l.username,
        ].filter(Boolean).join(' ').toLowerCase()
        if (!words.every((word) => hay.includes(word))) return false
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
  }, [learners, perLearner, term, gradeF, statusF, sortBy, testsReady, online.onlineIds])

  const shown = filtered.slice(0, show)
  const looking = Boolean(term.trim() || gradeF || statusF) || sortBy !== DEFAULTS.sort
  const searching = useReadRest(paged, { looking, wanted: show > STEP ? show : 0 })

  function handleExport() {
    const rows = filtered.map(l => {
      const agg = perLearner[l.id] || {}
      return {
        id: l.id,
        name: l.displayName || '',
        email: l.email || '',
        grade: l.grade ?? '',
        school: l.school || '',
        plan: planLine(l).text,
        registeredAt: fmtDate(l.createdAt),
        testsWritten: testsReady ? (agg.count || 0) : '',
        averageScore: agg.count ? `${agg.avg}%` : '',
        bestSubject: agg.best ? `${agg.best.subject} (${agg.best.avg}%)` : '',
      }
    })
    downloadCSV(`zedexams-learners-${new Date().toISOString().slice(0, 10)}.csv`, rows)
  }

  const field = 'theme-input min-h-[44px] rounded-xl border theme-border px-3 text-sm font-bold'

  return (
    <div className="space-y-5">
      <SeoHelmet title="Learners" noIndex />
      <div>
        <h1 className="text-display-xl theme-text flex items-center gap-2">
          <Icon as={Users} size="md" /> Learners
        </h1>
        <p className="text-body-sm theme-text-muted mt-1">
          Everyone learning on ZedExams. Suspended and deleted accounts are under{' '}
          <Link to="/admin/users" className="font-bold underline underline-offset-2">All users</Link>.
        </p>
      </div>

      <div className="theme-card border theme-border rounded-2xl p-3 shadow-elev-sm">
        <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap">
          <div className="relative col-span-2 lg:flex-1 lg:min-w-[240px]">
            <Icon as={Search} size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 theme-text-muted" />
            <input
              type="text"
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Search by name, email or school"
              aria-label="Search learners"
              className="theme-input min-h-[44px] w-full rounded-xl border theme-border pl-9 pr-3 text-base"
            />
          </div>
          <select value={gradeF} onChange={e => change({ grade: e.target.value })} aria-label="Filter by grade" className={field}>
            <option value="">All grades</option>
            {GRADES.map(g => <option key={g} value={g}>Grade {g}</option>)}
            <option value="none">No grade yet</option>
          </select>
          <select value={statusF} onChange={e => change({ show_only: e.target.value })} aria-label="Show only" className={field}>
            <option value="">Everyone</option>
            <option value="online">Online now</option>
            <option value="premium">Paid or on a trial</option>
            <option value="free">Free</option>
            <option value="active">Did a test, last 90 days</option>
            <option value="inactive">No test, last 90 days</option>
          </select>
          <select value={sortBy} onChange={e => change({ sort: e.target.value })} aria-label="Sort learners" className={field}>
            <option value="registered_desc">Newest first</option>
            <option value="registered_asc">Oldest first</option>
            <option value="name_asc">Name A to Z</option>
            <option value="name_desc">Name Z to A</option>
            <option value="tests_desc">Most tests</option>
            <option value="avg_desc">Highest average</option>
            <option value="avg_asc">Lowest average</option>
          </select>
          <button
            type="button"
            onClick={handleExport}
            disabled={loading || searching || !filtered.length}
            className="theme-text inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border theme-border px-3 text-sm font-bold disabled:opacity-50"
          >
            <Icon as={Download} size="sm" /> Export ({filtered.length})
          </button>
        </div>
      </div>

      <AdminOnlineNow
        group="learner"
        rows={online.rows}
        loading={online.loading}
        error={online.error}
        refreshedAt={online.refreshedAt}
        onRefresh={online.refresh}
        onlineOnly={statusF === 'online'}
        onToggleOnlineOnly={() => change({ show_only: statusF === 'online' ? '' : 'online' })}
      />

      {testsState === 'error' && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl px-4 py-2 text-sm font-bold bg-danger-subtle text-danger">
          <span className="flex-1 min-w-[12rem]">Could not load test results, so tests and averages are not shown.</span>
          <button type="button" onClick={() => setTestsAttempt(n => n + 1)} className="min-h-[44px] px-3 underline underline-offset-2">Try again</button>
        </p>
      )}
      {usersError && users.length > 0 && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl px-4 py-2 text-sm font-bold bg-danger-subtle text-danger">
          <span className="flex-1 min-w-[12rem]">{usersError}</span>
          <button type="button" onClick={loadAll} className="min-h-[44px] px-3 underline underline-offset-2">Try again</button>
        </p>
      )}

      {loading ? (
        <div className="space-y-2" role="status" aria-label="Loading learners">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} height={64} />)}
        </div>
      ) : usersError && users.length === 0 ? (
        <ContentLoadError title="Could not load the learners" message="Check your connection and try again." onRetry={reload} />
      ) : filtered.length === 0 ? (
        <div className="theme-card rounded-2xl border theme-border shadow-elev-sm p-8 text-center text-sm theme-text-muted space-y-3" role="status">
          <p>{searching ? `Looking through all ${total != null ? `${total} ` : ''}learners…` : looking ? 'No learner matches.' : 'No learners have registered yet.'}</p>
          {!searching && term.trim() && (
            <Link to={`/admin/users?status=all&q=${encodeURIComponent(term.trim())}`} className="inline-flex min-h-[44px] items-center font-bold theme-text underline underline-offset-2">
              Look among all users
            </Link>
          )}
        </div>
      ) : (
        <>
          <ul className="theme-card rounded-2xl border theme-border shadow-elev-sm divide-y theme-border">
            {shown.map(l => {
              const agg = perLearner[l.id] || {}
              return (
                <li key={l.id} data-testid="learner-row" className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 theme-border">
                  <div className="min-w-0 basis-full sm:basis-[16rem] sm:flex-1">
                    <Link to={`/admin/learners/${l.id}`} className="flex min-h-[44px] items-center gap-2 font-black theme-text hover:underline">
                      {online.onlineIds.has(l.id) && <span title="Online now" aria-label="Online now" className="h-2 w-2 shrink-0 rounded-full bg-green-500" />}
                      <span className="truncate">{l.displayName || l.email || 'No name'}</span>
                    </Link>
                    <p className="text-xs theme-text-muted truncate -mt-2">{l.email || 'No email'}</p>
                  </div>
                  <span className="text-sm font-bold theme-text sm:w-24">{hasGrade(l) ? `Grade ${l.grade}` : 'No grade yet'}</span>
                  <span className="text-sm theme-text sm:w-56">{planLine(l).text}</span>
                  <span className="text-xs theme-text-muted sm:w-36">Joined {fmtDate(l.createdAt)}</span>
                  {testsReady && (
                    <span className="text-sm font-bold theme-text sm:w-40">
                      {agg.count ? `${agg.count} ${agg.count === 1 ? 'test' : 'tests'}, average ${agg.avg}%` : 'No tests in 90 days'}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          <ShowMore left={filtered.length - shown.length} step={STEP} onMore={() => set({ show: show + STEP })} />
        </>
      )}

      {!loading && users.length > 0 && !searching && (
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

      {!loading && testsState === 'off' && (
        <button type="button" onClick={() => set({ tests: '1' })} className="admin-game-btn-ghost min-h-[44px] w-full px-4 text-sm font-bold">
          Show tests and averages
        </button>
      )}
      {(testsState === 'loading' || testsReady) && (
        <section className="space-y-3">
          <h2 className="font-black theme-text">Tests in the last 90 days</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <StatCard icon="📝" label="Tests written" value={summary.totalTests} color="blue" loading={!testsReady} />
            <StatCard icon="🔥" label="Most tested subject" value={summary.mostAttempted} color="orange" loading={!testsReady} />
            <StatCard icon="🏆" label="Best average" value={summary.topScorer} color="purple" loading={!testsReady} hint="2 tests or more" />
            <StatCard icon="📭" label="Learners with no test" value={summary.inactive} color="yellow" loading={!testsReady} hint={done ? undefined : 'Of the learners loaded so far'} />
            <StatCard icon="⚠️" label="Average under 50%" value={summary.struggling} color="red" loading={!testsReady} hint="2 tests or more" />
          </div>
          {testsReady && results.length >= RESULTS_WINDOW && (
            <p className="text-xs font-bold theme-text-muted">
              Counted from the newest {RESULTS_WINDOW.toLocaleString()} results. Open a learner to see everything they did.
            </p>
          )}
        </section>
      )}
    </div>
  )
}
