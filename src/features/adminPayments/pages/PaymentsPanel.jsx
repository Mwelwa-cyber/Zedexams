import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import PageHeader from '../../../shared/components/PageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import { useFirestore } from '../../../hooks/useFirestore'
import GrantAccessForm from '../components/GrantAccessForm'
import PaymentCard from '../components/PaymentCard'
import PaymentsList from '../components/PaymentsList'
import { RecentPlans, SalesToday } from '../components/SalesTools'

const STRICT_READ = { throwOnError: true }
const isOpen = (p) => p.status === 'pending' || p.status === 'amount_mismatch'

/**
 * /admin/payments. The view, the search and the person a grant is for live in
 * the address, so Back and a refresh return to the same place:
 *   ?tab=waiting|grant|all   ?q=   ?status=   ?for=<uid> (opens the grant form)
 */
export default function PaymentsPanel() {
  const { getPendingPayments, getAllPayments } = useFirestore()
  const [params, setParams] = useSearchParams()
  const [waiting, setWaiting] = useState(null)
  const [waitingFailed, setWaitingFailed] = useState(false)
  const [all, setAll] = useState(null)
  const [allFailed, setAllFailed] = useState(false)
  const [version, setVersion] = useState(0)

  const forUid = params.get('for') || ''
  const q = params.get('q') || ''
  const status = params.get('status') || 'all'
  const waitingCount = (waiting || []).filter(isOpen).length

  // With no view asked for: the waiting list if anything waits (or if we could
  // not tell), else the form. Decided once, so the page does not jump away
  // when the last waiting payment is dealt with.
  const asked = params.get('tab')
  const [opened, setOpened] = useState('')
  let tab = ['waiting', 'grant', 'all'].includes(asked) ? asked : ''
  if (!tab && forUid) tab = 'grant'
  if (!tab && (q || params.get('status'))) tab = 'all'
  if (!tab) tab = opened

  const put = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    }, { replace: true })
  }, [setParams])
  const onFilter = useCallback((changes) => put({
    tab: 'all',
    ...('q' in changes ? { q: changes.q.trim() } : {}),
    ...('status' in changes ? { status: changes.status === 'all' ? '' : changes.status } : {}),
  }), [put])
  const clearFor = useCallback(() => put({ for: '', tab: 'grant' }), [put])

  const waitingRequest = useRef(0)
  const loadWaiting = useCallback(async () => {
    const request = ++waitingRequest.current
    setWaitingFailed(false)
    try {
      const rows = await getPendingPayments(undefined, STRICT_READ)
      if (request !== waitingRequest.current) return
      setWaiting(rows)
      setOpened((o) => o || (rows.length ? 'waiting' : 'grant'))
    } catch {
      if (request !== waitingRequest.current) return
      setWaitingFailed(true)
      setOpened((o) => o || 'waiting')
    }
  }, [getPendingPayments])
  useEffect(() => { loadWaiting(); return () => { waitingRequest.current += 1 } }, [loadWaiting])

  const allRequest = useRef(0)
  const loadAll = useCallback(async () => {
    const request = ++allRequest.current
    setAllFailed(false)
    try {
      const rows = await getAllPayments(undefined, STRICT_READ)
      if (request === allRequest.current) setAll(rows)
    } catch {
      if (request === allRequest.current) setAllFailed(true)
    }
  }, [getAllPayments])
  useEffect(() => {
    if (tab !== 'all') return undefined
    loadAll()
    return () => { allRequest.current += 1 }
  }, [tab, loadAll])

  /** One payment is different now: both lists keep it where it is. */
  function patchPayment(id, fields) {
    const patch = (rows) => rows && rows.map((p) => (p.id === id ? { ...p, ...fields } : p))
    setWaiting(patch)
    setAll(patch)
    setVersion((v) => v + 1)
  }

  const tabs = [
    ['waiting', waitingCount ? `Waiting (${waitingCount})` : 'Waiting'],
    ['grant', 'Give access'],
    ['all', 'All payments'],
  ]

  return (
    <div className="space-y-5">
      <SeoHelmet title="Payments" />
      <PageHeader
        eyebrow="Payments"
        title="Payments"
        description={(
          <>
            Mobile money payments turn on by themselves. Check the ones that are waiting, or give somebody a plan by
            hand. To change a person&rsquo;s role, open them in{' '}
            <Link to="/admin/users" className="font-bold underline underline-offset-2">All users</Link>.
          </>
        )}
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Payment views">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => put({ tab: id, for: '', ...(id === 'all' ? {} : { q: '', status: '' }) })}
            className={`min-h-[44px] rounded-full border px-4 text-sm font-bold ${tab === id ? 'border-emerald-700 bg-emerald-700 text-white' : 'theme-border theme-text'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {!tab && <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} height={90} />)}</div>}

      {tab === 'waiting' && (
        waitingFailed ? <ContentLoadError title="Could not load the waiting payments" message="Check your connection and try again." onRetry={loadWaiting} />
          : !waiting ? <div className="space-y-3">{[1, 2].map((i) => <Skeleton key={i} height={120} />)}</div>
            : waiting.length === 0 ? (
              <div className="theme-card theme-border rounded-2xl border p-8 text-center">
                <p className="font-bold theme-text">No payments are waiting.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm theme-text-muted">
                  A payment waits when the person has not approved it on their phone yet, or when the wrong amount arrived.
                </p>
                {waiting.map((p) => <PaymentCard key={p.id} payment={p} onChanged={patchPayment} />)}
              </div>
            )
      )}

      {tab === 'grant' && (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          <GrantAccessForm forUid={forUid} onClearFor={clearFor} onChanged={() => setVersion((v) => v + 1)} />
          <SalesToday version={version} />
          <div className="lg:col-span-2"><RecentPlans version={version} /></div>
        </div>
      )}

      {tab === 'all' && (
        allFailed ? <ContentLoadError title="Could not load the payments" message="Check your connection and try again." onRetry={loadAll} />
          : !all ? <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} height={90} />)}</div>
            : <PaymentsList rows={all} setRows={setAll} q={q} status={status} onFilter={onFilter} onChanged={patchPayment} />
      )}
    </div>
  )
}
