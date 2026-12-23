import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  collection, query, where, orderBy, limit, onSnapshot, getCountFromServer,
  doc, setDoc, serverTimestamp,
} from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ComposeEmailPanel from '../components/ComposeEmailPanel'
import NewsletterSubscribersPanel from '../components/NewsletterSubscribersPanel'

// Posta's approval queue — `/admin/email-drafts`.
//
// Posta (functions/emailAgent) drafts welcome emails for new learners and
// teachers, "come back" reminders for people who have gone quiet, and two
// teacher-only emails: "how is it going?" feedback a week after sign-up and
// "we miss you" when a teacher has not used the app for a while. Every
// draft lands here as `pending`. Nothing reaches a learner or teacher until an
// admin presses "Approve & send" — or, only after an admin has switched it on,
// the Auto mode below sends new drafts straight away.
//
// The page READS `emailDrafts` directly (admin-only read in firestore.rules)
// and never writes it: approving, rejecting and test copies all go through the
// `manageEmailDrafts` callable, which re-checks the recipient's email
// opt-out and guardian consent at the moment of sending. The only thing the
// page writes is the Manual/Auto switch, `agentControl/emailAgent.autoSend`,
// the same admin-writable control doc the other agents use.
//
// "Write email" opens ComposeEmailPanel: an admin's own email to one person
// or a group, saved through the same callable as a pending draft (kind
// "custom"). A group email is one card here and goes out 100 people per
// press of "Approve & send" / "Send to the rest".
//
// Newsletter: Posta also drafts a welcome for each new subscriber to the
// landing page's newsletter box (kind "newsletterwelcome", never sent by
// Auto), "Write email" can go to all newsletter subscribers, and the
// "Newsletter subscribers" button shows the list (NewsletterSubscribersPanel).

const functions = getFunctions(app, 'us-central1')
const manageEmailDrafts = httpsCallable(functions, 'manageEmailDrafts', { timeout: 300_000 })

const MAX_BULK = 25

// How many emails one tab shows before "Show more".
const PAGE_SIZE = 200

