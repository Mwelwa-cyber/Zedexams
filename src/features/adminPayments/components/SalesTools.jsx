import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import Skeleton from '../../../shared/components/Skeleton'
import { useToast } from '../../../shared/components/Toast'
import { useFirestore } from '../../../hooks/useFirestore'
import { getConfirmedPaymentsBetween } from '../../../hooks/firestore/adminData'
import { sendExpiryReminders } from '../lib/whatsapp'
import { arrivedZMW, isFreeGrant, keptZMW } from '../../../shared/utils/paymentMoney'
import { kwacha, monthChoices, monthRange, notMessaged, planName, salesCsv } from '../lib/paymentWords'
import RevenueTrendCard from './RevenueTrendCard'
import { StatusPill, fmtDate } from './PaymentCard'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

const CARD = 'theme-card theme-border rounded-2xl border shadow-sm'
// The reads on this page say so when they fail, rather than returning "none".
const STRICT_READ = { throwOnError: true }

function Tile({ value, label }) {
  return (
    <div className={`${CARD} p-3 text-center sm:p-4`}>
      <div className="text-xl font-black theme-text sm:text-2xl">{value ?? '—'}</div>
      <div className="mt-1 text-xs font-bold theme-text-muted">{label}</div>
    </div>
  )
}

/** Today's figures. `version` changes after a grant so they are read again. */
export function SalesToday({ version }) {
  const { getTodayPaymentStats, getActivePremiumCount } = useFirestore()
  const [stats, setStats] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setFailed(false)
    Promise.all([getTodayPaymentStats(STRICT_READ), getActivePremiumCount(STRICT_READ)])
      .then(([today, withPlan]) => { if (!cancelled) setStats({ ...today, withPlan }) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [getTodayPaymentStats, getActivePremiumCount, version, attempt])

  return (
    <div className="space-y-3">
      <RevenueTrendCard key={version} />
      <div className="grid grid-cols-3 gap-3">
        <Tile value={stats && kwacha(stats.revenue)} label="Money today" />
        <Tile value={stats?.activations} label="Plans started today" />
        <Tile value={stats?.withPlan} label="People with a plan now" />
      </div>
      {failed && (
        <p role="alert" className="flex flex-wrap items-center gap-3 text-sm font-bold text-red-700">
          Could not load today&rsquo;s figures.
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-[44px] underline underline-offset-2">Try again</button>
        </p>
      )}
    </div>
  )
}

/** Download every sale of one month, on the Zambian calendar. */
function MonthExport() {
  const toast = useToast()
  const [months] = useState(() => monthChoices())
  const [month, setMonth] = useState(months[0].id)
  const [busy, setBusy] = useState(false)

  async function download() {
    setBusy(true)
    const { label } = months.find((m) => m.id === month)
    try {
      const { from, to } = monthRange(month)
      const rows = await getConfirmedPaymentsBetween(from, to)
      if (!rows.length) toast.info(`There are no sales in ${label}.`)
      else {
        rows.sort((a, b) => (a.confirmedAt?.toMillis?.() ?? 0) - (b.confirmedAt?.toMillis?.() ?? 0))
        // The mark at the start tells Excel the file is UTF-8, so names keep their accents.
        const url = URL.createObjectURL(new Blob([`\uFEFF${salesCsv(rows)}`], { type: 'text/csv;charset=utf-8' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `zedexams-sales-${month}.csv`
        document.body.appendChild(a); a.click(); a.remove()
        URL.revokeObjectURL(url)
        const total = rows.reduce((sum, p) => sum + keptZMW(p), 0)
        toast.success(`${label}: ${rows.length} ${rows.length === 1 ? 'sale' : 'sales'}, ${kwacha(total)}. The file is in your downloads.`)
      }
    } catch {
      toast.error(`Could not load the sales of ${label}. Nothing was downloaded.`)
    }
    setBusy(false)
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm font-bold theme-text">
        Sales for a month
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="theme-input mt-1 block min-h-[44px] rounded-xl border theme-border px-3 text-base">
          {months.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <Button variant="secondary" className="!min-h-[44px]" loading={busy} onClick={download}>Download</Button>
    </div>
  )
}

/** The WhatsApp reminder run, and who it did not reach. */
function Reminders() {
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  async function send() {
    setBusy(true)
    try {
      const res = await sendExpiryReminders()
      if (res.status === 'skipped') toast.error('WhatsApp is not set up on ZedExams yet, so nobody was messaged.')
      else setResult({ sent: res.sent || 0, missed: notMessaged(res.results) })
    } catch (err) {
      toast.error(serverMessage(err) || 'Could not send the reminders. Try again.')
    }
    setBusy(false)
    setAsking(false)
  }

  return (
    <div>
      <p className="text-sm font-bold theme-text">Remind people on WhatsApp to renew</p>
      <p className="text-sm theme-text-muted">For plans that end in the next 3 days or ended in the last 14.</p>
      <Button variant="secondary" className="mt-2 !min-h-[44px]" loading={busy} onClick={() => setAsking(true)}>Send reminders</Button>
      {result && (
        <div role="status" className="mt-3 rounded-xl border theme-border p-3 text-sm">
          <p className="font-bold theme-text">
            {result.sent === 1 ? '1 person was messaged.' : `${result.sent} people were messaged.`}
            {result.missed.length > 0 && ` ${result.missed.length} ${result.missed.length === 1 ? 'was' : 'were'} not:`}
          </p>
          {result.missed.length > 0 && (
            <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
              {result.missed.map((m) => (
                <li key={m.uid}>
                  <Link to={`/admin/users/${encodeURIComponent(m.uid)}`} className="font-bold theme-text underline underline-offset-2">{m.name}</Link>
                  <span className="block theme-text-muted">{m.why}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ConfirmDialog
        open={asking}
        title="Send WhatsApp reminders?"
        message="Everyone whose plan ends in the next 3 days, or ended in the last 14, gets one message with the name of their plan and a link to renew it. Nobody gets two within 20 hours."
        confirmLabel="Send reminders"
        cancelLabel="Go back"
        variant="primary"
        loading={busy}
        onConfirm={send}
        onCancel={() => setAsking(false)}
      />
    </div>
  )
}

export function RecentPlans({ version }) {
  const { getRecentConfirmedPayments } = useFirestore()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const request = ++requestRef.current
    setFailed(false)
    try {
      const next = await getRecentConfirmedPayments(10, STRICT_READ)
      if (request === requestRef.current) setRows(next)
    } catch {
      if (request === requestRef.current) setFailed(true)
    }
  }, [getRecentConfirmedPayments])
  useEffect(() => { load(); return () => { requestRef.current += 1 } }, [load, version])

  return (
    <section className={`${CARD} space-y-4 p-4 sm:p-5`} aria-label="Plans started lately">
      <h2 className="text-base font-black theme-text">Plans started lately</h2>
      {failed ? <ContentLoadError title="Could not load these" message="Check your connection and try again." onRetry={load} />
        : !rows ? <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} height={40} />)}</div>
          : rows.length === 0 ? <p className="py-4 text-center text-sm theme-text-muted">No plans yet.</p>
            : (
              <ul>
                {rows.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b theme-border py-2 text-sm last:border-b-0">
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block break-words font-bold theme-text">{p.displayName || p.email || 'No name'}</span>
                      <span className="block theme-text-muted">{planName(p)}{isFreeGrant(p) ? '' : ` · ${kwacha(arrivedZMW(p))}`} · {fmtDate(p.confirmedAt)}</span>
                    </span>
                    <StatusPill payment={p} />
                  </li>
                ))}
              </ul>
            )}
      <div className="grid gap-5 border-t theme-border pt-4 md:grid-cols-2">
        <MonthExport />
        <Reminders />
      </div>
    </section>
  )
}
