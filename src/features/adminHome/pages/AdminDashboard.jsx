import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useFirestore } from '../../../hooks/useFirestore'
import { getGenerationsSummary } from '../../../utils/adminGenerationsService'
import Skeleton from '../../../shared/components/Skeleton'
import EmptyState from '../../../shared/components/EmptyState'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import OpsAlertTester from '../components/OpsAlertTester'
import AdminSetupBanner from '../components/AdminSetupBanner'
import PushPermissionPrompt from '../../../components/ui/PushPermissionPrompt'
import { buildAttentionItems, countLowScores, formatResultDate, scoreBand } from '../lib/adminHomeCore.js'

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

function AttentionItem({ to, icon, title, detail, level = 'neutral', action = 'Open' }) {
  // The semantic tokens, not literals: `.studio-theme` gives each a Night
  // direction (a translucent wash with pale ink), so a row stays a tinted
  // row on a dark page rather than a cream box.
  const tone = level === 'high' ? 'danger' : level === 'medium' ? 'warning' : 'info'
  const color = `var(--${tone}-fg)`
  const background = `var(--${tone}-bg)`

  return (
    <Link
      to={to}
      className="admin-game-card-soft flex min-h-[92px] items-start gap-3 p-3 no-underline is-pressable"
      style={{ background, color: 'var(--zt-text)' }}
    >
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-sm font-black" style={{ borderColor: 'var(--zt-line)', color, background: 'var(--zt-card)' }}>
        <span aria-hidden="true">{icon}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-black leading-tight" style={{ color: 'var(--zt-text)' }}>{title}</p>
        <p className="mt-1 text-[11px] font-semibold leading-snug" style={{ color: 'var(--zt-text-muted)' }}>{detail}</p>
        <p className="mt-2 text-[10px] font-black uppercase tracking-[0.12em]" style={{ color }}>{action}</p>
      </div>
    </Link>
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
  { to: '/admin/lessons/new',             icon: '📖',  label: 'Create Lesson',     sub: 'Add a new lesson for learners',          tone: 'tone-green'  },
  { to: '/admin/quizzes/new',             icon: '✏️',  label: 'Create Quiz',       sub: 'Build a new quiz or test',               tone: 'tone-blue'   },
  { to: '/admin/quizzes/new?mode=import', icon: '📄',  label: 'Import Quiz',       sub: 'Convert Word/PDF into questions',        tone: 'tone-yellow' },
  { to: '/admin/quizzes/new?mode=ai',     icon: '✦',   label: 'AI Quiz Generator', sub: 'Draft questions with Zed',               tone: 'tone-pink'   },
  { to: '/admin/content',                 icon: '📁',  label: 'Manage Content',    sub: 'Edit or delete existing content',        tone: 'tone-orange' },
  { to: '/admin/learners',                icon: '👥',  label: 'View Learners',     sub: 'Monitor learner activity and progress',  tone: 'tone-purple' },
  { to: '/admin/cbc-kb',                  icon: '📚',  label: 'CBC Knowledge Base',sub: 'Add custom curriculum topics',           tone: 'tone-blue'   },
  { to: '/admin/visuals',                 icon: '🖼️',  label: 'Visual Studio',     sub: 'Moderate visuals & AI image costs',      tone: 'tone-orange' },
]

export default function AdminDashboard() {
  const { getDashboardCounts, getRecentResults, getPendingPayments } = useFirestore()

  const [stats, setStats]     = useState({ lessons: 0, quizzes: 0, learners: 0, results: 0, pending: 0, gens: 0, gensFlagged: 0, gensFailed: 0, gensCostUsd: '0.00', pendingPayments: 0, lowScores: 0 })
  const [recent, setRecent]   = useState([])
  const [loading, setLoading] = useState(true)
  const [countsFailed, setCountsFailed] = useState(false)

  useEffect(() => {
    async function load() {
      try {
        const [counts, recentResults, gens, payments] = await Promise.all([
          getDashboardCounts(),
          getRecentResults(8),
          getGenerationsSummary().catch(() => ({ total: 0, flagged: 0, failed: 0, totalCostUsd: '0.00' })),
          getPendingPayments().catch(() => []),
        ])
        const safeGens = gens && typeof gens === 'object' ? gens : {}
        const recentArr = Array.isArray(recentResults) ? recentResults : []
        const lowScores = countLowScores(recentArr)
        setStats({
          lessons:  counts.lessons,
          quizzes:  counts.quizzes,
          learners: counts.learners,
          results:  counts.results,
          pending:  counts.pending,
          gens: safeGens.total ?? 0,
          gensFlagged: safeGens.flagged ?? 0,
          gensFailed: safeGens.failed ?? 0,
          gensCostUsd: safeGens.totalCostUsd ?? '0.00',
          pendingPayments: Array.isArray(payments) ? payments.length : 0,
          lowScores,
        })
        setRecent(recentArr)
        setCountsFailed(Boolean(counts.failed))
      } catch (error) {
        // Keep the dashboard mounted with zeroed stats rather than
        // bubbling the reject up to the error boundary — the shell
        // and quick-actions are still useful without the counts.
        console.error('AdminDashboard load failed:', error)
        setCountsFailed(true)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [getDashboardCounts, getRecentResults, getPendingPayments])

  // Only surface things that actually need an admin's attention, sorted
  // high → medium. An empty list renders the "All clear" state below.
  const attentionItems = buildAttentionItems(stats)

  return (
    <div className="space-y-6">
      <SeoHelmet title="Admin dashboard" noIndex />

      {/* First-run hint pointing at the Platform Health diagnostic.
          Self-dismisses via localStorage so returning admins don't see it. */}
      <AdminSetupBanner />

      {/* Once per device: admin alerts (problem reports, payments, new
          sign-ups) push only to devices that allowed notifications, and
          nothing else asks an admin to. */}
      <PushPermissionPrompt variant="admin" />

      {/* Operational header for the admin workspace. */}
      <section>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="admin-game-eyebrow">Admin overview</span>
            <h1 className="admin-game-display mt-2 text-[30px] leading-[1.05] sm:text-[38px]" style={{ color: 'var(--zt-text)' }}>
              Platform overview
            </h1>
            <p className="mt-2 max-w-2xl text-[13px] font-medium" style={{ color: 'var(--zt-text-muted)' }}>
              Review queues, spot blockers, and jump into the next admin task.
            </p>
          </div>
          <Link
            to="/admin/analytics"
            className="hidden sm:inline text-xs font-extrabold whitespace-nowrap"
            style={{ color: 'var(--zt-text)' }}
          >
            Reports ›
          </Link>
        </div>
      </section>

      {/* Stats grid — compact cards so more of the dashboard fits above the fold. */}
      <section>
        <div className="mb-3">
          <span className="admin-game-eyebrow">Stats</span>
          <h2 className="admin-game-display mt-1 text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
            Platform snapshot
          </h2>
        </div>
        {countsFailed && !loading && (
          <p role="alert" className="admin-game-card-soft mb-3 p-3 text-[13px] font-bold" style={{ color: 'var(--zt-text)' }}>
            The totals could not be loaded, so they show as "—" and the list below may be missing items. Reload the page to try again.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6 stagger">
          {[
            { icon: '📖', label: 'Lessons',         value: stats.lessons,  tone: 'green',  linkTo: '/admin/lessons'               },
            { icon: '📝', label: 'Quizzes',         value: stats.quizzes,  tone: 'blue',   linkTo: '/admin/content'               },
            { icon: '👥', label: 'Learners',        value: stats.learners, tone: 'orange', linkTo: '/admin/learners'              },
            { icon: '📊', label: 'Results',         value: stats.results,  tone: 'purple', linkTo: '/admin/results'               },
            { icon: '🔔', label: 'Content pending', value: stats.pending,  tone: 'yellow', linkTo: '/admin/approvals'             },
            {
              icon: '✨',
              label: 'AI generations',
              value: stats.gens,
              sub: stats.gensFlagged > 0 ? `${stats.gensFlagged} flagged` : `$${stats.gensCostUsd} spent`,
              tone: stats.gensFlagged > 0 ? 'yellow' : 'pink',
              linkTo: '/admin/generations',
            },
          ].map(s => (
            <div key={s.label} className="animate-slide-in-soft">
              <StatCard icon={s.icon} label={s.label} value={s.value ?? '—'} sub={s.sub} tone={s.tone} loading={loading} linkTo={s.linkTo} />
            </div>
          ))}
        </div>
      </section>

      {/* Attention queue — puts review work above creation shortcuts. */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <span className="admin-game-eyebrow">Needs attention</span>
            <h2 className="admin-game-display mt-1 text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
              Review queue
            </h2>
          </div>
        </div>
        {loading ? (
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="admin-game-card-soft min-h-[92px] p-3">
                <Skeleton height={12} width="52%" />
                <div className="mt-3 space-y-2">
                  <Skeleton height={10} width="90%" />
                  <Skeleton height={10} width="42%" />
                </div>
              </div>
            ))}
          </div>
        ) : attentionItems.length === 0 && !countsFailed ? (
          <div className="admin-game-card-soft flex items-center gap-3 p-4" style={{ background: 'var(--success-bg)' }}>
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-sm font-black" style={{ borderColor: 'var(--zt-line)', color: 'var(--success-fg)', background: 'var(--zt-card)' }}>
              <span aria-hidden="true">✓</span>
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-black" style={{ color: 'var(--zt-text)' }}>All clear</p>
              <p className="mt-0.5 text-[11px] font-semibold leading-snug" style={{ color: 'var(--zt-text-muted)' }}>
                No flagged or failed generations, pending approvals, payments, or low scores right now.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {attentionItems.map(item => (
              <AttentionItem key={item.title} {...item} />
            ))}
          </div>
        )}
      </section>

      {/* Quick Actions — sticker cards with pastel mascot tiles and an
          orange "GO" pill, mirroring the SubjectTile from /games. */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <span className="admin-game-eyebrow">Core workflows</span>
            <h2 className="admin-game-display mt-1 text-[21px] sm:text-[24px]" style={{ color: 'var(--zt-text)' }}>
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
            <span className="admin-game-eyebrow">Activity</span>
            <h2 className="admin-game-display mt-1 text-[22px] sm:text-[26px]" style={{ color: 'var(--zt-text)' }}>
              Recent results
            </h2>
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
