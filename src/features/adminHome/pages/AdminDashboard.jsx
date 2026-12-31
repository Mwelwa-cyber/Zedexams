import { useCallback, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useFirestore } from '../../../hooks/useFirestore'
import Skeleton from '../../../shared/components/Skeleton'
import EmptyState from '../../../shared/components/EmptyState'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import OpsAlertTester from '../components/OpsAlertTester'
import PushPermissionPrompt from '../../../components/ui/PushPermissionPrompt'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import Icon from '../../../shared/components/Icon'
import { AlertTriangle, ChevronRight } from '../../../shared/components/icons'
import { useAdminBadges, waitingRows, waitingUnknown } from '../../adminShell'
import { countAiDocuments } from '../services/aiDocumentCounts'
import { aiDocumentRows, countLowScores, formatResultDate, LOW_SCORE_THRESHOLD, scoreBand } from '../lib/adminHomeCore.js'

// Pastel mascot tones cycle through orange / blue / green / yellow / pink /
// purple so the grid feels like the /games hub mascot row.
const STAT_TONE = {
  green:  'tone-green',
  blue:   'tone-blue',
  orange: 'tone-orange',
  purple: 'tone-purple',
  yellow: 'tone-yellow',
  pink:   'tone-pink',
}

function StatCard({ icon, label, value, sub, tone, loading, linkTo }) {
  const inner = (
    <div className={`admin-game-card relative flex min-h-[86px] items-center gap-3 rounded-[18px] p-3 sm:p-4 ${linkTo ? 'is-pressable cursor-pointer' : ''}`}>
      <div className={`admin-game-tile ${STAT_TONE[tone] || 'tone-orange'} h-10 w-10 shrink-0 text-[20px] leading-none sm:h-11 sm:w-11`}>
        <span aria-hidden="true">{icon}</span>
      </div>
      <div className="min-w-0">
        <div className="admin-game-display text-[24px] leading-none" style={{ color: 'var(--zt-text)' }}>
          {loading ? <Skeleton height={22} width={48} /> : value}
        </div>
        <div className="mt-1 truncate text-[10px] font-extrabold uppercase tracking-[0.12em]" style={{ color: 'var(--zt-text-muted)' }}>
          {label}
        </div>
        {sub && (
          <div className="mt-0.5 truncate text-[11px] font-semibold" style={{ color: 'var(--zt-text-muted)' }}>
            {sub}
          </div>
        )}
      </div>
    </div>
  )
  return linkTo ? <Link to={linkTo} className="no-underline">{inner}</Link> : inner
}

