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
 *
 * Above the log: who is about to lose their plan (one read of the accounts
 * whose plan ends in the next 7 days), with WhatsApp and email buttons.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import { getPlansEndingWithin } from '../../../hooks/firestore/adminData'
import { PLANS, daysUntilExpiry } from '../../../engines/payment-engine/subscriptionConfig'
import { customerWhatsAppUrl } from '../lib/whatsappLink'
import { dayWords } from '../lib/paymentWords'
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

/** "today", "tomorrow", "in 3 days" */
const whenWords = (days) => (days <= 0 ? 'today' : days === 1 ? 'in 1 day' : `in ${days} days`)

function reminderText(user, planLabel) {
  const first = String(user.displayName || '').trim().split(' ')[0] || 'there'
  const link = user.role === 'teacher' ? 'zedexams.com/teacher/subscription' : 'zedexams.com/my-subscription'
  return `Hi ${first}! Your ${planLabel} plan on ZedExams ends on ${dayWords(user.subscriptionExpiry)}. To keep it, renew here: ${link}`
}

function EndingSoon() {
  const [people, setPeople] = useState(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    setFailed(false)
    getPlansEndingWithin(7).then(setPeople).catch(() => setFailed(true))
  }, [])
  useEffect(() => { load() }, [load])
  const { shown, more } = useShowMore(people || [], 20)

  return (
    <Card variant="flat" size="md">
      <h2 className="text-base font-black theme-text">
        Plans that end in the next 7 days{people ? ` (${people.length})` : ''}
      </h2>
      {failed ? <ContentLoadError className="mt-3" title="Could not load who is about to end" message="Check your connection and try again." onRetry={load} />
        : !people ? <p className="py-4 text-sm theme-text-muted">Loading…</p>
          : people.length === 0 ? <p className="py-4 text-sm theme-text-muted">Nobody&rsquo;s plan ends in the next 7 days.</p>
            : (
              <ul className="mt-2">
                {shown.map((u) => {
                  const planLabel = PLANS[u.subscriptionPlan]?.name || 'ZedExams'
                  const phone = u.subscriptionPhoneNumber || u.phoneNumber || u.phone || ''
                  const text = reminderText(u, planLabel)
                  return (
                    <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b theme-border py-3 text-sm last:border-b-0">
                      <span className="min-w-0 flex-1 basis-56">
                        <Link to={`/admin/users/${encodeURIComponent(u.id)}`} className="font-bold theme-text underline underline-offset-2">
                          {u.displayName || u.email || 'No name'}
                        </Link>
                        <span className="block theme-text-muted">
                          {planLabel}, ends {whenWords(daysUntilExpiry(u) ?? 0)} ({dayWords(u.subscriptionExpiry)})
                        </span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {customerWhatsAppUrl(phone, '').startsWith('https://wa.me/?') ? null : (
                          <a href={customerWhatsAppUrl(phone, text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border theme-border px-4 font-bold theme-text">WhatsApp</a>
                        )}
                        {u.email && (
                          <a href={`mailto:${u.email}?subject=${encodeURIComponent('Your ZedExams plan')}&body=${encodeURIComponent(text)}`} className="inline-flex min-h-[44px] items-center rounded-full border theme-border px-4 font-bold theme-text">Email</a>
                        )}
                      </span>
                    </li>
                  )
                })}
                <ShowMore {...more} />
              </ul>
            )}
    </Card>
  )
}

export default function PlanRemindersPanel() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [find, setFind] = useState('')
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    async function load() {
      try {
        const snap = seenOrThrow(await getDocs(query(
          collection(db, 'users'),
          orderBy('planEndingReminderLastAt', 'desc'),
          limit(200),
        )))
        if (cancelled) return
        setRows(flattenPlanReminderLog(snap.docs.map((d) => ({ id: d.id, data: d.data() }))))
      } catch (e) {
        console.error('plan reminders load:', e)
        if (!cancelled) setFailed(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [attempt])

  const counts = useMemo(() => countByStatus(rows), [rows])
  const matches = useMemo(() => {
    const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return rows.filter((r) => (filter === 'all' || r.status === filter)
      && words.every((w) => r.name.toLowerCase().includes(w)))
  }, [rows, filter, find])
  const { shown, more } = useShowMore(matches, 50, `${filter}|${find}`)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Payments"
        title="Plan reminders"
        description="Emails sent before a learner's or teacher's plan ends: 3 days before, 1 day before and on the day. They go out every day at 08:15."
      />

      <EndingSoon />

      <Card variant="flat" size="md">
        <h2 className="mb-3 text-base font-black theme-text">Emails already sent</h2>
        <label className="mb-3 block text-sm font-bold theme-text">
          Find a person
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} className="theme-input mt-1 min-h-[44px] w-full rounded-xl border theme-border px-3 text-base" />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-full border theme-border px-4 py-2 text-sm font-bold min-h-[44px] ${filter === f.id ? 'bg-emerald-700 text-white border-emerald-700' : 'theme-text'}`}
            >
              {f.label} {!loading && !failed && <span className="opacity-80">({counts[f.id]})</span>}
            </button>
          ))}
        </div>
      </Card>

      {failed ? (
        <ContentLoadError title="Could not load the reminders" message="Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
      <Card variant="flat" size="md" className="!p-0 overflow-hidden">
        <div className="hidden md:grid grid-cols-[1.1fr_1.4fr_1.2fr_1fr_1.3fr] gap-4 px-5 py-3 border-b theme-border text-[11px] font-black uppercase tracking-wider theme-text-muted">
          <span>When</span><span>Person</span><span>Reminder</span><span>Sent to</span><span>Result</span>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm theme-text-muted">
            {rows.length === 0 ? 'No plan reminder emails yet.' : 'Nobody matches.'}
          </p>
        ) : (
          shown.map((r) => (
            <div key={r.id} className="border-b theme-border last:border-b-0 px-5 py-3 grid grid-cols-1 md:grid-cols-[1.1fr_1.4fr_1.2fr_1fr_1.3fr] gap-1 md:gap-4 text-sm">
              <div className="theme-text-muted">{fmt(r.atMs)}</div>
              <div className="min-w-0">
                <Link to={`/admin/users/${encodeURIComponent(r.uid)}`} className="font-bold theme-text block break-words underline underline-offset-2">
                  {r.name}
                </Link>
                <span className="text-xs theme-text-muted">{r.audience === 'teacher' ? 'Teacher' : 'Learner'}</span>
              </div>
              <div className="theme-text">
                {r.stepLabel}
                <span className="block text-xs theme-text-muted">Plan ends {dayWords(`${r.planEnds}T12:00:00Z`)}</span>
              </div>
              <div className="theme-text">{sentTo(r)}</div>
              <div className={`font-bold ${RESULT_TONE[r.status] || 'theme-text'}`}>{resultLabel(r)}</div>
            </div>
          ))
        )}
        {more.left > 0 && <div className="p-3"><ShowMore {...more} /></div>}
      </Card>
      )}
    </div>
  )
}