const STATUS_META = {
  pending:  { label: 'Waiting for you', cls: 'bg-yellow-100 text-yellow-800' },
  sending:  { label: 'Sending',         cls: 'bg-blue-100 text-blue-700' },
  partial:  { label: 'Partly sent',     cls: 'bg-blue-100 text-blue-700' },
  sent:     { label: 'Sent',            cls: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rejected',        cls: 'bg-gray-200 text-gray-600' },
  skipped:  { label: 'Not sent',        cls: 'bg-orange-100 text-orange-700' },
  failed:   { label: 'Failed',          cls: 'bg-red-100 text-red-700' },
}

const FILTERS = [
  ['pending', 'Waiting'], ['partial', 'Partly sent'], ['sending', 'Sending'], ['sent', 'Sent'], ['failed', 'Failed'],
  ['skipped', 'Not sent'], ['rejected', 'Rejected'], ['all', 'All'],
]

const KIND_LABEL = {
  'welcome:learner': '👋 Welcome · learner',
  'welcome:teacher': '👋 Welcome · teacher',
  'reminder:learner': '⏰ Come back · learner',
  'reminder:teacher': '⏰ Get started · teacher',
  'feedback:teacher': '💬 Feedback · teacher',
  'missyou:teacher': '💛 We miss you · teacher',
  'custom:learner': '✍️ Written by you · learner',
  'custom:teacher': '✍️ Written by you · teacher',
  'welcome:learner:parent': '👋 Welcome · to a parent',
  'reminder:learner:parent': '⏰ Come back · to a parent',
  'incident:learner': '🛠️ Sorry, payments fixed · learner',
  'incident:teacher': '🛠️ Sorry, payments fixed · teacher',
  'incident:learner:parent': '🛠️ Sorry, payments fixed · to a parent',
  'paymentfixed:learner': '💳 Payments work again · learner',
  'paymentfixed:teacher': '💳 Payments work again · teacher',
  'paymentfixed:learner:parent': '💳 Payments work again · to a parent',
  'newsletterwelcome:subscriber': '📰 Welcome · newsletter subscriber',
  'custom:subscriber': '✍️ Written by you · newsletter subscribers',
}

export function kindLabel(draft) {
  const base = `${draft.kind}:${draft.role}`
  return (draft.sendTo === 'parent' && KIND_LABEL[`${base}:parent`]) || KIND_LABEL[base] || draft.kind
}

const SKIP_REASON = {
  'opted-out': 'They turned off email',
  'has-plan': 'They have a plan now',
  'minor-without-guardian-consent': 'Under 18 without a parent’s consent',
  'no-parent-email': 'Under 18 and no parent email on the account',
  'parent-opted-out': 'The parent turned off these emails',
  'parent-declined-account': 'The parent said no to the account',
  'recipient-changed': 'The email address changed after this was written',
  'no-email': 'No email address',
  suspended: 'Account suspended',
  'no-profile': 'Account deleted',
  unsubscribed: 'They unsubscribed from the newsletter',
  'not-subscribed': 'No longer on the newsletter list',
}

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// A send that has been "sending" this long crashed. Mirrors STALE_SENDING_MS
// in functions/emailAgent/emailAgentCore.js, which decides.
const STUCK_SENDING_MS = 10 * 60 * 1000

function isStuckSending(draft) {
  if (draft.status !== 'sending' || !draft.approvedAt?.toDate) return false
  return Date.now() - draft.approvedAt.toDate().getTime() > STUCK_SENDING_MS
}

function errMessage(e) {
  return (e && (e.message || String(e))) || 'Something went wrong.'
}

export default function EmailDraftsPage() {
  const { currentUser } = useAuth()
  // `drafts` belongs to one tab, `tab`; until the tab on screen has its own
  // answer the page is loading, never "Nothing here".
  const [{ tab, drafts, failed }, setLoaded] = useState({ tab: null, drafts: [] })
  const [control, setControl] = useState(null)
  const [rosterPaused, setRosterPaused] = useState(false)
  const [filter, setFilterState] = useState('pending')
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [serverCounts, setServerCounts] = useState({})
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(null)
  const [toast, setToast] = useState(null)
  const [confirmAuto, setConfirmAuto] = useState(false)
  const [composing, setComposing] = useState(false)
  const [showSubscribers, setShowSubscribers] = useState(false)

  const show = useCallback((msg) => { setToast(msg); setTimeout(() => setToast(null), 4000) }, [])

  const setFilter = useCallback((next) => { setFilterState(next); setPageSize(PAGE_SIZE) }, [])

  // Each tab reads its OWN status. One list of the newest drafts of every
  // status let a pile of sent ones push an email still waiting off the page.
  useEffect(() => {
    const newest = [orderBy('createdAt', 'desc'), limit(pageSize)]
    const col = collection(db, 'emailDrafts')
    const take = (snap) => setLoaded({ tab: filter, drafts: snap.docs.map((d) => ({ id: d.id, ...d.data() })) })
    let unsub = () => {}
    let stopped = false
    const fail = (err) => { console.error('Email drafts load failed', err); setLoaded({ tab: filter, drafts: [], failed: true }) }
    if (filter === 'all') {
      unsub = onSnapshot(query(col, ...newest), take, fail)
    } else {
      unsub = onSnapshot(query(col, where('status', '==', filter), ...newest), take, (err) => {
        // The status index can still be building just after a deploy.
        if (stopped || err?.code !== 'failed-precondition') return fail(err)
        unsub = onSnapshot(query(col, ...newest), take, fail)
      })
    }
    return () => { stopped = true; unsub() }
  }, [filter, pageSize])

  // Tab counts are counted by the server, so they are not limited by the page.
  useEffect(() => {
    let stopped = false
    const timer = setTimeout(async () => {
      const col = collection(db, 'emailDrafts')
      const rows = await Promise.all(FILTERS.map(async ([val]) => {
        try {
          const snap = await getCountFromServer(val === 'all' ? col : query(col, where('status', '==', val)))
          return [val, snap.data().count]
        } catch {
          return null // unknown: the tab shows no number rather than a wrong one
        }
      }))
      if (!stopped) setServerCounts(Object.fromEntries(rows.filter(Boolean)))
    }, 600)
    return () => { stopped = true; clearTimeout(timer) }
  }, [drafts])

  useEffect(() => onSnapshot(
    doc(db, 'agentControl', 'emailAgent'),
    (snap) => setControl(snap.exists() ? snap.data() : {}),
    () => setControl({}),
  ), [])

  // The Pause button on Posta's agent page writes here; the server obeys both.
  useEffect(() => onSnapshot(
    doc(db, 'agentControl', 'posta'),
    (snap) => setRosterPaused(snap.exists() && snap.data()?.paused === true),
    () => {},
  ), [])

  const autoOn = control?.autoSend === true
  const paused = control?.paused === true || rosterPaused
  const loading = tab !== filter
  const mayHaveMore = !loading && drafts.length >= pageSize

  const visible = useMemo(
    () => drafts.filter((d) => filter === 'all' || d.status === filter),
    [drafts, filter],
  )

  // The tab on screen counts what it is showing, unless the list is cut.
  const counts = loading || failed || mayHaveMore ? serverCounts : { ...serverCounts, [filter]: visible.length }

  const setMode = useCallback(async (auto) => {
    setBusy('mode')
    try {
      await setDoc(doc(db, 'agentControl', 'emailAgent'), {
        autoSend: auto,
        autoSendChangedBy: currentUser?.uid || null,
        autoSendChangedAt: serverTimestamp(),
      }, { merge: true })
      show(auto ? 'Auto is on: new drafts will be sent without waiting.' : 'Manual: every email waits for your approval.')
    } catch (e) {
      show('Could not change the mode: ' + errMessage(e))
    }
    setConfirmAuto(false)
    setBusy(null)
  }, [currentUser?.uid, show])

  const call = useCallback(async (key, payload, done) => {
    setBusy(key)
    try {
      const res = await manageEmailDrafts(payload)
      done?.(res.data)
    } catch (e) {
      show(errMessage(e))
    }
    setBusy(null)
  }, [show])

  const runCallable = useCallback((payload) => manageEmailDrafts(payload).then((r) => r.data), [])

  const draftNow = () => call('draftNow', { op: 'draftNow' }, (r) => {
    const s = r?.summary || {}
    show(`Drafted ${s.drafted || 0} new email${s.drafted === 1 ? '' : 's'}` + (s.sent ? `, sent ${s.sent}` : '') + '.')
  })

  const approveSelected = () => {
    const ids = [...selected].slice(0, MAX_BULK)
    call('bulk', { op: 'approveMany', ids }, (r) => {
      const results = Object.values(r?.results || {})
      const sent = results.filter((x) => x.status === 'sent').length
      show(`Sent ${sent} of ${ids.length}.` + (sent < ids.length ? ' Check the Failed and Not sent tabs.' : ''))
      setSelected(new Set())
    })
  }

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else if (next.size < MAX_BULK) next.add(id)
    return next
  })

  const summary = control?.lastRunSummary

  return (
    <div className="space-y-5">
      <SeoHelmet title="Email drafts" noIndex />
      {toast && (
        <div role="status" className="fixed top-4 right-4 z-50 bg-gray-800 text-white font-bold px-5 py-3 rounded-2xl shadow-lg text-sm max-w-xs">
          {toast}
        </div>
      )}

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black text-gray-800">✉️ Email drafts</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Posta writes welcome, reminder, feedback and "we miss you" emails, and a welcome for each newsletter subscriber. Read, edit, then approve or reject each one.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setComposing(true)}
            disabled={composing}
            className="text-sm font-black px-4 py-2 rounded-full bg-gray-800 text-white disabled:opacity-50"
          >
            ✍️ Write email
          </button>
          <button
            type="button"
            onClick={() => setShowSubscribers(true)}
            disabled={showSubscribers}
            className="text-sm font-black px-4 py-2 rounded-full border theme-border hover:theme-bg-subtle disabled:opacity-50"
          >
            📰 Newsletter subscribers
          </button>
          <button
            type="button"
            onClick={draftNow}
            disabled={!!busy || paused}
            className="text-sm font-black px-4 py-2 rounded-full border theme-border hover:theme-bg-subtle disabled:opacity-50"
          >
            {busy === 'draftNow' ? 'Drafting…' : 'Draft new emails now'}
          </button>
        </div>
      </div>

      {composing && (
        <ComposeEmailPanel
          run={runCallable}
          onClose={() => setComposing(false)}
          onSaved={(r) => {
            setComposing(false)
            setFilter('pending')
            setSelected(new Set())
            show(`Saved for ${r?.recipients || 0} ${r?.recipients === 1 ? 'person' : 'people'}. It waits below until you press Approve & send.`)
          }}
        />
      )}

      {showSubscribers && <NewsletterSubscribersPanel onClose={() => setShowSubscribers(false)} />}

      {/* Manual / Auto */}
      <section className="theme-card border theme-border rounded-2xl p-4 space-y-3" aria-label="Sending mode">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="font-black theme-text">Sending mode</p>
            <p className="text-sm theme-text-muted">
              {autoOn
                ? 'Auto: new drafts are sent straight away. Opt-outs and parent consent are still checked. Emails you write, newsletter welcomes and "sorry, payments are fixed" emails still wait for you.'
                : 'Manual: every email waits here until you approve it.'}
            </p>
          </div>
          <div role="radiogroup" aria-label="Sending mode" className="inline-flex rounded-full border theme-border p-1 text-sm font-black">
            <button
              type="button" role="radio" aria-checked={!autoOn}
              disabled={!!busy || control === null}
              onClick={() => { if (autoOn) setMode(false); setConfirmAuto(false) }}
              className={`px-4 py-1.5 rounded-full ${!autoOn ? 'bg-gray-800 text-white' : 'theme-text-muted'}`}
            >
              Manual
            </button>
            <button
              type="button" role="radio" aria-checked={autoOn}
              disabled={!!busy || control === null}
              onClick={() => { if (!autoOn) setConfirmAuto(true) }}
              className={`px-4 py-1.5 rounded-full ${autoOn ? 'bg-green-600 text-white' : 'theme-text-muted'}`}
            >
              Auto
            </button>
          </div>
        </div>
        {confirmAuto && !autoOn && (
          <div className="rounded-xl bg-yellow-50 border border-yellow-200 p-3 text-sm space-y-2">
            <p className="font-bold text-yellow-900">
              Turn on Auto? From the next run, Posta will send every new welcome, reminder, feedback and "we miss you" email without asking you.
              Emails already waiting here stay waiting.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setMode(true)} disabled={!!busy}
                className="font-black px-3 py-1.5 rounded-full bg-green-600 text-white disabled:opacity-50">
                Yes, send automatically
              </button>
              <button type="button" onClick={() => setConfirmAuto(false)}
                className="font-black px-3 py-1.5 rounded-full border theme-border">
                Keep Manual
              </button>
            </div>
          </div>
        )}
        {paused && <p className="text-sm font-bold text-red-700">Posta is paused, so it drafts nothing and sends nothing by itself. You can still approve an email below.</p>}
        {summary && (
          <p className="text-xs theme-text-muted">
            Last run {fmt(control.lastRunAt)}: {summary.drafted || 0} drafted
            {summary.sent ? `, ${summary.sent} sent` : ''}
            {summary.alreadyDrafted ? `, ${summary.alreadyDrafted} already drafted` : ''}
            {Object.values(summary.skipped || {}).reduce((a, b) => a + b, 0)
              ? `, ${Object.values(summary.skipped).reduce((a, b) => a + b, 0)} left out (opted out, no email, or a child with no parent email)` : ''}.
          </p>
        )}
      </section>

      {/* Filters + bulk */}
      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="flex gap-1.5 flex-wrap">
          {FILTERS.map(([val, lbl]) => (
            <button
              key={val} type="button" onClick={() => { setFilter(val); setSelected(new Set()) }}
              className={`font-black px-3 py-1.5 rounded-full border theme-border ${filter === val ? 'bg-gray-800 text-white' : ''}`}
            >
              {lbl} {counts[val] ? `(${counts[val]})` : ''}
            </button>
          ))}
        </div>
        {selected.size > 0 && (
          <button
            type="button" onClick={approveSelected} disabled={!!busy}
            className="font-black px-4 py-2 rounded-full bg-green-600 text-white disabled:opacity-50"
          >
            {busy === 'bulk' ? 'Sending…' : `Approve & send ${selected.size} selected`}
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={160} className="!rounded-2xl" />)}
        </div>
      ) : failed ? (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-6 text-center text-sm font-bold text-red-800">
          Could not load these emails. Check your connection, then refresh the page.
        </p>
      ) : visible.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <div className="text-5xl mb-3" aria-hidden="true">📭</div>
          <p className="font-black theme-text">Nothing here</p>
          <p className="theme-text-muted text-sm mt-1">
            {filter === 'pending' ? 'No emails are waiting for you.' : 'No emails in this list.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((d) => (
            <DraftCard
              key={d.id}
              draft={d}
              busy={busy}
              checked={selected.has(d.id)}
              onToggle={() => toggle(d.id)}
              onApprove={(edits) => call(`approve:${d.id}`, { op: 'approve', id: d.id, ...edits }, (r) => {
                show(isGroup(d) ? groupResultMessage(r)
                  : r?.status === 'sent' ? `Sent to ${d.to}.`
                  : r?.status === 'skipped' ? `Not sent: ${SKIP_REASON[r.reason] || r.reason}.`
                  : `Failed: ${r?.reason || 'unknown error'}`)
              })}
              onReject={() => call(`reject:${d.id}`, { op: 'reject', id: d.id }, () => show('Rejected. It will not be sent.'))}
              onTest={(edits) => call(`test:${d.id}`, { op: 'sendTest', id: d.id, ...edits }, (r) => show(`Test copy sent to ${r?.to || 'you'}.`))}
            />
          ))}
        </div>
      )}
      {mayHaveMore && (
        <div className="text-center">
          <button
            type="button" onClick={() => setPageSize((n) => n + PAGE_SIZE)}
            className="text-sm font-black px-4 py-2 rounded-full border theme-border hover:theme-bg-subtle"
          >
            Show more
          </button>
        </div>
      )}
    </div>
  )
}

