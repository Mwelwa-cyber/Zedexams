/**
 * Admin → Payments → Payment problems (/admin/payment-problems).
 *
 * Shows the payment problems that paymentIncidentWatch has spotted (see
 * functions/incidents/): when several people's payments fail in a short time
 * for reasons that look like our side's or the payment company's, it opens
 * ONE problem in `opsIncidents`, records who was hit under
 * `opsIncidents/{id}/affected`, and alerts the ops address once.
 *
 * On an open problem an admin can press:
 *   • "It's fixed: draft sorry emails" — closes it, and Posta drafts one
 *     "sorry, payments are fixed now" email per person into Email drafts.
 *     Each waits there for Approve; Auto never sends this kind. Anyone who
 *     has paid successfully since is left out.
 *   • "Not a real problem" — closes it with no emails.
 * Both go through the manageOpsIncidents callable; clients never write
 * opsIncidents (firestore.rules).
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../../../firebase/config'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { settleBlind } from '../../../shared/utils/liveList'
import { plainReason } from '../lib/paymentWords'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

const functions = getFunctions(app, 'us-central1')
const manageOpsIncidents = httpsCallable(functions, 'manageOpsIncidents', { timeout: 300_000 })

const STATUS_META = {
  open: { label: 'Happening now', tone: 'bg-red-50 text-red-700' },
  fixed: { label: 'Fixed', tone: 'bg-emerald-50 text-emerald-700' },
  dismissed: { label: 'Not a real problem', tone: 'bg-slate-100 text-slate-700' },
}

const EMAIL_STATUS = {
  drafted: 'Email drafted',
  'already-drafted': 'Email drafted',
  'paid-since': 'Paid since, no email',
  skipped: 'No email',
  failed: 'Draft failed',
}

const EMAIL_SKIP_REASON = {
  'opted-out': 'they turned off payment emails',
  'parent-opted-out': 'the parent turned off these emails',
  'no-parent-email': 'under 18 with no parent email',
  'minor-without-guardian-consent': 'under 18 without a parent’s consent',
  'no-email': 'no email address',
  'no-profile': 'account deleted',
  suspended: 'account suspended',
}

function toMs(v) {
  if (!v) return null
  if (typeof v.toMillis === 'function') return v.toMillis()
  const t = new Date(v).getTime()
  return Number.isFinite(t) ? t : null
}

function fmt(v) {
  const ms = toMs(v)
  if (!ms) return '—'
  return new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

/** The same plain reason said twice in different codes is one line. */
export function reasonCounts(topReasons) {
  const counts = new Map()
  for (const r of topReasons || []) counts.set(plainReason(r.reason), (counts.get(plainReason(r.reason)) || 0) + (Number(r.count) || 0))
  return [...counts].sort((a, b) => b[1] - a[1])
}

/** "1 person, 3 failed payments" */
function sizeWords(i) {
  const people = i.affectedCount || 0
  const failed = i.failureCount || 0
  return `${people} ${people === 1 ? 'person' : 'people'}, ${failed} failed ${failed === 1 ? 'payment' : 'payments'}`
}

export function emailLine(row) {
  const e = row && row.email
  if (!e || !e.status) return ''
  const base = EMAIL_STATUS[e.status] || e.status
  if (e.status === 'skipped' && e.reason) return `${base}: ${EMAIL_SKIP_REASON[e.reason] || e.reason}`
  return base
}

export function summaryLine(s) {
  if (!s) return ''
  const drafted = (s.drafted || 0) + (s.alreadyDrafted || 0)
  const parts = [`${drafted} sorry ${drafted === 1 ? 'email' : 'emails'} drafted`]
  if (s.paidSince) parts.push(`${s.paidSince} already paid since`)
  if (s.skipped) parts.push(`${s.skipped} could not be emailed`)
  if (s.failed) parts.push(`${s.failed} ${s.failed === 1 ? 'draft' : 'drafts'} failed`)
  return parts.join(', ') + '.'
}

