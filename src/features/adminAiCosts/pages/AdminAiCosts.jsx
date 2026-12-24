/**
 * /admin/ai-costs — AI spend dashboard (audit B4).
 *
 * Three blocks:
 *   1. Headline KPIs — today's USD, 7-day total, 30-day total,
 *      anomaly badge (today > 2× median of last 7 days).
 *   2. Daily bar chart — last 30 days. Pure inline SVG so no new
 *      chart-library dependency lands.
 *   3. Today's per-tool breakdown + top consumers (per-uid).
 *
 * Reads are admin-only per Firestore rules; the page is route-gated
 * by AdminRoute too.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  getDayUsage,
  isAnomalous,
  listDailyUsage,
  listToolsForDate,
  listTopUsersForDate,
  resolveUserLabels,
  sumRecentDays,
} from '../../../utils/aiCosts'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import BudgetEnforcementPanel from '../components/BudgetEnforcementPanel'

const usdFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
})
const numFmt = new Intl.NumberFormat('en-ZM')

function todayKey() {
  return new Date().toISOString().slice(0, 10)
}

// "generateLessonPlan" and "lesson_plan" as words an admin reads.
function toolWords(code) {
  if (code === 'tts') return 'Speech'
  if (code === 'tts-cache-hit') return 'Speech played again (free)'
  const words = String(code).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function KpiCell({ value, label, hint, tone = 'neutral' }) {
  const toneCls = tone === 'warn'
    ? 'border-rose-300 bg-rose-50'
    : 'theme-bg-subtle'
  return (
    <div className={`rounded-radius-md border-2 border-transparent p-4 text-center min-w-0 ${toneCls}`}>
      <p className="theme-text font-display font-black text-2xl tabular-nums leading-none">
        {value}
      </p>
      <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mt-1.5">
        {label}
      </p>
      {hint && <p className="theme-text-muted text-[10px] mt-0.5">{hint}</p>}
    </div>
  )
}

function CostChart({ days }) {
  // Pure inline SVG bar chart — no chart-lib dep. Heights normalised
  // to the largest day in the window.
  const max = Math.max(0.0001, ...days.map((d) => d.totalCostUsd || 0))
  const W = 600
  const H = 140
  const PAD = 18
  const innerW = W - PAD * 2
  const innerH = H - PAD * 2
  const barW = days.length > 0 ? innerW / days.length : 0

  return (
    <div className="overflow-x-auto">
      <svg
        role="img"
        aria-label="Daily AI spend, last 30 days"
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full max-w-full h-32"
      >
        {/* Top axis label */}
        <text x={PAD} y={12} className="text-[10px] fill-current theme-text-muted">
          {usdFmt.format(max)}
        </text>
        {/* Bottom axis (zero line) */}
        <line
          x1={PAD} x2={W - PAD}
          y1={H - PAD} y2={H - PAD}
          stroke="currentColor"
          strokeWidth="1"
          className="theme-text-muted opacity-30"
        />
        {days.map((d, i) => {
          const v = d.totalCostUsd || 0
          const h = max > 0 ? (v / max) * innerH : 0
          const x = PAD + i * barW + 1
          const y = H - PAD - h
          const w = Math.max(2, barW - 2)
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                style={{ fill: 'var(--accent)' }}
                opacity="0.85"
              >
                <title>{d.date}: {usdFmt.format(v)}</title>
              </rect>
            </g>
          )
        })}
      </svg>
      <div className="flex justify-between text-[10px] theme-text-muted px-1">
        <span>{days[0]?.date || ''}</span>
        <span>{days[days.length - 1]?.date || ''}</span>
      </div>
    </div>
  )
}

