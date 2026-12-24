import { useEffect, useState } from 'react'
import { useFirestore } from '../../../hooks/useFirestore'
import Button from '../../../shared/components/Button'
import Skeleton from '../../../shared/components/Skeleton'

const WEEKDAY_FMT = new Intl.DateTimeFormat('en-ZM', { weekday: 'short' })
const DAY_FMT = new Intl.DateTimeFormat('en-ZM', { day: '2-digit' })

/**
 * 7-day revenue trend for the admin Grant tab. Vertical bars sized
 * relative to the peak day in the window, so an empty week shows
 * empty bars instead of a misleading "everything is at max" graph.
 * Tap a bar to see the exact K-amount + activation count for that
 * day. No chart library — recharts/chartjs would push 60kB+ into the
 * admin bundle for a single sparkline.
 */
export default function RevenueTrendCard() {
  const { getRevenueByDay } = useFirestore()
  const [window9, setWindow9] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [focus, setFocus] = useState(null) // index into days, or null

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    // Nine days: the seven drawn, plus the one that yesterday is compared with.
    getRevenueByDay(9, { throwOnError: true })
      .then((data) => { if (!cancelled) setWindow9(data) })
      .catch(() => { if (!cancelled) setFailed(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [getRevenueByDay, attempt])

  if (loading) {
    return <Skeleton height={140} className="!rounded-2xl" />
  }

  if (failed) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border theme-border p-4 flex items-center justify-between gap-3 flex-wrap" role="alert">
        <p className="text-sm font-bold text-gray-700">Could not load this chart.</p>
        <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </div>
    )
  }

  const days = window9.slice(-7)
  const peak = Math.max(1, ...days.map((d) => d.revenue))
  const total = days.reduce((sum, d) => sum + d.revenue, 0)
  const activations = days.reduce((sum, d) => sum + d.activations, 0)
  const focusDay = focus != null ? days[focus] : null

  // Weekday-over-weekday delta for the headline copy — yesterday vs.
  // same weekday a week ago gives the admin a quick read on whether
  // the most recent post-blast actually worked.
  const yesterday = window9[window9.length - 2]?.revenue || 0
  const weekAgo = window9[window9.length - 9]?.revenue || 0
  const deltaPct = weekAgo === 0
    ? (yesterday > 0 ? null : 0)
    : Math.round(((yesterday - weekAgo) / weekAgo) * 100)

  return (
    <div className="bg-white rounded-2xl shadow-sm border theme-border p-4">
      <div className="flex items-start justify-between mb-3 flex-wrap gap-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-500 font-bold">Money in the last 7 days</p>
          <p className="text-2xl font-black theme-text mt-0.5">K{total.toLocaleString()}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {activations} {activations === 1 ? 'plan' : 'plans'} started
            {deltaPct != null && (
              <>
                {' · '}
                <span className={deltaPct >= 0 ? 'text-green-700' : 'text-red-600'}>
                  Yesterday: {deltaPct === 0 ? 'the same as' : `${Math.abs(deltaPct)}% ${deltaPct > 0 ? 'more' : 'less'} than`} the same day the week before
                </span>
              </>
            )}
          </p>
        </div>
        {focusDay && (
          <div className="text-right">
            <p className="text-xs text-gray-500">{focusDay.date.toLocaleDateString('en-ZM', { weekday: 'long', day: '2-digit', month: 'short' })}</p>
            <p className="text-sm font-black theme-text">K{focusDay.revenue} · {focusDay.activations} {focusDay.activations === 1 ? 'plan' : 'plans'}</p>
          </div>
        )}
      </div>
      <div className="flex items-end gap-2 h-24" role="list" aria-label="Daily money, last 7 days">
        {days.map((d, i) => {
          const isToday = i === days.length - 1
          const hPct = Math.max(2, Math.round((d.revenue / peak) * 100))
          const isFocus = focus === i
          return (
            <button
              key={d.date.toISOString()}
              type="button"
              role="listitem"
              onMouseEnter={() => setFocus(i)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(i)}
              onBlur={() => setFocus(null)}
              className="h-full flex-1 flex flex-col items-center gap-1 group min-h-0 p-0 bg-transparent shadow-none"
              aria-label={`${d.date.toDateString()}: K${d.revenue}, ${d.activations} plans started`}
            >
              <div className="w-full flex-1 min-h-0 flex items-end">
                <div
                  className={`w-full rounded-t transition-colors ${
                    d.revenue === 0
                      ? 'bg-gray-100'
                      : isFocus
                        ? 'bg-[#0B1A2C]'
                        : isToday
                          ? 'bg-[#B8860B]'
                          : 'bg-amber-200 group-hover:bg-amber-300'
                  }`}
                  style={{ height: `${hPct}%` }}
                  aria-hidden="true"
                />
              </div>
              <div className="text-[10px] uppercase tracking-wider text-gray-500 font-bold leading-none">
                {WEEKDAY_FMT.format(d.date).slice(0, 1)}
              </div>
              <div className="text-[10px] text-gray-400 leading-none">{DAY_FMT.format(d.date)}</div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