export default function PaymentProblemsPanel() {
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [affected, setAffected] = useState(null)
  const [peopleFailed, setPeopleFailed] = useState(false)
  const [peopleAttempt, setPeopleAttempt] = useState(0)
  const [names, setNames] = useState({})
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const toast = useToast()

  useEffect(() => {
    setFailed(false)
    setLoading(true)
    const q = query(collection(db, 'opsIncidents'), orderBy('openedAt', 'desc'), limit(20))
    const list = settleBlind((snap) => {
      setIncidents(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setFailed(false)
      setLoading(false)
    }, () => { setFailed(true); setLoading(false) })
    const stop = onSnapshot(q, { includeMetadataChanges: true }, list.next, (e) => {
      console.error('payment problems load:', e)
      list.stop()
      setFailed(true)
      setLoading(false)
    })
    return () => { list.stop(); stop() }
  }, [attempt])

  const selected = useMemo(
    () => incidents.find((i) => i.id === selectedId) || incidents[0] || null,
    [incidents, selectedId],
  )

  const selectedKey = selected?.id || ''
  useEffect(() => {
    setAffected(null)
    setPeopleFailed(false)
    if (!selectedKey) return undefined
    const q = query(collection(db, 'opsIncidents', selectedKey, 'affected'), limit(500))
    const list = settleBlind((snap) => {
      setPeopleFailed(false)
      setAffected(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
        .sort((x, y) => (toMs(y.lastFailedAt) || 0) - (toMs(x.lastFailedAt) || 0)))
    }, () => setPeopleFailed(true))
    const stop = onSnapshot(q, { includeMetadataChanges: true }, list.next, (e) => {
      console.error('payment problem people load:', e)
      list.stop()
      setPeopleFailed(true)
    })
    return () => { list.stop(); stop() }
  }, [selectedKey, peopleAttempt])

  const { shown, more } = useShowMore(affected || [], 50, selectedKey)

  // Names for the people shown (users are admin-readable). Best effort.
  const unnamed = shown.map((a) => a.uid).filter((uid) => !(uid in names)).join(' ')
  useEffect(() => {
    if (!unnamed) return undefined
    let cancelled = false
    const missing = unnamed.split(' ')
    Promise.all(missing.map(async (uid) => {
      try {
        const s = await getDoc(doc(db, 'users', uid))
        const u = s.exists() ? s.data() : {}
        return [uid, { name: s.exists() ? u.displayName || u.name || u.email || 'No name' : 'Deleted account', email: u.email || '' }]
      } catch {
        return [uid, { name: 'Open this account', email: '' }]
      }
    })).then((pairs) => {
      if (!cancelled) setNames((prev) => ({ ...prev, ...Object.fromEntries(pairs) }))
      return null
    }).catch(() => {})
    return () => { cancelled = true }
  }, [unnamed])

  async function run(op) {
    if (!selected) return
    setBusy(op)
    try {
      const res = await manageOpsIncidents({ op, id: selected.id })
      const out = res && res.data ? res.data : {}
      if (op === 'dismiss') toast.success('Closed as not a real problem. No emails were drafted.')
      else toast.success(`Done. ${summaryLine(out.emails)} Each one waits in Email drafts for you to approve.`)
    } catch (e) {
      toast.error(serverMessage(e) || 'That did not work. Try again.')
    } finally {
      setBusy(null)
      setConfirm(null)
    }
  }

  const meta = selected ? (STATUS_META[selected.status] || STATUS_META.open) : null

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Payments"
        title="Payment problems"
        description="When several people cannot pay in a short time and it does not look like their own fault, it shows here and you get one email. When payments work again, press It's fixed: a sorry email is written for each person, and none is sent until you approve it."
      />

      {loading ? (
        <Card variant="flat" size="md"><p className="text-sm theme-text-muted">Loading…</p></Card>
      ) : failed && incidents.length === 0 ? (
        <ContentLoadError title="Could not load the payment problems" message="Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />
      ) : incidents.length === 0 ? (
        <Card variant="flat" size="md">
          <p className="text-sm theme-text">No payment problems so far. Payments are checked every 15 minutes.</p>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
          <Card variant="flat" size="md" className="!p-0 overflow-hidden" aria-label="Problems">
            {incidents.map((i) => {
              const m = STATUS_META[i.status] || STATUS_META.open
              const isSel = selected && selected.id === i.id
              return (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => { setSelectedId(i.id); setConfirm(null) }}
                  aria-pressed={isSel}
                  className={`w-full text-left px-4 py-3 border-b theme-border last:border-b-0 min-h-[44px] ${isSel ? 'bg-emerald-50' : ''}`}
                >
                  <span className="block font-bold theme-text text-sm">{fmt(i.openedAt)}</span>
                  <span className={`inline-block mt-1 text-xs font-bold px-2 py-0.5 rounded-full ${m.tone}`}>{m.label}</span>
                  <span className="block text-xs theme-text-muted mt-1">
                    {sizeWords(i)}
                  </span>
                </button>
              )
            })}
          </Card>

          {selected && (
            <div className="space-y-4">
              <Card variant="flat" size="md">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <p className="font-black theme-text">Started {fmt(selected.openedAt)}</p>
                    <p className="text-sm theme-text-muted">
                      Last failure seen {fmt(selected.lastSeenAt)}. {sizeWords(selected)}.
                    </p>
                    {selected.rule === 'nothing-went-through' && (
                      <p className="text-sm theme-text-muted">Opened because no payment at all went through, even though some reasons looked like the payer's.</p>
                    )}
                  </div>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${meta.tone}`}>{meta.label}</span>
                </div>

                {Array.isArray(selected.topReasons) && selected.topReasons.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-black uppercase tracking-wider theme-text-muted">Most common reasons</p>
                    <ul className="text-sm theme-text list-disc pl-5">
                      {reasonCounts(selected.topReasons).map(([reason, count]) => <li key={reason}>{reason} ({count})</li>)}
                    </ul>
                  </div>
                )}

                {selected.status !== 'open' && (
                  <p className="mt-3 text-sm theme-text">
                    Closed {fmt(selected.closedAt)}.{' '}
                    {selected.status === 'fixed' && summaryLine(selected.emailSummary)}
                    {selected.status === 'fixed' && (
                      <> <Link to="/admin/email-drafts" className="font-bold underline">Open Email drafts</Link></>
                    )}
                  </p>
                )}

                {selected.status === 'open' && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => setConfirm('markFixed')}
                      className="rounded-full bg-emerald-700 text-white px-4 py-2 text-sm font-bold min-h-[44px] disabled:opacity-60"
                    >
                      It's fixed: write sorry emails
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => setConfirm('dismiss')}
                      className="rounded-full border theme-border px-4 py-2 text-sm font-bold theme-text min-h-[44px] disabled:opacity-60"
                    >
                      Not a real problem
                    </button>
                  </div>
                )}

                {selected.status === 'fixed' && selected.emailSummary && selected.emailSummary.failed > 0 && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => run('redraft')}
                    className="mt-3 rounded-full border theme-border px-4 py-2 text-sm font-bold theme-text min-h-[44px] disabled:opacity-60"
                  >
                    {busy === 'redraft' ? 'Drafting…' : 'Try the failed drafts again'}
                  </button>
                )}

                <ConfirmDialog
                  open={Boolean(confirm) && selected.status === 'open'}
                  title={confirm === 'dismiss' ? 'Close it with no emails?' : 'Are payments working again?'}
                  message={confirm === 'dismiss'
                    ? 'This problem is closed as not a real problem. Nobody is emailed.'
                    : `This problem is closed, and a sorry email is written for each of the ${selected.affectedCount || 0} people. Nothing is sent until you approve each email in Email drafts. People who have paid since are left out.`}
                  confirmLabel={confirm === 'dismiss' ? 'Close it' : "Yes, it's fixed"}
                  cancelLabel="Go back"
                  variant="primary"
                  loading={Boolean(busy)}
                  onConfirm={() => run(confirm)}
                  onCancel={() => setConfirm(null)}
                />
              </Card>

              <Card variant="flat" size="md" className="!p-0 overflow-hidden">
                <div className="hidden md:grid grid-cols-[1.4fr_1.1fr_1.4fr_1.2fr] gap-4 px-5 py-3 border-b theme-border text-[11px] font-black uppercase tracking-wider theme-text-muted">
                  <span>Person</span><span>Last failed</span><span>Reason</span><span>Email</span>
                </div>
                {peopleFailed && !affected?.length ? (
                  <ContentLoadError className="m-4" title="Could not load the people" message="Check your connection and try again." onRetry={() => setPeopleAttempt((n) => n + 1)} />
                ) : !affected ? (
                  <p className="px-5 py-8 text-center text-sm theme-text-muted">Loading the people…</p>
                ) : affected.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm theme-text-muted">No people recorded yet.</p>
                ) : shown.map((a) => (
                  <div key={a.uid} className="border-b theme-border last:border-b-0 px-5 py-3 grid grid-cols-1 md:grid-cols-[1.4fr_1.1fr_1.4fr_1.2fr] gap-1 md:gap-4 text-sm">
                    <div className="min-w-0">
                      <Link to={`/admin/users/${encodeURIComponent(a.uid)}`} className="block break-words font-bold theme-text underline underline-offset-2">
                        {names[a.uid]?.name || '…'}
                      </Link>
                      <span className="text-xs theme-text-muted">
                        {a.planName || 'Plan not recorded'}{Array.isArray(a.paymentIds) && a.paymentIds.length > 1 ? `, ${a.paymentIds.length} tries` : ''}
                      </span>
                      {names[a.uid]?.email && (
                        <Link to={`/admin/payments?q=${encodeURIComponent(names[a.uid].email)}`} className="mt-1 flex min-h-[44px] w-fit items-center font-bold theme-accent-text underline underline-offset-2 md:min-h-0">
                          See their payments
                        </Link>
                      )}
                    </div>
                    <div className="theme-text-muted">{fmt(a.lastFailedAt)}</div>
                    <div className="theme-text break-words">
                      {plainReason(a.reason)}
                      {a.cause === 'unclear' && <span className="block text-xs text-amber-700">This looks like the payer&rsquo;s own reason. It is counted because no payment at all was going through.</span>}
                    </div>
                    <div className="theme-text">{emailLine(a) || <span className="hidden md:inline">—</span>}</div>
                  </div>
                ))}
                {more.left > 0 && <div className="p-3"><ShowMore {...more} /></div>}
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
