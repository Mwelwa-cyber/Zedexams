/**
 * AgentsDashboard — /admin/agents.
 *
 * On top, in plain words: one status line and the drafts waiting for a
 * decision. Everything else (every agent, the platform check, the schedule)
 * is under "Technical details" and is read only when that is opened, because
 * it costs about a hundred reads.
 *
 * One Firestore subscription on the most recent 200 agentJobs powers the
 * live widgets (stats row, pipeline flow, activity feed, recent grid).
 * That list only reaches back about three days, so anything about a
 * week or an agent's LAST run (agents table, workload, scheduled jobs)
 * comes from useAgentRuns, asked per agent.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  collection, limit as fsLimit, onSnapshot, orderBy, query,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { AGENTS, AGENTS_BY_ID, DEPARTMENTS } from '../../../config/agents'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { settleBlind } from '../../../shared/utils/liveList'
import {
  extraAgentName, isReportJob, isStuck, isWorking, jobResult, jobStatusWords, jobTitle, tsMs,
} from '../../../shared/utils/agentJobWords'
import WaitingDrafts from './WaitingDrafts'
import PlatformHealthPanel from './PlatformHealthPanel'
import DawnBriefingPanel from './DawnBriefingPanel'
import { useAgentRuns } from '../hooks/useAgentRuns'

const JOBS_WINDOW = 200

// Pipeline ordering for content jobs. Aria → Cala → Reva → Pubo.
const CONTENT_PHASES = [
  { id: 'aria',  label: 'Drafting',     emoji: 'A' },
  { id: 'cala',  label: 'Syllabus check',    emoji: 'C' },
  { id: 'reva',  label: 'Review',       emoji: 'R' },
  { id: 'pubo',  label: 'Publishing',   emoji: 'P' },
]

const SCHEDULED_JOBS = [
  {
    id: 'hourlyMonitor',
    label: 'Site check',
    schedule: 'Every hour',
    timezone: 'Africa/Lusaka',
    agent: 'vigil',
    runType: 'hourly-monitor',
  },
  {
    id: 'nightlyQaSmoke',
    label: 'Nightly check',
    schedule: 'Every day 02:00',
    timezone: 'Africa/Lusaka',
    agent: 'quill',
    // Matches the agentJobs doc the cron writes (functions/agents/cron.js).
    runType: 'nightly-smoke',
  },
  {
    id: 'weeklyCbcAlignmentAudit',
    label: 'Weekly syllabus check',
    schedule: 'Every Sunday 03:00',
    timezone: 'Africa/Lusaka',
    agent: 'cala',
    runType: 'weekly-cbc-audit',
  },
]

const STATUS_COLORS = {
  queued:             'bg-slate-700 text-slate-300',
  running:            'bg-blue-500/20 text-blue-300 ring-1 ring-blue-500/40',
  awaiting_approval:  'bg-yellow-500/20 text-yellow-300 ring-1 ring-yellow-500/40',
  approved:           'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40',
  rejected:           'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40',
  done:               'bg-emerald-600/30 text-emerald-200 ring-1 ring-emerald-500/40',
  failed:             'bg-red-500/20 text-red-300 ring-1 ring-red-500/40',
}

const AGENT_DOT = {
  aria:   '#d97757',
  cala:   '#22d3ee',
  reva:   '#a855f7',
  pubo:   '#10b981',
  quill:  '#facc15',
  rex:    '#ec4899',
  ledger: '#60a5fa',
  mendi:  '#f43f5e',
  vigil:  '#34d399',
}

function fmtRel(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  const diffSec = Math.round((Date.now() - d.getTime()) / 1000)
  if (diffSec < 60) return `${diffSec}s ago`
  if (diffSec < 3600) return `${Math.round(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.round(diffSec / 3600)}h ago`
  return `${Math.round(diffSec / 86400)}d ago`
}

function fmtAbs(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000

// One plain sentence about the agents, from the jobs already on the page.
export function computeVerdict(jobs, pausedNames = []) {
  const paused = pausedNames.length ? ` Paused: ${pausedNames.join(', ')}.` : ''
  if (!jobs.length) {
    return { level: 'idle', label: 'Nothing running', message: `No jobs yet. Agents start by themselves at set times.${paused}` }
  }

  const last = jobs[0]
  const lastAt = tsMs(last.createdAt)
  const cutoff = Date.now() - SEVEN_DAYS_MS
  const stuck = jobs.filter((j) => isStuck(j))
  if (stuck.length) {
    return {
      level: 'failing',
      label: stuck.length === 1 ? '1 job is stuck' : `${stuck.length} jobs are stuck`,
      message: `No movement for more than 30 minutes.${paused}`,
      to: stuck.length === 1 ? `/admin/agents/jobs/${stuck[0].id}` : '/admin/agents/jobs?show=queued',
      action: stuck.length === 1 ? 'Open the job' : 'See the jobs',
    }
  }

  const terminal = jobs.filter((j) => tsMs(j.createdAt) >= cutoff && (j.status === 'done' || j.status === 'failed'))
  const failed = terminal.filter(j => j.status === 'failed').length
  if (terminal.length >= 3 && failed / terminal.length >= 0.5) {
    return {
      level: 'failing',
      label: 'Many jobs are failing',
      message: `${failed} of the last ${terminal.length} finished jobs failed.${paused}`,
      to: '/admin/agents/jobs?show=failed',
      action: 'See what failed',
    }
  }

  const working = jobs.filter((j) => isWorking(j)).length
  if (working) {
    return { level: 'active', label: 'Working now', message: `${working} job${working === 1 ? '' : 's'} in progress.${paused}` }
  }
  if (lastAt && lastAt < cutoff) {
    return { level: 'idle', label: 'Nothing running', message: `The last job was ${fmtRel(last.createdAt)}.${paused}` }
  }
  return {
    level: pausedNames.length ? 'idle' : 'healthy',
    label: pausedNames.length ? 'Working, with a pause' : 'Everything is working',
    message: `Last job ${fmtRel(last.createdAt)}.${paused}`,
  }
}

const VERDICT_STYLE = {
  idle:    { dot: 'bg-sky-500' },
  active:  { dot: 'bg-blue-500' },
  healthy: { dot: 'bg-emerald-500' },
  failing: { dot: 'bg-red-500' },
}

function VerdictBanner({ verdict }) {
  const style = VERDICT_STYLE[verdict.level] || VERDICT_STYLE.healthy
  return (
    <div className="theme-card theme-border flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4" role="status">
      <div className="flex min-w-0 items-start gap-3">
        <span className={`mt-1.5 h-3 w-3 flex-shrink-0 rounded-full ${style.dot}`} aria-hidden />
        <div className="min-w-0">
          <p className="text-base font-black theme-text">{verdict.label}</p>
          <p className="text-sm theme-text-muted">{verdict.message}</p>
        </div>
      </div>
      {verdict.to && (
        <Link to={verdict.to} className="inline-flex min-h-[44px] items-center rounded-full border theme-border px-4 text-sm font-black theme-accent-text no-underline">
          {verdict.action}
        </Link>
      )}
    </div>
  )
}

// ── widgets ──────────────────────────────────────────────────────────

function StatTile({ label, value, hint, accent }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-700/50 bg-slate-800/40 p-3 sm:rounded-2xl sm:p-4 shadow-lg shadow-slate-950/30">
      <p className="text-xs font-black uppercase tracking-wider text-slate-400 truncate">{label}</p>
      <p className={`mt-1 text-xl sm:text-2xl font-black truncate ${accent || 'text-slate-100'}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500 truncate">{hint}</p>}
    </div>
  )
}

function StatsRow({ jobs }) {
  const stats = useMemo(() => {
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const dayAgo = Date.now() - 24 * 3600 * 1000

    let jobsToday = 0
    let queuedRunning = 0
    let toRead = 0
    let done = 0
    let failed = 0
    let recentFailed = 0
    jobs.forEach(j => {
      const at = j.createdAt?.toDate?.() || (j.createdAt ? new Date(j.createdAt) : null)
      if (at && at.getTime() >= todayStart.getTime()) jobsToday += 1
      if (isWorking(j)) queuedRunning += 1
      if (j.status === 'awaiting_approval' && isReportJob(j)) toRead += 1
      if (j.status === 'done') done += 1
      if (j.status === 'failed') {
        failed += 1
        if (at && at.getTime() >= dayAgo) recentFailed += 1
      }
    })
    const successDenom = done + failed
    const successPct = successDenom > 0 ? Math.round((done / successDenom) * 100) : null
    return { jobsToday, queuedRunning, toRead, successPct, recentFailed }
  }, [jobs])

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <StatTile label="Agents" value={AGENTS.length} />
      <StatTile label="Jobs today" value={stats.jobsToday} />
      <StatTile
        label="Working now"
        value={stats.queuedRunning}
        accent={stats.queuedRunning > 0 ? 'text-blue-300' : 'text-slate-100'}
      />
      <StatTile label="Reports to read" value={stats.toRead} />
      <StatTile
        label="Finished well"
        value={stats.successPct == null ? '—' : `${stats.successPct}%`}
        hint="Of the newest jobs"
        accent="text-emerald-300"
      />
      <StatTile
        label="Failed, last 24 hours"
        value={stats.recentFailed}
        accent={stats.recentFailed > 0 ? 'text-rose-300' : 'text-slate-100'}
      />
    </div>
  )
}

function PipelineFlow({ jobs }) {
  // Active jobs (queued + running) grouped by current agentId.
  const counts = useMemo(() => {
    const out = {}
    jobs.forEach(j => {
      if (isWorking(j)) {
        out[j.agentId] = (out[j.agentId] || 0) + 1
      }
    })
    return out
  }, [jobs])

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 sm:mb-4 flex items-baseline justify-between">
        <p className="text-sm font-black text-slate-100">How a draft is made</p>
        <span className="text-xs uppercase tracking-wider text-slate-400">live</span>
      </header>
      <ol className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2 sm:overflow-x-auto sm:pb-1">
        {CONTENT_PHASES.map((phase, i) => {
          const n = counts[phase.id] || 0
          const dot = AGENT_DOT[phase.id]
          const active = n > 0
          return (
            <li key={phase.id} className="flex items-center gap-1.5 sm:gap-2">
              <Link
                to={`/admin/agents/${phase.id}`}
                className={`flex w-full sm:min-w-[140px] flex-col items-center rounded-xl border px-1.5 py-2 sm:px-3 sm:py-3 text-center no-underline transition-all ${
                  active
                    ? 'border-slate-500 bg-slate-700/40 shadow-lg shadow-slate-950/40'
                    : 'border-slate-700 bg-slate-800/30 hover:bg-slate-700/30'
                }`}
              >
                <span
                  className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-xs sm:text-xs font-black text-slate-900 ${
                    active ? 'animate-live-dot' : ''
                  }`}
                  style={{ backgroundColor: dot, '--live-ring': dot }}
                >
                  {phase.emoji}
                </span>
                <p className="mt-1 sm:mt-1.5 text-xs sm:text-xs font-black text-slate-200 leading-tight">
                  {phase.label}
                </p>
                <p className={`text-xs ${active ? 'text-slate-200' : 'text-slate-500'}`}>
                  {n} now
                </p>
              </Link>
              {i < CONTENT_PHASES.length - 1 && (
                <span className="hidden sm:inline text-slate-600" aria-hidden>→</span>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function ActivityFeed({ jobs }) {
  const recent = jobs.slice(0, 12)
  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-black text-slate-100">Activity</p>
        <span className="text-xs uppercase tracking-wider text-slate-400">live</span>
      </header>
      {recent.length === 0 ? (
        <p className="text-xs text-slate-400">No activity yet.</p>
      ) : (
        <ol className="space-y-2">
          {recent.map(j => {
            const agent = AGENTS_BY_ID[j.agentId]
            const dot = AGENT_DOT[j.agentId] || '#94a3b8'
            return (
              <li key={j.id}>
                <Link
                  to={`/admin/agents/jobs/${j.id}`}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 no-underline transition-colors hover:bg-slate-700/40"
                >
                  <span className="h-6 w-6 flex-shrink-0 rounded-full text-xs font-black text-slate-900 grid place-items-center" style={{ backgroundColor: dot }}>
                    {(agent?.name || j.agentId || '?')[0].toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-slate-100">
                      {agent?.name || extraAgentName(j.agentId)} · <span className="font-bold text-slate-400">{jobStatusWords(j)}</span>
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {[jobTitle(j), jobResult(j)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">{fmtRel(j.createdAt)}</span>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function AgentsTable({ jobs, runs }) {
  // Success is over the live list; the job count and last run are the agent's
  // own (see useAgentRuns), because a weekly agent is rarely in that list.
  const stats = useMemo(() => {
    const out = {}
    jobs.forEach(j => {
      const id = j.agentId
      if (!out[id]) out[id] = { total: 0, done: 0, failed: 0, last: null }
      out[id].total += 1
      if (j.status === 'done') out[id].done += 1
      if (j.status === 'failed') out[id].failed += 1
      const at = j.createdAt?.toDate?.() || (j.createdAt ? new Date(j.createdAt) : null)
      if (at && (!out[id].last || at > out[id].last)) out[id].last = at
    })
    AGENTS.forEach(({ id }) => {
      const s = out[id] || (out[id] = { total: 0, done: 0, failed: 0, last: null })
      s.total = runs.counts7d[id] ?? null
      const ownLast = tsMs(runs.latest[id]?.[0]?.createdAt)
      if (ownLast && (!s.last || ownLast > s.last.getTime())) s.last = new Date(ownLast)
      s.unknown = !s.last && !runs.latest[id]
    })
    return out
  }, [jobs, runs])

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-black text-slate-100">All AI agents</p>
        <span className="text-xs uppercase tracking-wider text-slate-400">{AGENTS.length} agents</span>
      </header>

      {/* Mobile: card list. Reads cleanly on a phone instead of a 5-col
          horizontal-scroll table. */}
      <ul className="space-y-2 md:hidden">
        {AGENTS.map(a => {
          const s = stats[a.id]
          const successDenom = s.done + s.failed
          const successPct = successDenom > 0 ? Math.round((s.done / successDenom) * 100) : null
          const dot = AGENT_DOT[a.id] || '#94a3b8'
          return (
            <li key={a.id}>
              <Link
                to={`/admin/agents/${a.id}`}
                className="flex items-center gap-2 rounded-xl border border-slate-700/50 bg-slate-800/30 p-2.5 no-underline transition-colors hover:bg-slate-700/30"
              >
                <span className="h-8 w-8 flex-shrink-0 rounded-full text-xs font-black text-slate-900 grid place-items-center" style={{ backgroundColor: dot }}>
                  {a.name[0]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-black text-slate-100">
                    {a.name} <span className="font-bold text-slate-400">· {a.role}</span>
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {DEPARTMENTS[a.department]?.label || ''} ·
                    {' '}{s.total ?? '—'} jobs (7d) ·
                    {' '}{s.last ? fmtRel(s.last) : s.unknown ? '…' : 'no runs'}
                  </p>
                </div>
                {successPct != null && (
                  <span className={`flex-shrink-0 text-xs font-black ${
                    successPct >= 80 ? 'text-emerald-300' :
                    successPct >= 50 ? 'text-yellow-300' :
                    'text-rose-300'
                  }`}>
                    {successPct}%
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>

      {/* Desktop / tablet: full table. */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-slate-400">
              <th className="pb-2 pr-3 font-black">Agent</th>
              <th className="pb-2 pr-3 font-black">Dept</th>
              <th className="pb-2 pr-3 font-black text-right">Jobs (7d)</th>
              <th className="pb-2 pr-3 font-black text-right">Success</th>
              <th className="pb-2 pr-3 font-black">Last run</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {AGENTS.map(a => {
              const s = stats[a.id]
              const successDenom = s.done + s.failed
              const successPct = successDenom > 0 ? Math.round((s.done / successDenom) * 100) : null
              const dot = AGENT_DOT[a.id] || '#94a3b8'
              return (
                <tr key={a.id} className="text-slate-200">
                  <td className="py-2 pr-3">
                    <Link to={`/admin/agents/${a.id}`} className="flex items-center gap-2 no-underline">
                      <span className="h-6 w-6 flex-shrink-0 rounded-full text-xs font-black text-slate-900 grid place-items-center" style={{ backgroundColor: dot }}>
                        {a.name[0]}
                      </span>
                      <span className="font-black text-slate-100">{a.name}</span>
                      <span className="text-slate-400">{a.role}</span>
                    </Link>
                  </td>
                  <td className="py-2 pr-3 text-slate-400">{DEPARTMENTS[a.department]?.label || ''}</td>
                  <td className="py-2 pr-3 text-right font-bold">{s.total ?? '—'}</td>
                  <td className="py-2 pr-3 text-right font-bold">
                    {successPct == null ? <span className="text-slate-500">—</span> :
                      <span className={successPct >= 80 ? 'text-emerald-300' : successPct >= 50 ? 'text-yellow-300' : 'text-rose-300'}>{successPct}%</span>}
                  </td>
                  <td className="py-2 pr-3 text-slate-400">{s.last ? fmtAbs(s.last) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

// Null until every agent has been counted: a part sum would read as the total.
function sum7d(runs) {
  const counts = AGENTS.map(({ id }) => runs.counts7d[id])
  return counts.some(n => n == null) ? null : counts.reduce((s, n) => s + n, 0)
}

function WorkloadDonut({ runs }) {
  // Each agent's own count over the last 7 days.
  const total7d = sum7d(runs)
  const data = { counts: runs.counts7d, total: total7d ?? 0 }

  // Build the SVG donut: cumulative arc segments per agent.
  const segments = []
  let acc = 0
  AGENTS.forEach(a => {
    const n = data.counts[a.id] || 0
    if (n === 0 || data.total === 0) return
    const start = acc / data.total
    const end = (acc + n) / data.total
    acc += n
    segments.push({ id: a.id, name: a.name, n, start, end, color: AGENT_DOT[a.id] || '#94a3b8' })
  })

  function arcPath(start, end) {
    // Donut radius 38, centered at 50,50. Inner radius 26.
    const a0 = start * 2 * Math.PI - Math.PI / 2
    const a1 = end * 2 * Math.PI - Math.PI / 2
    const large = end - start > 0.5 ? 1 : 0
    const x0 = 50 + 38 * Math.cos(a0)
    const y0 = 50 + 38 * Math.sin(a0)
    const x1 = 50 + 38 * Math.cos(a1)
    const y1 = 50 + 38 * Math.sin(a1)
    const ix0 = 50 + 26 * Math.cos(a1)
    const iy0 = 50 + 26 * Math.sin(a1)
    const ix1 = 50 + 26 * Math.cos(a0)
    const iy1 = 50 + 26 * Math.sin(a0)
    return `M ${x0} ${y0} A 38 38 0 ${large} 1 ${x1} ${y1} L ${ix0} ${iy0} A 26 26 0 ${large} 0 ${ix1} ${iy1} Z`
  }

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-black text-slate-100">Workload</p>
        <span className="text-xs uppercase tracking-wider text-slate-400">7d</span>
      </header>
      {data.total === 0 ? (
        <p className="text-xs text-slate-400">
          {!runs.ready ? 'Counting…' : total7d == null ? 'Could not count the jobs.' : 'No jobs in the last 7 days.'}
        </p>
      ) : (
        <div className="flex items-center gap-4">
          <svg viewBox="0 0 100 100" className="h-28 w-28 flex-shrink-0">
            {segments.length === 1 ? (
              <>
                <circle cx="50" cy="50" r="38" fill={segments[0].color} />
                <circle cx="50" cy="50" r="26" fill="#1e293b" />
              </>
            ) : (
              segments.map(s => <path key={s.id} d={arcPath(s.start, s.end)} fill={s.color} />)
            )}
            <text x="50" y="48" textAnchor="middle" className="fill-slate-100 text-[14px] font-black">
              {data.total}
            </text>
            <text x="50" y="62" textAnchor="middle" className="fill-slate-400 text-[7px]">
              jobs
            </text>
          </svg>
          <ul className="flex-1 space-y-1 text-xs">
            {segments.map(s => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                <span className="font-black text-slate-200">{s.name}</span>
                <span className="ml-auto font-bold text-slate-400">{s.n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export function ScheduledJobs({ jobs, runs }) {
  // Each cron writes its run into agentJobs (createdBy: "system", with a
  // matching input.runType — see functions/agents/cron.js). Surface the most
  // recent matching run per schedule so an admin can see the autonomous
  // agents are actually firing, not just that the cron is declared.
  const lastRuns = useMemo(() => {
    const out = {}
    const own = SCHEDULED_JOBS.flatMap(s => runs.latest[s.agent] || [])
    ;[...jobs, ...own].forEach(j => {
      const rt = j.input?.runType
      if (!rt) return
      const prev = out[rt]
      if (!prev || tsMs(j.createdAt) > tsMs(prev.createdAt)) out[rt] = j
    })
    return out
  }, [jobs, runs])

  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-black text-slate-100">Scheduled jobs</p>
        <span className="text-xs uppercase tracking-wider text-slate-400">by itself</span>
      </header>
      <ul className="space-y-2">
        {SCHEDULED_JOBS.map(s => {
          const agent = AGENTS_BY_ID[s.agent]
          const dot = AGENT_DOT[s.agent] || '#94a3b8'
          const last = lastRuns[s.runType]
          return (
            <li key={s.id} className="flex items-center gap-3 rounded-lg bg-slate-700/30 px-3 py-2">
              <span className="h-7 w-7 flex-shrink-0 rounded-lg text-xs font-black text-slate-900 grid place-items-center" style={{ backgroundColor: dot }}>
                {(agent?.name || '?')[0]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-black text-slate-100">{s.label}</p>
                <p className="truncate text-xs text-slate-400">{s.schedule} · {s.timezone}</p>
              </div>
              <div className="flex-shrink-0 text-right">
                {last ? (
                  <Link to={`/admin/agents/jobs/${last.id}`} className="block no-underline">
                    <span className={`inline-block px-1.5 py-0.5 rounded-full text-xs font-black ${STATUS_COLORS[last.status] || 'bg-slate-700 text-slate-300'}`}>
                      {jobStatusWords(last)}
                    </span>
                    <p className="mt-0.5 text-xs text-slate-500">{fmtRel(last.createdAt)}</p>
                  </Link>
                ) : (
                  <span className="text-xs text-slate-500">
                    {!runs.ready ? 'Checking…' : runs.latest[s.agent] ? 'No run yet' : 'Could not check'}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function RecentPublishedGrid({ jobs }) {
  const completed = jobs.filter(j => j.status === 'done').slice(0, 8)
  return (
    <section className="rounded-2xl border border-slate-700/50 bg-slate-800/40 p-4 sm:p-5 shadow-lg shadow-slate-950/30">
      <header className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-black text-slate-100">Recent completed jobs</p>
        <Link to="/admin/agents/jobs" className="text-xs font-black uppercase tracking-wider text-slate-400 hover:text-slate-200">
          view all →
        </Link>
      </header>
      {completed.length === 0 ? (
        <p className="text-xs text-slate-400">No completed jobs yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {completed.map(j => {
            const agent = AGENTS_BY_ID[j.agentId]
            const dot = AGENT_DOT[j.agentId] || '#94a3b8'
            return (
              <Link
                key={j.id}
                to={`/admin/agents/jobs/${j.id}`}
                className="block rounded-xl border border-slate-700 bg-slate-800/30 p-3 no-underline transition-colors hover:bg-slate-700/30"
              >
                <div className="flex items-start gap-2">
                  <span className="h-6 w-6 flex-shrink-0 rounded-full text-xs font-black text-slate-900 grid place-items-center" style={{ backgroundColor: dot }}>
                    {(agent?.name || j.agentId || '?')[0].toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-slate-100">
                      {jobTitle(j)}
                    </p>
                    <p className="truncate text-xs text-slate-400">
                      {jobResult(j) || agent?.role || ''}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className={`px-1.5 py-0.5 rounded-full font-black ${STATUS_COLORS[j.status] || 'bg-slate-700 text-slate-300'}`}>
                    {jobStatusWords(j)}
                  </span>
                  <span className="text-slate-500">{fmtRel(j.createdAt)}</span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}

// ── shell ────────────────────────────────────────────────────────────

function TechnicalDetails({ jobs }) {
  const runs = useAgentRuns()
  return (
    <div className="mt-3 space-y-4 overflow-hidden rounded-2xl bg-slate-900 p-3 text-slate-100 sm:p-5">
      <StatsRow jobs={jobs} />
      <PlatformHealthPanel />
      <DawnBriefingPanel />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><PipelineFlow jobs={jobs} /></div>
        <ActivityFeed jobs={jobs} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><AgentsTable jobs={jobs} runs={runs} /></div>
        <div className="min-w-0 space-y-4">
          <WorkloadDonut runs={runs} />
          <ScheduledJobs jobs={jobs} runs={runs} />
        </div>
      </div>
      <RecentPublishedGrid jobs={jobs} />
    </div>
  )
}

export default function AgentsDashboard() {
  const [jobs, setJobs] = useState(null)
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [pausedNames, setPausedNames] = useState([])
  // Kept in the address, so coming back from an agent finds it still open.
  const [params, setParams] = useSearchParams()
  const details = params.get('details') === '1'

  useEffect(() => {
    setFailed(false)
    const list = settleBlind(
      (snap) => { setJobs(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setFailed(false) },
      () => setFailed(true),
    )
    const unsub = onSnapshot(
      query(collection(db, 'agentJobs'), orderBy('createdAt', 'desc'), fsLimit(JOBS_WINDOW)),
      { includeMetadataChanges: true },
      list.next,
      (err) => { console.error('agent jobs load failed', err); list.stop(); setFailed(true) },
    )
    return () => { list.stop(); unsub() }
  }, [reload])

  useEffect(() => onSnapshot(
    collection(db, 'agentControl'),
    (snap) => setPausedNames(snap.docs.filter((d) => d.data()?.paused).map((d) => AGENTS_BY_ID[d.id]?.name).filter(Boolean)),
    () => {},
  ), [])

  const verdict = useMemo(() => computeVerdict(jobs || [], pausedNames), [jobs, pausedNames])

  return (
    <div className="space-y-4">
      <SeoHelmet title="AI agents" noIndex />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-black theme-text">AI agents</h1>
          <p className="mt-0.5 text-sm theme-text-muted">Helpers that write drafts and check the site by themselves.</p>
        </div>
        <Link
          to="/admin/agents/jobs"
          className="inline-flex min-h-[44px] items-center rounded-full border theme-border px-4 text-sm font-black theme-text no-underline"
        >
          All jobs
        </Link>
      </header>

      {failed && !jobs ? (
        <ContentLoadError title="Could not load the agents" onRetry={() => setReload((n) => n + 1)} />
      ) : !jobs ? (
        <p className="theme-card theme-border rounded-2xl border p-6 text-center text-sm theme-text-muted">Loading…</p>
      ) : (
        <VerdictBanner verdict={verdict} />
      )}

      <WaitingDrafts />

      {jobs && (
        <section>
          <button
            type="button"
            aria-expanded={details}
            onClick={() => setParams(details ? {} : { details: '1' }, { replace: true })}
            className="theme-card theme-border flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border px-4 text-left text-sm font-black theme-text"
          >
            <span>Technical details <span className="font-bold theme-text-muted">(every agent, pause, checks)</span></span>
            <span aria-hidden>{details ? '−' : '+'}</span>
          </button>
          {details && <TechnicalDetails jobs={jobs} />}
        </section>
      )}
    </div>
  )
}
