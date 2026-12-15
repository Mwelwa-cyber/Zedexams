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

function errMessage(e) {
  return (e && e.message) || 'Something went wrong. Try again.'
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
  const parts = [`${(s.drafted || 0) + (s.alreadyDrafted || 0)} sorry emails drafted`]
  if (s.paidSince) parts.push(`${s.paidSince} already paid since`)
  if (s.skipped) parts.push(`${s.skipped} could not be emailed`)
  if (s.failed) parts.push(`${s.failed} drafts failed`)
  return parts.join(', ') + '.'
}

export default function PaymentProblemsPanel() {
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [affected, setAffected] = useState([])
  const [names, setNames] = useState({})
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    const q = query(collection(db, 'opsIncidents'), orderBy('openedAt', 'desc'), limit(20))
    return onSnapshot(q, (snap) => {
      setIncidents(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setError(null)
      setLoading(false)
    }, (e) => {
      console.error('payment problems load:', e)
      setError('Could not load payment problems. Try again in a moment.')
      setLoading(false)
    })
  }, [])

  const selected = useMemo(
    () => incidents.find((i) => i.id === selectedId) || incidents[0] || null,
    [incidents, selectedId],
  )

  useEffect(() => {
    if (!selected) { setAffected([]); return undefined }
    const q = query(collection(db, 'opsIncidents', selected.id, 'affected'), limit(500))
    return onSnapshot(q, (snap) => {
      setAffected(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
        .sort((a, b) => (toMs(b.lastFailedAt) || 0) - (toMs(a.lastFailedAt) || 0)))
    }, (e) => console.error('payment problem people load:', e))
  }, [selected])

  // Names for the people shown (users are admin-readable). Best effort.
  useEffect(() => {
    let cancelled = false
    const missing = affected.map((a) => a.uid).filter((uid) => !(uid in names)).slice(0, 100)
    if (!missing.length) return undefined
    Promise.all(missing.map(async (uid) => {
      try {
        const s = await getDoc(doc(db, 'users', uid))
        const u = s.exists() ? s.data() : {}
        return [uid, u.displayName || u.name || u.email || uid]
      } catch {
        return [uid, uid]
      }
    })).then((pairs) => {
      if (!cancelled) setNames((prev) => ({ ...prev, ...Object.fromEntries(pairs) }))
      return null
    }).catch(() => {})
    return () => { cancelled = true }
  }, [affected, names])

  async function run(op) {
    if (!selected) return
    setBusy(op)
    setMessage(null)
    try {
      const res = await manageOpsIncidents({ op, id: selected.id })
      const out = res && res.data ? res.data : {}
      if (op === 'dismiss') setMessage('Closed as not a real problem. No emails were drafted.')
      else setMessage(`Done. ${summaryLine(out.emails)} Each one waits in Email drafts for your Approve.`)
    } catch (e) {
      setMessage(errMessage(e))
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
        description="When several people's payments fail in a short time for reasons that look like ours or the payment company's, ZedExams opens a problem here and emails you once. When it's fixed, press It's fixed and a sorry email is drafted for each person. Every one waits in Email drafts for your Approve."
      />

      {error && (
        <Card variant="flat" size="md" className="border-amber-200 bg-amber-50">
          <p className="text-sm font-bold text-amber-700">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card variant="flat" size="md"><p className="text-sm theme-text-muted">Loading…</p></Card>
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
                  onClick={() => { setSelectedId(i.id); setMessage(null); setConfirm(null) }}
                  aria-pressed={isSel}
                  className={`w-full text-left px-4 py-3 border-b theme-border last:border-b-0 min-h-[44px] ${isSel ? 'bg-emerald-50' : ''}`}
                >
                  <span className="block font-bold theme-text text-sm">{fmt(i.openedAt)}</span>
                  <span className={`inline-block mt-1 text-xs font-bold px-2 py-0.5 rounded-full ${m.tone}`}>{m.label}</span>
                  <span className="block text-xs theme-text-muted mt-1">
                    {i.affectedCount || 0} people, {i.failureCount || 0} failed payments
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
                      Last failure seen {fmt(selected.lastSeenAt)}. {selected.affectedCount || 0} people, {selected.failureCount || 0} failed payments.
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
                      {selected.topReasons.map((r) => <li key={r.reason}>{r.reason} ({r.count})</li>)}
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
                      className="rounded-full bg-emerald-600 text-white px-4 py-2 text-sm font-bold min-h-[44px] disabled:opacity-60"
                    >
                      It's fixed: draft sorry emails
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

                {confirm && selected.status === 'open' && (
                  <div role="alertdialog" aria-label="Confirm" className="mt-4 rounded-xl border theme-border p-3 space-y-2">
                    <p className="text-sm theme-text">
                      {confirm === 'markFixed'
                        ? `Close this problem and draft a sorry email for each of the ${selected.affectedCount || 0} people? Nothing is sent until you approve each email in Email drafts. People who have paid since are left out.`
                        : 'Close this problem with no emails?'}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => run(confirm)}
                        className="rounded-full bg-emerald-600 text-white px-4 py-2 text-sm font-bold min-h-[44px] disabled:opacity-60"
                      >
                        {busy ? 'Working…' : 'Yes'}
                      </button>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => setConfirm(null)}
                        className="rounded-full border theme-border px-4 py-2 text-sm font-bold theme-text min-h-[44px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {message && <p role="status" className="mt-3 text-sm font-bold theme-text">{message}</p>}
              </Card>

              <Card variant="flat" size="md" className="!p-0 overflow-hidden">
                <div className="hidden md:grid grid-cols-[1.4fr_1.1fr_1.4fr_1.2fr] gap-4 px-5 py-3 border-b theme-border text-[11px] font-black uppercase tracking-wider theme-text-muted">
                  <span>Person</span><span>Last failed</span><span>Reason</span><span>Email</span>
                </div>
                {affected.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm theme-text-muted">No people recorded yet.</p>
                ) : affected.map((a) => (
                  <div key={a.uid} className="border-b theme-border last:border-b-0 px-5 py-3 grid grid-cols-1 md:grid-cols-[1.4fr_1.1fr_1.4fr_1.2fr] gap-1 md:gap-4 text-sm">
                    <div className="min-w-0">
                      <Link to={`/admin/users/${encodeURIComponent(a.uid)}`} className="font-bold theme-text underline-offset-2 hover:underline truncate block">
                        {names[a.uid] || a.uid}
                      </Link>
                      <span className="text-xs theme-text-muted">
                        {a.planName || 'Plan not recorded'}{Array.isArray(a.paymentIds) && a.paymentIds.length > 1 ? `, ${a.paymentIds.length} tries` : ''}
                      </span>
                    </div>
                    <div className="theme-text-muted">{fmt(a.lastFailedAt)}</div>
                    <div className="theme-text break-words">
                      {a.reason || 'No reason given'}
                      {a.cause === 'unclear' && <span className="block text-xs text-amber-700">Reason looks like the payer's; counted because nothing went through.</span>}
                    </div>
                    <div className="theme-text">{emailLine(a) || '—'}</div>
                  </div>
                ))}
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