function isGroup(draft) {
  return draft?.audience?.type === 'group'
}

function groupResultMessage(r) {
  if (!r) return 'Done.'
  if (r.status === 'failed') return `Stopped: ${r.reason || 'unknown error'}. Press Send to the rest to try again.`
  const sent = `Sent to ${r.sentNow || 0} ${r.sentNow === 1 ? 'person' : 'people'}`
  if (r.status === 'sent') return `${sent}. Everyone in the group has it now.`
  return `${sent}. ${r.remaining || 0} still to go: press Send to the rest.`
}

export function DraftCard({ draft, busy, checked, onToggle, onApprove, onReject, onTest }) {
  const [subject, setSubject] = useState(draft.subject || '')
  const [text, setText] = useState(draft.text || '')
  useEffect(() => { setSubject(draft.subject || ''); setText(draft.text || '') }, [draft.subject, draft.text])

  const group = isGroup(draft)
  const partial = draft.status === 'partial'
  // A group email that some people already have cannot be changed: the rest
  // must get the same email.
  const editable = draft.status === 'pending' || draft.status === 'failed'
  const stuck = isStuckSending(draft)
  const actionable = editable || partial || stuck
  const edited = subject !== (draft.subject || '') || text !== (draft.text || '')
  const edits = edited ? { subject, text } : {}
  const meta = STATUS_META[draft.status] || { label: draft.status, cls: 'bg-gray-100 text-gray-600' }
  const anyBusy = !!busy

  return (
    <article className="bg-white rounded-2xl border theme-border p-4 space-y-3" aria-label={`Email to ${draft.name || draft.to}`}>
      <div className="flex items-start gap-3">
        {editable && !group && (
          <input
            type="checkbox" checked={checked} onChange={onToggle}
            aria-label={`Select email to ${draft.to}`} className="mt-1.5 h-4 w-4"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex gap-1.5 flex-wrap items-center">
            <span className="text-xs font-black text-gray-700">{kindLabel(draft)}</span>
            <span className={`text-xs font-black px-2 py-0.5 rounded-full ${meta.cls}`}>{meta.label}</span>
            {draft.mode === 'auto' && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-green-50 text-green-700">Auto</span>}
            {draft.edited && <span className="text-xs font-bold text-gray-500">Edited</span>}
            <span className="text-xs text-gray-400">{fmt(draft.createdAt)}</span>
          </div>
          {group ? (
            <p className="text-sm text-gray-700 mt-1">
              To <span className="font-bold">{draft.to}</span>
              {' · '}{draft.recipientCount || 0} {draft.recipientCount === 1 ? 'person' : 'people'} when written
              {draft.sentCount ? ` · ${draft.sentCount} sent so far` : ''}
              {partial && draft.remainingCount ? ` · ${draft.remainingCount} still to go` : ''}
            </p>
          ) : (
            <p className="text-sm text-gray-700 mt-1">
              To {draft.sendTo === 'parent'
                ? <span className="font-bold">the parent of {draft.name || 'a learner'}</span>
                : draft.sendTo === 'subscriber'
                  ? <span className="font-bold">a newsletter subscriber</span>
                  : <span className="font-bold">{draft.name || 'Unknown'}</span>} · <span className="break-all">{draft.to}</span>
            </p>
          )}
          {!group && Array.isArray(draft.basedOn) && draft.basedOn.length > 0 && (
            <div className="mt-2 rounded-xl bg-gray-50 border theme-border px-3 py-2" aria-label="Why this email">
              <p className="text-xs font-black text-gray-600">
                {draft.activity ? 'Written from what they did' : 'Nothing to mention yet, so this is the general email'}
              </p>
              <ul className="mt-1 space-y-0.5">
                {draft.basedOn.slice(0, 6).map((line) => (
                  <li key={line} className="text-xs text-gray-600">{line}</li>
                ))}
              </ul>
            </div>
          )}
          {group && partial && draft.error && (
            <p className="text-xs font-bold text-red-700 mt-1">Stopped: {draft.error}</p>
          )}
          {stuck && (
            <p className="text-xs font-bold text-orange-700 mt-1">
              {group
                ? 'Sending stopped part-way. Try again to reach the people still to go.'
                : 'Sending stopped before it finished. They may already have this email.'}
            </p>
          )}
          {draft.status === 'skipped' && (
            <p className="text-xs font-bold text-orange-700 mt-1">Not sent: {SKIP_REASON[draft.skipReason] || draft.skipReason}</p>
          )}
          {draft.status === 'failed' && draft.error && (
            <p className="text-xs font-bold text-red-700 mt-1">Error: {draft.error}</p>
          )}
          {draft.status === 'sent' && (
            <p className="text-xs text-green-700 mt-1">
              Sent {fmt(draft.sentAt)}{draft.approvedBy === 'auto' ? ' automatically' : ''}
            </p>
          )}
        </div>
      </div>

      <label className="block text-xs font-black text-gray-500 uppercase tracking-wide">
        Subject
        <input
          type="text" value={subject} onChange={(e) => setSubject(e.target.value)} readOnly={!editable} maxLength={150}
          className="mt-1 block w-full rounded-xl border theme-border px-3 py-2 text-sm font-bold text-gray-800 normal-case tracking-normal"
        />
      </label>
      <label className="block text-xs font-black text-gray-500 uppercase tracking-wide">
        Message
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} readOnly={!editable} rows={13} maxLength={5000}
          className="mt-1 block w-full rounded-xl border theme-border px-3 py-2 text-sm text-gray-800 font-normal normal-case tracking-normal whitespace-pre-wrap"
        />
      </label>
      <p className="text-xs text-gray-400">An unsubscribe link is added at the bottom when the email is sent.</p>

      {group && editable && draft.recipientCount > 100 && (
        <p className="text-xs theme-text-muted">It goes out 100 at a time. After each 100, press Send to the rest.</p>
      )}

      {actionable && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button" disabled={anyBusy || !subject.trim() || !text.trim()} onClick={() => onApprove(editable ? edits : {})}
            className="text-xs font-black px-4 py-2 rounded-full bg-green-600 text-white disabled:opacity-50"
          >
            {busy === `approve:${draft.id}` ? 'Sending…'
              : partial ? 'Send to the rest'
              : draft.status === 'failed' || stuck ? 'Try sending again'
              : 'Approve & send'}
          </button>
          <button
            type="button" disabled={anyBusy} onClick={() => onTest(editable ? edits : {})}
            className="text-xs font-black px-4 py-2 rounded-full border theme-border disabled:opacity-50"
          >
            {busy === `test:${draft.id}` ? 'Sending test…' : 'Send a test to me'}
          </button>
          {draft.status === 'pending' && (
            <button
              type="button" disabled={anyBusy} onClick={onReject}
              className="text-xs font-black px-4 py-2 rounded-full border border-red-200 text-red-700 disabled:opacity-50"
            >
              {busy === `reject:${draft.id}` ? 'Rejecting…' : 'Reject'}
            </button>
          )}
        </div>
      )}
    </article>
  )
}