export default function AdminAiCosts() {
  const [daily, setDaily] = useState([])
  const [today, setToday] = useState(null)
  const [tools, setTools] = useState([])
  const [topUsers, setTopUsers] = useState([])
  const [userLabels, setUserLabels] = useState(() => new Map())
  const [loading, setLoading] = useState(true)
  const [errored, setErrored] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setErrored(false)
    const date = todayKey()

    // The spend numbers are the page: if they cannot be read the page says so
    // rather than showing $0.00. The two lists below them fail on their own
    // (`null` = could not be read, not "nothing today").
    Promise.all([
      listDailyUsage({ days: 30 }),
      getDayUsage(date),
      listToolsForDate(date).catch(() => null),
      listTopUsersForDate(date).catch(() => null),
    ]).then(([dailyRows, todayDoc, toolRows, userRows]) => {
      if (cancelled) return
      setDaily(dailyRows)
      setToday(todayDoc)
      setTools(toolRows)
      setTopUsers(userRows)
    }).catch((err) => {
      console.warn('[AdminAiCosts] load failed', err)
      if (!cancelled) setErrored(true)
    }).finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [attempt])

  // Resolve uids → names in a second pass so the list renders fast and a
  // users-read hiccup never blanks the spend numbers.
  useEffect(() => {
    if (!topUsers?.length) return undefined
    let cancelled = false
    resolveUserLabels(topUsers.map((u) => u.id))
      .then((labels) => { if (!cancelled) setUserLabels(labels) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [topUsers])

  // By date, not the last seven rows: days with no spend have no row.
  const sevenDayTotal = useMemo(() => sumRecentDays(daily, 7), [daily])
  const thirtyDayTotal = useMemo(() => {
    return daily.reduce((sum, d) => sum + (d.totalCostUsd || 0), 0)
  }, [daily])
  const anomaly = useMemo(() => isAnomalous(today, daily), [today, daily])

  return (
    <div className="space-y-5">
      <SeoHelmet title="AI costs" path="/admin/ai-costs" noIndex />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black theme-text-muted uppercase tracking-widest">Operations</p>
          <h1 className="theme-text font-display font-black text-2xl sm:text-3xl">AI costs</h1>
          <p className="theme-text-muted text-sm mt-1 max-w-prose">
            What the AI tools cost each day, in US dollars. The numbers go up as people use them.
          </p>
        </div>
      </div>

      {/* Loads independently of the spend rollups below — the enforcement
          callable degrading must never blank the charts, and vice versa. */}
      <BudgetEnforcementPanel />

      {loading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-radius-md" />)}
          </div>
          <Skeleton className="h-32 rounded-radius-md" />
        </div>
      ) : errored ? (
        <ContentLoadError title="Could not load the AI costs" onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <>
          <section className="theme-card border theme-border rounded-radius-md p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <KpiCell
                value={usdFmt.format(today?.totalCostUsd || 0)}
                label="Today"
                hint={`${numFmt.format(today?.callCount || 0)} use${today?.callCount === 1 ? '' : 's'}`}
                tone={anomaly ? 'warn' : 'neutral'}
              />
              <KpiCell
                value={usdFmt.format(sevenDayTotal)}
                label="Last 7 days"
              />
              <KpiCell
                value={usdFmt.format(thirtyDayTotal)}
                label="Last 30 days"
              />
              <KpiCell
                value={anomaly ? 'High' : 'Normal'}
                label="Today is"
                hint={anomaly ? 'over twice a usual day' : 'like other days'}
                tone={anomaly ? 'warn' : 'neutral'}
              />
            </div>
            <div>
              <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mb-2">
                Last 30 days
              </p>
              <CostChart days={daily} />
            </div>
          </section>

          <section className="grid sm:grid-cols-2 gap-4">
            <div className="theme-card border theme-border rounded-radius-md p-4">
              <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mb-2">
                Today by tool
              </p>
              {tools === null ? (
                <p role="alert" className="theme-text-muted text-sm">Could not load this list. Refresh to try again.</p>
              ) : tools.length === 0 ? (
                <p className="theme-text-muted text-sm">Nothing used yet today.</p>
              ) : (
                <ul className="divide-y theme-border">
                  {tools.map((t) => (
                    <li key={t.id} className="flex items-center justify-between py-2">
                      <div className="min-w-0">
                        <p className="theme-text font-bold text-sm truncate">{toolWords(t.tool || t.id)}</p>
                        <p className="theme-text-muted text-xs">
                          {numFmt.format(t.callCount || 0)} use{t.callCount === 1 ? '' : 's'}
                        </p>
                      </div>
                      <p className="theme-text font-black text-sm tabular-nums whitespace-nowrap">
                        {usdFmt.format(t.costUsd || 0)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="theme-card border theme-border rounded-radius-md p-4">
              <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mb-2">
                Who used the most today
              </p>
              {topUsers === null ? (
                <p role="alert" className="theme-text-muted text-sm">Could not load this list. Refresh to try again.</p>
              ) : topUsers.length === 0 ? (
                <p className="theme-text-muted text-sm">Nobody has used an AI tool today.</p>
              ) : (
                <ul className="divide-y theme-border">
                  {topUsers.map((u) => {
                    const label = userLabels.get(u.id)
                    const name = label?.name || label?.email
                    return (
                    <li key={u.id} className="flex items-center justify-between py-2">
                      <div className="min-w-0">
                        <p className="theme-text font-bold text-sm truncate">
                          <Link to={`/admin/users/${u.id}`} className="underline">{name || 'Name not known'}</Link>
                        </p>
                        <p className="theme-text-muted text-xs truncate">
                          {numFmt.format(u.callCount || 0)} use{u.callCount === 1 ? '' : 's'}
                        </p>
                      </div>
                      <p className="theme-text font-black text-sm tabular-nums whitespace-nowrap">
                        {usdFmt.format(u.costUsd || 0)}
                      </p>
                    </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
