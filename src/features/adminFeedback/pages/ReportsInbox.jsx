import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  collection, query, orderBy, limit, onSnapshot,
  doc, updateDoc, serverTimestamp,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import Skeleton from '../../../shared/components/Skeleton'
import { useToast } from '../../../shared/components/Toast'
import { settleBlind } from '../../../shared/utils/liveList'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ReplyPanel from '../components/ReplyPanel'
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
// admin confirms. Nothing is sent automatically. A child safety report has no
// reply at all (owner decision): it shows what to do, and asks for a note of
// what was done (`handledNote`) before it can be marked done. A reply being
// written is kept on this device until it is sent. See lib/reportsCore.js for
// why this page exists.

const PAGE_SIZE = 300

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

const BTN = '!min-h-[44px]'

/** What to do about a child safety report. Never a written reply. */
function SafetySteps({ item }) {
  const link = 'font-bold underline underline-offset-2'
  return (
    <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-testid="safety-steps">
      <p className="font-black">What to do</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>If the child may be in danger now, phone <a className={link} href="tel:116">Childline Zambia on 116</a>. It is free.</li>
        <li>Do not write back by email. The adult in this report may read those emails.</li>
        {item.learnerId && <li><Link className={link} to={`/admin/users/${item.learnerId}`}>Open the learner&rsquo;s account</Link> to see who they are and who their guardian is.</li>}
        {item.reportedGuardianUid && <li><Link className={link} to={`/admin/users/${item.reportedGuardianUid}`}>Open the linked adult&rsquo;s account</Link>. If they should not be there, suspend it.</li>}
        <li>Write down what you did when you mark it done.</li>
      </ol>
    </div>
  )
}

