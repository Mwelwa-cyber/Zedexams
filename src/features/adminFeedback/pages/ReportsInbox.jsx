import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  collection, query, orderBy, limit, onSnapshot,
  doc, updateDoc, serverTimestamp,
} from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import {
  REPORT_FILTERS,
  REPORT_STATUSES,
  REPORT_STATUS_LABELS,
  countOpen,
  filterReports,
  isChildSafety,
  reportStatus,
  sortReports,
  sourceLabel,
} from '../lib/reportsCore'

// Problem reports, support messages and child-safety reports — everything in
// `contactMessages`. Admins read and update it (firestore.rules); nobody else
// can. Echo's triage (category, priority, a drafted reply) is shown when it
// has run. The drafted reply is editable, and "Send reply" emails it to the
// person who wrote the report through the `manageEmailDrafts` callable
// (op "replyToReport", functions/emailAgent/reportReply.js), only after the
// admin confirms. Nothing is sent automatically. Child safety reports have no
// Send button. See lib/reportsCore.js for why this page exists.

const PAGE_SIZE = 300

const functions = getFunctions(app, 'us-central1')
const manageEmailDrafts = httpsCallable(functions, 'manageEmailDrafts', { timeout: 120_000 })

const STATUS_STYLES = {
  new: 'bg-yellow-100 text-yellow-700',
  in_progress: 'bg-blue-100 text-blue-700',
  done: 'bg-green-100 text-green-700',
}

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function ReplyPanel({ item, safety, onNotice }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(item.echoDraftReply || '')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const canSend = !safety && !!item.email
  const reply = item.reply || null
  const sent = reply?.state === 'sent'

  if (!item.echoDraftReply && !canSend) return null

  function copyReply() {
    if (!navigator?.clipboard?.writeText) return
    navigator.clipboard.writeText(text).catch(() => {})
  }

  async function sendReply() {
    const body = text.trim()
    if (!body || sending) return
    if (!window.confirm(`Send this reply to ${item.email}?`)) return
    setSending(true)
    setError('')
    try {
      const res = await manageEmailDrafts({ op: 'replyToReport', id: item.id, text: body, to: item.email })
      onNotice(`Reply sent to ${res?.data?.to || item.email}`)
      setOpen(false)
    } catch (e) {
      setError(e?.message || 'Could not send the reply.')
    }
    setSending(false)
  }

  const toggleLabel = open
    ? (item.echoDraftReply ? 'Hide suggested reply' : 'Hide reply')
    : sent
      ? 'Write another reply'
      : (item.echoDraftReply ? 'Show suggested reply' : 'Write a reply')

  return (
    <div className="text-xs space-y-2">
      {sent && (
        <p data-testid="report-replied" className="text-green-700">
          <span className="font-black">Replied</span> {fmt(reply.sentAt)} to {reply.to}
        </p>
      )}
      {reply?.state === 'failed' && (
        <p className="text-red-700">The last reply could not be sent. You can try again.</p>
      )}
      <button type="button" className="font-bold theme-accent-text underline" onClick={() => setOpen((v) => !v)}>
        {toggleLabel}
      </button>
      {open && (
        <div className="rounded-xl bg-gray-50 border theme-border p-3 space-y-2">
          {canSend ? (
            <>
              <label className="sr-only" htmlFor={`reply-${item.id}`}>Reply to {item.name || item.email}</label>
              <textarea
                id={`reply-${item.id}`}
                data-testid="report-reply-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={10}
                maxLength={5000}
                className="w-full rounded-lg border theme-border bg-white p-2 text-xs text-gray-700"
              />
              <p className="text-gray-400">
                {item.echoDraftReply ? 'Written by Echo. ' : ''}
                Check it, then press Send reply. It goes to {item.email} from ZedExams. Nothing is sent until you press Send.
              </p>
            </>
          ) : (
            <>
              <p className="whitespace-pre-wrap text-gray-700">{item.echoDraftReply}</p>
              <p className="text-gray-400">
                {safety ? 'Child safety reports are not answered by email from here.' : 'This report has no email address, so it cannot be sent from here.'}
              </p>
            </>
          )}
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copyReply} className="font-bold px-2.5 py-1 rounded-full border theme-border hover:theme-bg-subtle">Copy reply</button>
            {canSend && (
              <button
                type="button"
                data-testid="report-reply-send"
                onClick={sendReply}
                disabled={sending || !text.trim()}
                className="font-black px-3 py-1 rounded-full bg-gray-800 text-white disabled:opacity-50"
              >
                {sending ? 'Sending…' : 'Send reply'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ReportCard({ item, onSetStatus, busy, onNotice }) {
  const status = reportStatus(item)
  const safety = isChildSafety(item)

  return (
    <div
      data-testid="report-card"
      className={`bg-white rounded-2xl border p-4 space-y-3 ${safety && status !== 'done' ? 'border-red-300 ring-1 ring-red-200' : 'theme-border'}`}
    >
      <div className="flex gap-1.5 flex-wrap items-center">
        {safety && (
          <span className="bg-red-100 text-red-700 text-xs font-black px-2 py-0.5 rounded-full">Child safety</span>
        )}
        <span className="text-xs text-gray-600 font-bold">{sourceLabel(item.source)}</span>
        {item.role && <span className="bg-violet-100 text-violet-700 text-xs font-bold px-2 py-0.5 rounded-full capitalize">{item.role}</span>}
        <span className={`text-xs font-black px-2 py-0.5 rounded-full ${STATUS_STYLES[status]}`}>{REPORT_STATUS_LABELS[status]}</span>
        {item.echoPriority === 'high' && !safety && (
          <span className="bg-orange-100 text-orange-700 text-xs font-bold px-2 py-0.5 rounded-full">High priority</span>
        )}
        <span className="text-xs text-gray-400">{fmt(item.createdAt)}</span>
      </div>

      <p className="font-bold text-gray-800 text-sm whitespace-pre-wrap break-words">{item.message}</p>

      <p className="text-xs text-gray-500">
        From <span className="font-bold">{item.name || 'Unknown'}</span>
        {item.email && <> · <a className="underline theme-accent-text" href={`mailto:${item.email}`}>{item.email}</a></>}
        {item.phone && <> · <a className="underline theme-accent-text" href={`tel:${item.phone}`}>{item.phone}</a></>}
      </p>

      {(item.learnerId || item.reportedGuardianUid) && (
        <p className="text-xs text-gray-500 flex flex-wrap gap-x-3 gap-y-1">
          {item.learnerId && <Link className="underline theme-accent-text" to={`/admin/users/${item.learnerId}`}>Open learner&rsquo;s account</Link>}
          {item.reportedGuardianUid && <Link className="underline theme-accent-text" to={`/admin/users/${item.reportedGuardianUid}`}>Open the reported guardian&rsquo;s account</Link>}
        </p>
      )}

      <ReplyPanel item={item} safety={safety} onNotice={onNotice} />

      <div className="flex flex-wrap gap-2">
        {REPORT_STATUSES.filter((s) => s !== status).map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy}
            onClick={() => onSetStatus(item, s)}
            className="text-xs font-black px-3 py-1.5 rounded-full border theme-border hover:theme-bg-subtle disabled:opacity-50 transition-colors"
          >
            Mark {REPORT_STATUS_LABELS[s].toLowerCase()}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function ReportsInbox() {
  const { currentUser } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [filter, setFilter] = useState('open')

  function show(msg) { setNotice(msg); setTimeout(() => setNotice(null), 3000) }

  useEffect(() => {
    const q = query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc'), limit(PAGE_SIZE))
    const unsub = onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoadError('')
        setLoading(false)
      },
      (err) => {
        console.error('Reports inbox load failed', err)
        setLoadError('Could not load reports. Try again in a moment.')
        setLoading(false)
      },
    )
    return unsub
  }, [])

  const setStatus = useCallback(async (item, status) => {
    setBusy(true)
    try {
      await updateDoc(doc(db, 'contactMessages', item.id), {
        status,
        reviewedAt: serverTimestamp(),
        reviewedBy: currentUser?.uid || null,
      })
      show(`Marked "${REPORT_STATUS_LABELS[status]}"`)
    } catch (e) {
      show('Could not update: ' + e.message)
    }
    setBusy(false)
  }, [currentUser?.uid])

  const sorted = useMemo(() => sortReports(items), [items])
  const shown = useMemo(() => filterReports(sorted, filter), [sorted, filter])
  const openCount = useMemo(() => countOpen(items), [items])
  const openSafety = useMemo(() => items.filter((m) => isChildSafety(m) && reportStatus(m) !== 'done').length, [items])

  return (
    <div className="space-y-5">
      <SeoHelmet title="Reports" noIndex />
      {notice && (
        <div role="status" className="fixed top-4 right-4 z-50 bg-gray-800 text-white font-bold px-5 py-3 rounded-2xl shadow-lg text-sm max-w-xs">
          {notice}
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-800">Reports</h1>
          <p className="text-gray-500 text-sm mt-0.5">Problem reports, support messages and child safety reports</p>
        </div>
        {!loading && !loadError && (
          <span className={`text-sm font-black px-3 py-1.5 rounded-full ${openCount > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'}`}>
            {openCount} open
          </span>
        )}
      </div>

      {openSafety > 0 && (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span className="font-black">{openSafety === 1 ? '1 child safety report' : `${openSafety} child safety reports`}</span> waiting. They&rsquo;re at the top of the list.
        </div>
      )}

      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        {REPORT_FILTERS.map(([val, label]) => (
          <button
            key={val}
            type="button"
            aria-pressed={filter === val}
            onClick={() => setFilter(val)}
            className={`font-bold px-2.5 py-1 rounded-full border transition-colors ${
              filter === val ? 'bg-gray-800 text-white border-gray-800' : 'theme-border theme-text-muted hover:theme-bg-subtle'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={120} className="!rounded-2xl" />)}
        </div>
      ) : loadError ? (
        <p className="text-sm text-red-700">{loadError}</p>
      ) : shown.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <p className="font-black theme-text">Nothing here</p>
          <p className="theme-text-muted text-sm mt-1">
            {items.length === 0 ? 'No reports have come in yet.' : 'No reports match this filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((item) => (
            <ReportCard key={item.id} item={item} onSetStatus={setStatus} busy={busy} onNotice={show} />
          ))}
          {items.length >= PAGE_SIZE && (
            <p className="text-xs text-gray-400 text-center">Showing the newest {PAGE_SIZE} messages.</p>
          )}
        </div>
      )}
    </div>
  )
}