// Everything waiting on an admin, most urgent first. The first thing on the
// page: on a phone it is what the owner opens the dashboard for.
function NeedsYou({ rows, loading, unknown, onRetry }) {
  return (
    <section aria-labelledby="needs-you">
      <h2 id="needs-you" className="admin-game-display mb-3 text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
        Needs you today
      </h2>
      <div className="admin-game-card overflow-hidden rounded-[18px]">
        {loading ? (
          <div className="space-y-4 p-4" role="status" aria-label="Checking what is waiting">
            <Skeleton height={14} width="62%" />
            <Skeleton height={14} width="48%" />
            <Skeleton height={14} width="55%" />
          </div>
        ) : (
          <>
            {rows.length > 0 && (
              <ul>
                {rows.map((row, i) => (
                  <li key={row.key} style={{ borderTop: i ? '1px solid var(--zt-line)' : 'none' }}>
                    <Link
                      to={row.to}
                      className="adm-row-link flex min-h-[52px] items-center gap-3 px-4 py-2.5 no-underline"
                      style={{ color: 'var(--zt-text)' }}
                    >
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                        style={row.urgent
                          ? { background: 'var(--danger-bg)', color: 'var(--danger-fg)' }
                          : { background: 'var(--adm-soft-bg)', color: 'var(--zt-text)' }}
                      >
                        <Icon as={row.icon || AlertTriangle} size="sm" />
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug" style={row.urgent ? { color: 'var(--danger-fg)' } : undefined}>
                        {row.text || (
                          <>
                            <span className="font-black">{row.count.toLocaleString()}</span>{' '}
                            {row.label || (row.count === 1 ? row.one : row.many)}
                          </>
                        )}
                      </span>
                      <Icon as={ChevronRight} size="xs" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {unknown ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-[13px] font-semibold"
                style={{ borderTop: rows.length ? '1px solid var(--zt-line)' : 'none', color: 'var(--zt-text)' }}
              >
                <span className="min-w-0 flex-1">
                  {rows.length ? 'Some of this list could not be loaded, so there may be more.' : 'This list could not be loaded, so something may be waiting.'}
                </span>
                <button type="button" onClick={onRetry} className="admin-game-btn-ghost min-h-[44px] px-4 text-sm font-bold">Try again</button>
              </div>
            ) : rows.length === 0 && (
              <p className="px-4 py-4 text-[14px] font-bold" style={{ color: 'var(--success-fg)' }}>
                ✓ Nothing is waiting for you.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}

// A recent result opens the learner it belongs to. A result with no learner
// id (very old rows) stays a plain row rather than a link to nowhere.
function ResultRow({ learnerId, first, children }) {
  const className = 'grid grid-cols-3 gap-3 px-4 py-3 items-center'
  const style = { borderTop: first ? 'none' : '1px solid var(--zt-line)', color: 'var(--zt-text)' }
  if (!learnerId) return <div className={className} style={style}>{children}</div>
  return (
    <Link
      to={`/admin/learners/${learnerId}`}
      className={`${className} no-underline adm-row-link`}
      style={style}
      title="Open this learner's profile"
    >
      {children}
    </Link>
  )
}

// Quick actions — each lives in a sticker card with a pastel mascot tile, an
// orange "GO" pill in the top corner, and a short blurb. Mirrors the
// SubjectTile look from /games.
const QUICK_ACTIONS = [
  { to: '/admin/lessons/new',             icon: '📖',  label: 'Create note',       sub: 'Write a new note for learners',          tone: 'tone-green'  },
  { to: '/admin/quizzes/new',             icon: '✏️',  label: 'Create Quiz',       sub: 'Build a new quiz or test',               tone: 'tone-blue'   },
  { to: '/admin/quizzes/new?mode=import', icon: '📄',  label: 'Import Quiz',       sub: 'Convert Word/PDF into questions',        tone: 'tone-yellow' },
  { to: '/admin/quizzes/new?mode=ai',     icon: '✦',   label: 'AI Quiz Generator', sub: 'Draft questions with AI',                tone: 'tone-pink'   },
  { to: '/admin/content',                 icon: '📁',  label: 'Manage Content',    sub: 'Edit or delete existing content',        tone: 'tone-orange' },
  { to: '/admin/learners',                icon: '👥',  label: 'View Learners',     sub: 'Monitor learner activity and progress',  tone: 'tone-purple' },
  { to: '/admin/cbc-kb',                  icon: '📚',  label: 'CBC Knowledge Base',sub: 'Add custom curriculum topics',           tone: 'tone-blue'   },
  { to: '/admin/visuals',                 icon: '🖼️',  label: 'Visual Studio',     sub: 'Check pictures and make new ones',       tone: 'tone-orange' },
]

export default function AdminDashboard() {
  const { getDashboardCounts, getRecentResults } = useFirestore()
  const waiting = useAdminBadges()

  // null = not loaded yet, or could not be loaded (then `failed` says so).
  const [stats, setStats]     = useState(null)
  const [aiDocs, setAiDocs]   = useState(null)
  const [recent, setRecent]   = useState(null)
  const [failed, setFailed]   = useState({})
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const nothing = (what) => (error) => {
      console.error(`AdminDashboard: ${what} failed:`, error)
      return null
    }
    const [counts, results, docs] = await Promise.all([
      getDashboardCounts().catch(nothing('counts')),
      getRecentResults(8).catch(nothing('recent results')),
      countAiDocuments().catch(nothing('AI documents')),
    ])
    setStats(counts)
    setRecent(results)
    setAiDocs(docs)
    setFailed({ counts: !counts || Boolean(counts.failed), recent: !results, docs: !docs })
    setLoading(false)
  }, [getDashboardCounts, getRecentResults])

  useEffect(() => { load() }, [load])

  const rows = [...waitingRows(waiting.badges), ...aiDocumentRows(aiDocs || {})]
  const unknown = waitingUnknown(waiting.badges) || Boolean(failed.docs)
  const retry = () => { waiting.refresh(); load() }
  const lowScores = countLowScores(recent)
  const toCheck = (aiDocs?.flagged || 0) + (aiDocs?.failed || 0)

  return (
    <div className="space-y-6">
      <SeoHelmet title="Admin dashboard" noIndex />

      <header className="flex items-end justify-between gap-3">
        <h1 className="admin-game-display text-[30px] leading-[1.05] sm:text-[38px]" style={{ color: 'var(--zt-text)' }}>
          Dashboard
        </h1>
        <Link
          to="/admin/analytics"
          className="hidden sm:inline text-xs font-extrabold whitespace-nowrap"
          style={{ color: 'var(--zt-text)' }}
        >
          Reports ›
        </Link>
      </header>

      <NeedsYou rows={rows} loading={!waiting.loaded} unknown={unknown} onRetry={retry} />

      {/* Once per device: admin alerts (problem reports, payments, new
          sign-ups) push only to devices that allowed notifications, and
          nothing else asks an admin to. */}
      <PushPermissionPrompt variant="admin" />

      {/* Stats grid — compact cards so more of the dashboard fits above the fold. */}
      <section>
        <h2 className="admin-game-display mb-3 text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
          Totals
        </h2>
        {!loading && (failed.counts || failed.docs) && (
          <div role="alert" className="admin-game-card-soft mb-3 flex flex-wrap items-center gap-3 p-3 text-[13px] font-bold" style={{ color: 'var(--zt-text)' }}>
            <span className="min-w-0 flex-1">Some totals could not be loaded, so they show as “—”.</span>
            <button type="button" onClick={load} className="admin-game-btn-ghost min-h-[44px] px-4 text-sm font-bold">Try again</button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6 stagger">
          {[
            { icon: '📖', label: 'Notes',        value: stats?.lessons,  tone: 'green',  linkTo: '/admin/lessons'     },
            { icon: '📝', label: 'Quizzes',      value: stats?.quizzes,  tone: 'blue',   linkTo: '/admin/content'     },
            { icon: '👥', label: 'Learners',     value: stats?.learners, tone: 'orange', linkTo: '/admin/learners'    },
            { icon: '📊', label: 'Results',      value: stats?.results,  tone: 'purple', linkTo: '/admin/results'     },
            { icon: '🔔', label: 'To approve',   value: waiting.badges.content, busy: !waiting.loaded, tone: 'yellow', linkTo: '/admin/approvals' },
            { icon: '✨', label: 'AI documents', value: aiDocs?.total, sub: toCheck > 0 ? `${toCheck} to check` : null, tone: toCheck > 0 ? 'yellow' : 'pink', linkTo: '/admin/generations' },
          ].map(s => (
            <div key={s.label} className="animate-slide-in-soft">
              <StatCard icon={s.icon} label={s.label} value={s.value?.toLocaleString() ?? '—'} sub={s.sub} tone={s.tone} loading={s.busy ?? loading} linkTo={s.linkTo} />
            </div>
          ))}
        </div>
      </section>

      {/* Quick Actions — sticker cards with pastel mascot tiles and an
          orange "GO" pill, mirroring the SubjectTile from /games. */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="admin-game-display text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
              Quick actions
            </h2>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 stagger">
          {QUICK_ACTIONS.map((a, i) => (
            <Link
              key={a.to}
              to={a.to}
              className="admin-game-card is-pressable relative flex flex-col rounded-[22px] p-4 sm:p-5 no-underline animate-pop"
              style={{ animationDelay: `${i * 60}ms`, color: 'var(--zt-text)' }}
            >
              <span className="admin-game-pill-accent admin-game-pill absolute right-3 top-3">
                Go ›
              </span>
              <div className={`admin-game-tile ${a.tone} mb-3 h-14 w-14 text-[28px] leading-none`}>
                <span aria-hidden="true">{a.icon}</span>
              </div>
              <p className="admin-game-display text-[17px] leading-tight" style={{ color: 'var(--zt-text)' }}>
                {a.label}
              </p>
              <p className="mt-1 text-[11.5px] font-semibold" style={{ color: 'var(--zt-text-muted)' }}>
                {a.sub}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Recent Results — bordered sticker table mirroring the games hub
          aesthetic. */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="admin-game-display text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
              Recent results
            </h2>
            {lowScores > 0 && (
              <p className="mt-1 text-[12px] font-semibold" style={{ color: 'var(--zt-text-muted)' }}>
                {lowScores} of the last {recent.length} {lowScores === 1 ? 'was' : 'were'} under {LOW_SCORE_THRESHOLD}%.
              </p>
            )}
          </div>
          <Link to="/admin/results" className="text-xs font-extrabold" style={{ color: 'var(--zt-text)' }}>
            All ›
          </Link>
        </div>
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="admin-game-card rounded-[18px] p-4">
                <div className="flex items-center gap-3">
                  <Skeleton shape="circle" size={32} />
                  <div className="flex-1 space-y-2">
                    <Skeleton height={12} width="66%" />
                    <Skeleton height={10} width="33%" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : failed.recent ? (
          <ContentLoadError title="Could not load the results" message="Check your internet and try again." onRetry={load} />
        ) : recent.length === 0 ? (
          <div className="admin-game-card rounded-[22px] p-10">
            <EmptyState
              title="No results yet"
              description="Results will appear here once learners take quizzes."
            />
          </div>
        ) : (
          <div className="admin-game-card rounded-[22px] overflow-hidden">
            <div className="grid grid-cols-3 gap-3 px-4 py-3 text-[10.5px] font-extrabold uppercase tracking-[0.12em]" style={{ background: 'var(--zt-sidebar-bg)', color: '#FFFFFF' }}>
              <span>Learner</span>
              <span>Quiz</span>
              <span className="text-right">Score · Date</span>
            </div>
            <div>
              {recent.map((r, idx) => (
                <ResultRow key={r.id} learnerId={r.userId} first={idx === 0}>
                  <div className="min-w-0">
                    <p className="text-[13px] font-extrabold truncate" style={{ color: 'var(--zt-text)' }}>
                      {r.userName || 'Learner'}
                    </p>
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--zt-text-muted)' }}>
                      {r.grade ? `Grade ${r.grade}` : 'Grade not set'}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold truncate" style={{ color: 'var(--zt-text)' }}>
                      {r.quizTitle}
                    </p>
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--zt-text-muted)' }}>
                      {r.subject}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className="admin-game-display text-[18px] leading-none"
                      style={{ color: scoreBand(r.percentage) === 'green' ? 'var(--success-fg)' : scoreBand(r.percentage) === 'amber' ? 'var(--warning-fg)' : 'var(--danger-fg)' }}
                    >
                      {r.percentage}%
                    </p>
                    <p className="mt-0.5 text-[10.5px] font-semibold" style={{ color: 'var(--zt-text-muted)' }}>
                      {r.score}/{r.totalMarks} · {formatResultDate(r.completedAt)}
                    </p>
                  </div>
                </ResultRow>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Developer tools — collapsed by default so the alarm tester stays
          out of the way on every dashboard load. Wrapped in a sticker card to
          match the rest of the game theme. The "Sample data" seeder that used
          to sit here was removed (2026-12): one click wrote seven PUBLISHED
          sample quizzes into the live database. */}
      <details className="admin-game-card rounded-[22px]">
        <summary className="cursor-pointer select-none flex items-center justify-between gap-3 px-5 py-4">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="text-lg">🛠️</span>
            <span className="admin-game-eyebrow">Developer tools</span>
          </span>
          <span className="text-[11px] font-semibold normal-case tracking-normal" style={{ color: 'var(--zt-text-muted)' }}>
            Alarm tester
          </span>
        </summary>
        <div className="px-5 pb-5 pt-1 space-y-4">

          {/* OBS-004 — prove the two alert channels actually reach a human. */}
          <OpsAlertTester />
        </div>
      </details>
    </div>
  )
}
