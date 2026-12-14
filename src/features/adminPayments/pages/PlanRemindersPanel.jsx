/**
 * Admin → Payments → Plan reminders (/admin/plan-reminders).
 *
 * Lists the "your plan is ending" emails the planEndingReminderEmails cron
 * acted on: who, which reminder (3 days / 1 day / day it ends), whether it
 * went to them or to the parent who paid, when, and whether it was sent,
 * failed or not sent (no email address, emails turned off).
 *
 * Read-only. It reads only what the cron already records on each account
 * (see lib/planReminderLog.js) — users are admin-readable, and the log fields
 * are blocked from client writes in firestore.rules. The newest 200 accounts
 * by `planEndingReminderLastAt` are loaded.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import { flattenPlanReminderLog, countByStatus, resultLabel } from '../lib/planReminderLog'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'sent', label: 'Sent' },
  { id: 'failed', label: 'Failed' },
  { id: 'skipped', label: 'Not sent' },
]

const RESULT_TONE = {
  sent: 'text-emerald-700',
  failed: 'text-red-700',
  skipped: 'text-amber-700',
}

function fmt(ms) {
  if (!ms) return '—'
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

function sentTo(row) {
  if (row.to === 'parent') return 'Their parent'
  if (row.to === 'self') return row.audience === 'teacher' ? 'The teacher' : 'The learner'
  return '—'
}

export default function PlanRemindersPanel() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const snap = await getDocs(query(
          collection(db, 'users'),
          orderBy('planEndingReminderLastAt', 'desc'),
          limit(200),
        ))
        if (cancelled) return
        setRows(flattenPlanReminderLog(snap.docs.map((d) => ({ id: d.id, data: d.data() }))))
        setError(null)
      } catch (e) {
        console.error('plan reminders load:', e)
        if (!cancelled) setError('Could not load the plan reminders. Try again in a moment.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const counts = useMemo(() => countByStatus(rows), [rows])
  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)), [rows, filter])

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Payments"
        title="Plan reminders"
        description="Emails sent before a learner's or teacher's plan ends: 3 days before, 1 day before and on the day. They go out every day at 08:15 Lusaka time."
      />

      <Card variant="flat" size="md">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-full border theme-border px-4 py-2 text-sm font-bold min-h-[44px] ${filter === f.id ? 'bg-emerald-600 text-white border-emerald-600' : 'theme-text'}`}
            >
              {f.label} <span className="opacity-80">({counts[f.id]})</span>
            </button>
          ))}
        </div>
      </Card>

      {error && (
        <Card variant="flat" size="md" className="border-amber-200 bg-amber-50">
          <p className="text-sm font-bold text-amber-700">{error}</p>
        </Card>
      )}

      <Card variant="flat" size="md" className="!p-0 overflow-hidden">
        <div className="hidden md:grid grid-cols-[1.1fr_1.4fr_1.2fr_1fr_1.3fr] gap-4 px-5 py-3 border-b theme-border text-[11px] font-black uppercase tracking-wider theme-text-muted">
          <span>When</span><span>Person</span><span>Reminder</span><span>Sent to</span><span>Result</span>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">
            {rows.length === 0 ? 'No plan reminder emails yet.' : 'None in this list.'}
          </p>
        ) : (
          shown.map((r) => (
            <div key={r.id} className="border-b theme-border last:border-b-0 px-5 py-3 grid grid-cols-1 md:grid-cols-[1.1fr_1.4fr_1.2fr_1fr_1.3fr] gap-1 md:gap-4 text-sm">
              <div className="theme-text-muted">{fmt(r.atMs)}</div>
              <div className="min-w-0">
                <Link to={`/admin/users/${encodeURIComponent(r.uid)}`} className="font-bold theme-text underline-offset-2 hover:underline truncate block">
                  {r.name}
                </Link>
                <span className="text-xs theme-text-muted">{r.audience === 'teacher' ? 'Teacher' : 'Learner'}</span>
              </div>
              <div className="theme-text">
                {r.stepLabel}
                <span className="block text-xs theme-text-muted">Plan ends {r.planEnds}</span>
              </div>
              <div className="theme-text">{sentTo(r)}</div>
              <div className={`font-bold ${RESULT_TONE[r.status] || 'theme-text'}`}>{resultLabel(r)}</div>
            </div>
          ))
        )}
      </Card>
    </div>
  )
}
