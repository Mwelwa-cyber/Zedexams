/**
 * Budget-enforcement panel for /admin/ai-costs (issue #1755 follow-up).
 * The limit that stops the AI, and the box to change it (LimitEditor).
 *
 * Shows what the reservation-based hard ceiling is actually doing this
 * month: the armed ceiling (typed by an admin, or automatic) vs month-to-date
 * tracked spend, the total currently held in the budget buckets, and a
 * per-provider breakdown of reservations — enforced settled spend vs
 * in-flight holds — plus released/expired counts.
 *
 * Data comes from the admin-gated `getAiBudgetEnforcement` callable (the
 * buckets are server-only in Firestore rules). Loads independently of the
 * rest of the dashboard so a hiccup here never blanks the spend charts.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { getBudgetEnforcement } from '../lib/aiBudget'
import Skeleton from '../../../shared/components/Skeleton'
import LimitEditor from './LimitEditor'

const usdFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
})
const numFmt = new Intl.NumberFormat('en-ZM')

const PROVIDER_LABELS = {
  anthropic: 'Anthropic (writing tools)',
  openai: 'OpenAI (marking, pictures)',
  gemini: 'Gemini (no longer used)',
  embeddings: 'OpenAI (finding repeated questions)',
  unattributed: 'Not known',
}

const PROVIDER_NAMES = { anthropic: 'Anthropic', openai: 'OpenAI', gemini: 'Gemini', embeddings: 'OpenAI (repeated questions)' }

function StatusBadge({ budget }) {
  if (!budget?.enabled) {
    return (
      <span className="inline-block rounded-full border theme-border px-2.5 py-0.5 text-[11px] font-bold theme-text-muted">
        No monthly limit
      </span>
    )
  }
  if (budget.overBudget) {
    return (
      <span className="inline-block rounded-full bg-rose-100 text-rose-700 px-2.5 py-0.5 text-[11px] font-bold">
        Over the limit: AI is paused
      </span>
    )
  }
  if (budget.warning) {
    return (
      <span className="inline-block rounded-full bg-amber-100 text-amber-700 px-2.5 py-0.5 text-[11px] font-bold">
        Over 80% of the limit
      </span>
    )
  }
  return (
    <span className="inline-block rounded-full bg-emerald-100 text-emerald-700 px-2.5 py-0.5 text-[11px] font-bold">
      Within the limit
    </span>
  )
}

export default function BudgetEnforcementPanel() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [errored, setErrored] = useState(false)

  const gone = useRef(false)

  // Also run after the limit is changed: the numbers stay up while it reads.
  const load = useCallback(() => {
    getBudgetEnforcement()
      .then((res) => {
        if (gone.current) return
        setData(res)
        setErrored(false)
      })
      .catch((err) => {
        console.warn('[BudgetEnforcementPanel] load failed', err)
        if (!gone.current) setErrored(true)
      })
      .finally(() => { if (!gone.current) setLoading(false) })
  }, [])

  useEffect(() => {
    gone.current = false
    load()
    return () => { gone.current = true }
  }, [load])

  if (loading) {
    return <Skeleton className="h-40 rounded-radius-md" />
  }
  if (errored || !data) {
    return (
      <section className="theme-card border theme-border rounded-radius-md p-4">
        <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mb-2">
          Monthly limit
        </p>
        <p className="theme-text-muted text-sm">
          Could not load the monthly limit. Refresh to try again.
        </p>
      </section>
    )
  }

  const budget = data.budget || {}
  const providers = data.providers || []
  const ratioPct = budget.enabled
    ? Math.min(100, Math.round((budget.ratio || 0) * 100))
    : 0

  return (
    <section className="theme-card border theme-border rounded-radius-md p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold">
          Monthly limit · {data.month}
        </p>
        <StatusBadge budget={budget} />
      </div>

      {budget.enabled ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="theme-bg-subtle rounded-radius-md p-3 text-center min-w-0">
              <p className="theme-text font-display font-black text-xl tabular-nums leading-none">
                {usdFmt.format(budget.budgetUsd || 0)}
              </p>
              <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mt-1.5">
                Limit this month
              </p>
              <p className="theme-text-muted text-[10px] mt-0.5">
                {{ admin: 'set by an admin', revenue_linked: 'automatic' }[budget.mode] || 'fixed'}
              </p>
            </div>
            <div className="theme-bg-subtle rounded-radius-md p-3 text-center min-w-0">
              <p className="theme-text font-display font-black text-xl tabular-nums leading-none">
                {usdFmt.format(budget.monthCostUsd || 0)}
              </p>
              <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mt-1.5">
                Spent this month
              </p>
              <p className="theme-text-muted text-[10px] mt-0.5">{ratioPct}% of the limit</p>
            </div>
            <div className="theme-bg-subtle rounded-radius-md p-3 text-center min-w-0">
              <p className="theme-text font-display font-black text-xl tabular-nums leading-none">
                {usdFmt.format(data.reservedNowUsd || 0)}
              </p>
              <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mt-1.5">
                Set aside
              </p>
              <p className="theme-text-muted text-[10px] mt-0.5">spent, and work being done now</p>
            </div>
          </div>

          <div
            className="h-2 rounded-full theme-bg-subtle overflow-hidden"
            role="progressbar"
            aria-label="Spent this month against the limit"
            aria-valuenow={ratioPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={budget.overBudget ? 'h-full bg-rose-500' : 'h-full theme-accent-fill'}
              style={{ width: `${ratioPct}%` }}
            />
          </div>
        </>
      ) : (
        <p className="theme-text-muted text-sm">
          There is no monthly limit, so AI spend is counted but not stopped.
        </p>
      )}

      {data.limit && (
        <LimitEditor limit={data.limit} budget={budget} month={data.month} onSaved={load} />
      )}

      <div>
        <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mb-2">
          By company
          {data.partial && (
            <span className="ml-2 normal-case font-normal text-amber-600">
              (some numbers could not be loaded)
            </span>
          )}
        </p>
        {providers.length === 0 ? (
          <p className="theme-text-muted text-sm">Nothing spent this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="theme-text-muted text-[11px] uppercase tracking-wider">
                  <th className="text-left font-bold py-1.5">Company</th>
                  <th className="text-right font-bold py-1.5">Spent</th>
                  <th className="text-right font-bold py-1.5">Calls</th>
                  <th className="text-right font-bold py-1.5">Being done now</th>
                </tr>
              </thead>
              <tbody className="divide-y theme-border">
                {providers.map((p) => (
                  <tr key={p.provider}>
                    <td className="py-2 theme-text font-bold">
                      {PROVIDER_LABELS[p.provider] || p.provider}
                    </td>
                    <td className="py-2 text-right theme-text font-black tabular-nums whitespace-nowrap">
                      {usdFmt.format(p.settledUsd || 0)}
                    </td>
                    <td className="py-2 text-right theme-text-muted tabular-nums">
                      {numFmt.format(p.settledCount || 0)}
                    </td>
                    <td className="py-2 text-right theme-text-muted tabular-nums whitespace-nowrap">
                      {usdFmt.format(p.openUsd || 0)}
                      {p.openCount > 0 && ` (${numFmt.format(p.openCount)})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="theme-text-muted text-[11px] mt-2">
          {budget.enabled && data.enforcedProviders?.length > 0 && `The limit covers ${data.enforcedProviders.map((p) => PROVIDER_NAMES[p] || p).join(', ')}. `}
          {numFmt.format(data.releasedCount || 0)} not used, {numFmt.format(data.expiredCount || 0)} never finished this month.
        </p>
      </div>
    </section>
  )
}