function ReportCard({ item, onSetStatus, busy }) {
  const [askSort, setAskSort] = useState(false)
  const status = reportStatus(item)
  const safety = isChildSafety(item)
  // Somebody who asked the WhatsApp helper for a person left a number, no email.
  const whatsAppChat = !safety && item.source === 'whatsapp' && /^\+\d+$/.test(item.phone || '')
    ? `https://wa.me/${item.phone.slice(1)}`
    : null

  return (
    <div
      data-testid="report-card"
      className={`bg-white rounded-2xl border p-4 space-y-3 ${safety && status !== 'done' ? 'border-red-300 ring-1 ring-red-200' : 'theme-border'}`}
    >
      <div className="flex gap-1.5 flex-wrap items-center">
        {safety && (
          <span className="bg-red-100 text-red-700 text-xs font-black px-2 py-0.5 rounded-full">Child safety</span>
        )}
        <span className="text-xs theme-text-muted font-bold">{sourceLabel(item.source)}</span>
        {item.role && <span className="bg-violet-100 text-violet-700 text-xs font-bold px-2 py-0.5 rounded-full capitalize">{item.role}</span>}
        <span className={`text-xs font-black px-2 py-0.5 rounded-full ${STATUS_STYLES[status]}`}>{REPORT_STATUS_LABELS[status]}</span>
        {item.echoPriority === 'high' && !safety && (
          <span className="bg-orange-100 text-orange-700 text-xs font-bold px-2 py-0.5 rounded-full">High priority</span>
        )}
        <span className="text-xs theme-text-muted">{fmt(item.createdAt)}</span>
      </div>

      <p className="font-bold theme-text text-sm whitespace-pre-wrap break-words">{item.message}</p>

      <p className="text-sm theme-text-muted">
        From <span className="font-bold">{item.name || 'Unknown'}</span>
        {item.email && <> · {safety ? <span className="break-all">{item.email}</span> : <a className="break-all underline theme-accent-text" href={`mailto:${item.email}`}>{item.email}</a>}</>}
        {item.phone && <> · {/^\+?\d/.test(item.phone) ? <a className="underline theme-accent-text" href={`tel:${item.phone}`}>{item.phone}</a> : item.phone}</>}
      </p>

      {whatsAppChat && (
        <p className="text-sm"><a className="underline theme-accent-text" href={whatsAppChat} target="_blank" rel="noopener noreferrer">Answer on WhatsApp</a></p>
      )}

      {item.autoReply === 'sent' && <p className="text-sm theme-text-muted">They were sent the Childline 116 number straight away.</p>}
      {item.autoReply === 'failed' && <p className="text-sm font-bold text-red-700">The automatic reply with Childline 116 did not go out. Please contact them now.</p>}
      {safety && status !== 'done' && <SafetySteps item={item} />}
      {!safety && item.learnerId && (
        <p className="text-sm"><Link className="underline theme-accent-text" to={`/admin/users/${item.learnerId}`}>Open learner&rsquo;s account</Link></p>
      )}
      {item.handledNote && (
        <p className="whitespace-pre-wrap break-words rounded-xl border theme-border p-3 text-sm theme-text"><strong>What was done:</strong> {item.handledNote}</p>
      )}

      {!safety && <ReplyPanel item={item} onSent={() => { if (status !== 'done') setAskSort(true) }} />}

      {askSort && status !== 'done' && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-green-300 bg-green-50 p-3 text-sm">
          <span className="font-bold text-green-800">Reply sent. Is this sorted now?</span>
          <Button size="sm" className={BTN} disabled={busy} onClick={() => onSetStatus(item, 'done')}>Yes, mark it done</Button>
          <Button size="sm" className={BTN} variant="ghost" onClick={() => setAskSort(false)}>Not yet</Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {REPORT_STATUSES.filter((s) => s !== status).map((s) => (
          <Button key={s} size="sm" className={BTN} variant="secondary" disabled={busy} onClick={() => onSetStatus(item, s)}>
            Mark {REPORT_STATUS_LABELS[s].toLowerCase()}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** A child safety report is not closed without a word on what was done. */
function SafetyDoneDialog({ item, busy, onConfirm, onCancel }) {
  const [note, setNote] = useState(item.handledNote || '')
  return (
    <ConfirmDialog
      open
      title="What did you do about this report?"
      message={(
        <label className="block text-sm">
          Write a short note, so anyone who opens this later knows it was looked after.
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={1000} aria-label="What you did" className="theme-input mt-2 w-full rounded-xl border theme-border p-3 text-base" />
        </label>
      )}
      confirmLabel="Save and mark done"
      cancelLabel="Go back"
      variant="primary"
      loading={busy}
      confirmDisabled={note.trim().length < 5}
      onConfirm={() => onConfirm(note.trim())}
      onCancel={onCancel}
    />
  )
}

export default function ReportsInbox() {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(null) // the child safety report being closed
  const asked = params.get('show')
  const filter = REPORT_FILTERS.some(([id]) => id === asked) ? asked : 'open'
  const setFilter = (id) => setParams(id === 'open' ? {} : { show: id }, { replace: true })

  useEffect(() => {
    setLoading(true)
    setLoadFailed(false)
    const q = query(collection(db, 'contactMessages'), orderBy('createdAt', 'desc'), limit(PAGE_SIZE))
    // Offline, the device's own copy may hold nothing. That is not "no reports".
    const list = settleBlind((snap) => {
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLoadFailed(false)
      setLoading(false)
    }, () => { setLoadFailed(true); setLoading(false) })
    const stop = onSnapshot(q, { includeMetadataChanges: true }, list.next, (err) => {
      console.error('Reports inbox load failed', err)
      list.stop()
      setLoadFailed(true)
      setLoading(false)
    })
    return () => { list.stop(); stop() }
  }, [attempt])

  const save = useCallback(async (item, status, extra = {}) => {
    setBusy(true)
    try {
      await updateDoc(doc(db, 'contactMessages', item.id), {
        status,
        reviewedAt: serverTimestamp(),
        reviewedBy: currentUser?.uid || null,
        ...extra,
      })
      toast.success(`Marked ${REPORT_STATUS_LABELS[status].toLowerCase()}: ${item.name || 'this report'}`)
      setClosing(null)
    } catch {
      toast.error('That did not save. Try again.')
    }
    setBusy(false)
  }, [currentUser?.uid, toast])

  const setStatus = useCallback((item, status) => {
    if (status === 'done' && isChildSafety(item)) setClosing(item)
    else save(item, status)
  }, [save])

  const sorted = useMemo(() => sortReports(items), [items])
  const shown = useMemo(() => filterReports(sorted, filter), [sorted, filter])
  const { shown: page, more } = useShowMore(shown, 30, filter)
  const openCount = useMemo(() => countOpen(items), [items])
  const openSafety = useMemo(() => items.filter((m) => isChildSafety(m) && reportStatus(m) !== 'done').length, [items])

  return (
    <div className="space-y-5">
      <SeoHelmet title="Reports" noIndex />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black theme-text">Reports</h1>
          <p className="theme-text-muted text-sm mt-0.5">Problem reports, support messages and child safety reports</p>
        </div>
        {!loading && !loadFailed && (
          <span className={`shrink-0 whitespace-nowrap text-sm font-black px-3 py-1.5 rounded-full ${openCount > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'}`}>
            {openCount} open
          </span>
        )}
      </div>

      {openSafety > 0 && (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span className="font-black">{openSafety === 1 ? '1 child safety report' : `${openSafety} child safety reports`}</span> waiting. They&rsquo;re at the top of the list.
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap text-sm">
        {REPORT_FILTERS.map(([val, label]) => (
          <button
            key={val}
            type="button"
            aria-pressed={filter === val}
            onClick={() => setFilter(val)}
            className={`min-h-[44px] rounded-full border px-4 font-bold ${
              filter === val ? 'border-emerald-700 bg-emerald-700 text-white' : 'theme-border theme-text'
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
      ) : loadFailed && items.length === 0 ? (
        <ContentLoadError title="Could not load the reports" message="Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />
      ) : shown.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <p className="font-black theme-text">Nothing here</p>
          <p className="theme-text-muted text-sm mt-1">
            {items.length === 0 ? 'No reports have come in yet.' : 'No reports match this filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {page.map((item) => (
            <ReportCard key={item.id} item={item} onSetStatus={setStatus} busy={busy} />
          ))}
          <ShowMore {...more} />
          {items.length >= PAGE_SIZE && (
            <p className="text-xs theme-text-muted text-center">Showing the newest {PAGE_SIZE} messages.</p>
          )}
        </div>
      )}
      {closing && (
        <SafetyDoneDialog key={closing.id} item={closing} busy={busy} onConfirm={(handledNote) => save(closing, 'done', { handledNote })} onCancel={() => setClosing(null)} />
      )}
    </div>
  )
}
