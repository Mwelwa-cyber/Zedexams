import { useState, useEffect, useMemo } from 'react'
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { downloadCSV } from '../../../utils/csvExport'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import ContentLoadError from '../../../shared/components/ContentLoadError'

// "Newsletter subscribers" on /admin/email-drafts — the people who typed
// their address into the newsletter box on the landing page
// (`newsletterSubscribers`, written only by the subscribeToNewsletter
// function; admin-only read in firestore.rules).
//
// Read-only. Posta drafts each new subscriber a welcome in the queue on this
// page, and "Write email" → Newsletter subscribers writes to everyone still
// subscribed. Every email carries a link that takes them off the list
// (unsubscribedAt). The signup IP is never shown or downloaded.

const MAX_ROWS = 5000

function toDate(ts) {
  if (!ts) return null
  if (typeof ts.toDate === 'function') return ts.toDate()
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? null : d
}

function fmtDay(ts) {
  const d = toDate(ts)
  return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
}

function isoDay(ts) {
  const d = toDate(ts)
  return d ? d.toISOString().slice(0, 10) : ''
}

// A cell a spreadsheet would read as a formula (=, +, -, @) is written as
// text. The addresses come from a public form, so anything could be in them.
export function safeCell(value) {
  const s = String(value ?? '')
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}

export function subscriberRows(subs) {
  return subs.map((s) => ({
    email: safeCell(s.email),
    signed_up: isoDay(s.createdAt),
    status: s.unsubscribedAt ? 'unsubscribed' : 'subscribed',
    unsubscribed_on: isoDay(s.unsubscribedAt),
    source: safeCell(s.source || ''),
  }))
}

export default function NewsletterSubscribersPanel({ onClose }) {
  const [subs, setSubs] = useState(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let live = true
    const q = query(collection(db, 'newsletterSubscribers'), orderBy('createdAt', 'desc'), limit(MAX_ROWS))
    getDocs(q)
      .then((snap) => { if (live) setSubs(seenOrThrow(snap).docs.map((d) => ({ id: d.id, ...d.data() }))) })
      .catch((e) => { console.error('Newsletter list load failed', e); if (live) setError(true) })
    return () => { live = false }
  }, [reload])

  const subscribed = useMemo(() => (subs || []).filter((s) => !s.unsubscribedAt), [subs])
  const shown = showAll ? subs || [] : subscribed

  return (
    <section className="theme-card border theme-border rounded-2xl p-4 space-y-3" aria-label="Newsletter subscribers">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="font-black theme-text">Newsletter subscribers</p>
          <p className="text-sm theme-text-muted">
            People who signed up in the newsletter box on the home page. To email them, press Write email and choose Newsletter subscribers.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!subs || subs.length === 0}
            onClick={() => downloadCSV(`zedexams-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`, subscriberRows(subs))}
            className="text-sm font-black px-3 py-1.5 rounded-full border theme-border disabled:opacity-50"
          >
            Download CSV
          </button>
          <button type="button" onClick={onClose} className="text-sm font-black px-3 py-1.5 rounded-full border theme-border">
            Close
          </button>
        </div>
      </div>

      {error ? (
        <ContentLoadError title="Could not load the list" onRetry={() => { setError(false); setReload((n) => n + 1) }} />
      ) : !subs ? (
        <p className="text-sm theme-text-muted">Loading…</p>
      ) : (
        <>
          <p className="text-sm theme-text" aria-live="polite">
            <span className="font-black">{subscribed.length} subscribed</span>
            {subs.length > subscribed.length && (
              <span className="theme-text-muted"> · {subs.length - subscribed.length} unsubscribed</span>
            )}
            {subs.length >= MAX_ROWS && <span className="theme-text-muted"> · showing the newest {MAX_ROWS}</span>}
          </p>
          {subs.length > subscribed.length && (
            <label className="flex items-center gap-2 text-xs font-bold theme-text-muted">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              Show unsubscribed too
            </label>
          )}
          {shown.length === 0 ? (
            <p className="text-sm theme-text-muted">Nobody has signed up yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                    <th className="py-1 pr-3">Email</th>
                    <th className="py-1 pr-3">Signed up</th>
                    <th className="py-1">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s) => (
                    <tr key={s.id} className="border-t theme-border">
                      <td className="py-1.5 pr-3 break-all">{s.email || s.id}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDay(s.createdAt)}</td>
                      <td className="py-1.5 whitespace-nowrap">
                        {s.unsubscribedAt ? `Unsubscribed ${fmtDay(s.unsubscribedAt)}` : 'Subscribed'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
