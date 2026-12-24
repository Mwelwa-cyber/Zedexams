import { useEffect, useState } from 'react'
import Button from '../../../shared/components/Button'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { getOlderPayments, getPaymentsByEmail } from '../../../hooks/firestore/adminData'
import { STATUS_CHIPS, filterPayments } from '../lib/paymentWords'
import PaymentCard from './PaymentCard'

export const PAGE = 200
const isEmail = (q) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q)
const byNewest = (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
const merge = (...lists) => [...new Map(lists.flat().map((p) => [p.id, p])).values()].sort(byNewest)

/**
 * Every payment, newest first, with search and status chips. The search looks
 * at what is loaded; a whole email address also asks the server, because that
 * person's payment may be older than the newest 200.
 */
export default function PaymentsList({ rows, setRows, q, status, onFilter, onChanged }) {
  // The box keeps every keystroke; the address follows a moment later.
  const [typed, setTyped] = useState(q)
  useEffect(() => { setTyped(q) }, [q])
  useEffect(() => {
    if (typed === q) return undefined
    const t = setTimeout(() => onFilter({ q: typed }), 300)
    return () => clearTimeout(t)
  }, [typed, q, onFilter])

  // How many rows, from the top, are the unbroken newest-first run.
  const [lastRun, setLastRun] = useState(Math.min(rows.length, PAGE))
  const [allLoaded, setAllLoaded] = useState(rows.length < PAGE)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderFailed, setOlderFailed] = useState(false)
  const [person, setPerson] = useState('') // '' | 'looking' | 'failed'

  const email = q.trim().toLowerCase()
  useEffect(() => {
    if (!isEmail(email) || allLoaded) { setPerson(''); return undefined }
    let cancelled = false
    setPerson('looking')
    getPaymentsByEmail(email)
      .then((found) => { if (!cancelled) { setRows((prev) => merge(prev || [], found)); setPerson('') } })
      .catch(() => { if (!cancelled) setPerson('failed') })
    return () => { cancelled = true }
  }, [email, allLoaded, setRows])

  async function loadOlder() {
    setLoadingOlder(true)
    setOlderFailed(false)
    try {
      // From the end of that run, not from an older row a search brought in.
      const next = await getOlderPayments(rows[Math.min(lastRun, rows.length) - 1], PAGE)
      setRows((prev) => merge(prev, next))
      setLastRun((n) => n + next.length)
      if (next.length < PAGE) setAllLoaded(true)
    } catch { setOlderFailed(true) }
    setLoadingOlder(false)
  }

  const matches = filterPayments(rows, { q, status })
  const { shown, more } = useShowMore(matches, 30, `${q}|${status}`)

  return (
    <div className="space-y-3">
      <label className="block text-sm font-bold theme-text">
        Find a payment
        <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, email, phone or reference" className="theme-input mt-1 min-h-[44px] w-full rounded-xl border theme-border px-3 text-base" />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {STATUS_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            aria-pressed={status === chip.id}
            onClick={() => onFilter({ status: chip.id })}
            className={`min-h-[44px] rounded-full border px-4 text-sm font-bold ${status === chip.id ? 'border-emerald-700 bg-emerald-700 text-white' : 'theme-border theme-text'}`}
          >
            {chip.label}
          </button>
        ))}
      </div>
      <p className="text-sm theme-text-muted" role="status">
        {matches.length} {matches.length === 1 ? 'payment' : 'payments'}
        {allLoaded ? '.' : `, from the newest ${Math.min(lastRun, rows.length)}.`}
        {person === 'looking' && ' Looking for older ones from this email…'}
        {person === 'failed' && ' Could not look for older ones from this email.'}
      </p>

      {shown.map((p) => <PaymentCard key={p.id} payment={p} onChanged={onChanged} />)}
      <ShowMore {...more} />
      {matches.length === 0 && person !== 'looking' && (
        <p className="theme-card theme-border rounded-2xl border p-6 text-center text-sm theme-text-muted">
          No payment matches{allLoaded ? '.' : ' in the ones loaded so far.'}
        </p>
      )}
      {!allLoaded && more.left === 0 && (
        <div className="text-center">
          <Button variant="secondary" className="!min-h-[44px]" loading={loadingOlder} onClick={loadOlder}>Load older payments</Button>
          {olderFailed && <p role="alert" className="mt-2 text-sm font-bold text-red-700">Could not load older payments. Try again.</p>}
        </div>
      )}
    </div>
  )
}
