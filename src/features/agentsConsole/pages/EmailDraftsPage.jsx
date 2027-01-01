import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  collection, query, where, orderBy, limit, onSnapshot, getCountFromServer,
  doc, setDoc, serverTimestamp,
} from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { useDebouncedDraftWrite } from '../../../hooks/useDebouncedDraftWrite'
import { settleBlind } from '../../../shared/utils/liveList'
import ComposeEmailPanel from '../components/ComposeEmailPanel'
import EmailDraftCard, { skipWords } from '../components/EmailDraftCard'
import NewsletterSubscribersPanel from '../components/NewsletterSubscribersPanel'
import {
  MAX_BULK, KIND_CHIPS, bulkPlan, callErrorWords, canTick, groupQuestion, isEditable, isGroup, kindsIn,
  mailErrorWords, people, putEdit, withEdit,
} from '../lib/emailDraftCore'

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
// Holiday greetings (kind "holiday"): a few days before each Zambian public
// holiday Posta writes one group email for teachers and one for learners. They
// always wait here, also in Auto, and cannot be sent once the day has passed.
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
//
// What the admin types is what is sent: changes are kept here, by draft id
// (and on this device, so a refresh keeps them), and every way of sending uses
// them. Sending to more than one person always asks first.

const functions = getFunctions(app, 'us-central1')
const manageEmailDrafts = httpsCallable(functions, 'manageEmailDrafts', { timeout: 300_000 })

// How many emails one tab reads before it asks for more, and shows at a time.
const PAGE_SIZE = 200
const SHOW_STEP = 40

const FILTERS = [
  ['pending', 'Waiting'], ['partial', 'Partly sent'], ['sending', 'Sending'], ['sent', 'Sent'], ['failed', 'Failed'],
  ['skipped', 'Not sent'], ['rejected', 'Rejected'], ['all', 'All'],
]

const editsKey = (uid) => `zedexams:email-draft-edits:${uid || 'admin'}`

function readEdits(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch { return {} }
}

function fmt(ts) {
  const d = ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null
  return d ? d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
}

// How long Undo stays before a rejected email is really rejected.
const UNDO_MS = 6000

export default function EmailDraftsPage() {
  const { currentUser } = useAuth()
  // `drafts` belongs to one tab, `tab`; until the tab on screen has its own
  // answer the page is loading, never "Nothing here".
  const [{ tab, drafts, failed }, setLoaded] = useState({ tab: null, drafts: [] })
  const [control, setControl] = useState(null)
  const [rosterPaused, setRosterPaused] = useState(false)
  // The tab and the kind are in the address, so they are still there on return.
  const [params, setParams] = useSearchParams()
  const filter = FILTERS.some(([val]) => val === params.get('show')) ? params.get('show') : 'pending'
  const kind = KIND_CHIPS[params.get('kind')] ? params.get('kind') : ''
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [reload, setReload] = useState(0)
  const [serverCounts, setServerCounts] = useState({})
  const [selected, setSelected] = useState(() => new Set())
  const [openIds, setOpenIds] = useState(() => new Set())
  const [busy, setBusy] = useState(null)
  const [question, setQuestion] = useState(null)
  const [confirmAuto, setConfirmAuto] = useState(false)
  const [composing, setComposing] = useState(false)
  const [showSubscribers, setShowSubscribers] = useState(false)
  const toast = useToast()

  // Changes typed but not sent yet: { draftId: { subject, text } }.
  const storeKey = editsKey(currentUser?.uid)
  const [edits, setEdits] = useState(() => readEdits(storeKey))
  const { flush } = useDebouncedDraftWrite({
    payload: edits,
    delay: 400,
    write: (map) => {
      if (Object.keys(map).length) localStorage.setItem(storeKey, JSON.stringify(map))
      else localStorage.removeItem(storeKey)
    },
  })
  const dropEdits = useCallback((ids) => setEdits((prev) => {
    if (!ids.some((id) => prev[id])) return prev
    return Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id)))
  }), [])

  const goTo = useCallback((show, nextKind = '') => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (show === 'pending') next.delete('show')
      else next.set('show', show)
      if (nextKind) next.set('kind', nextKind)
      else next.delete('kind')
      return next
    }, { replace: true })
    setSelected(new Set())
  }, [setParams])
  const setFilter = useCallback((next) => { goTo(next); setPageSize(PAGE_SIZE) }, [goTo])

  // Each tab reads its OWN status. One list of the newest drafts of every
  // status let a pile of sent ones push an email still waiting off the page.
  useEffect(() => {
    const newest = [orderBy('createdAt', 'desc'), limit(pageSize)]
    const col = collection(db, 'emailDrafts')
    const live = { includeMetadataChanges: true }
    const list = settleBlind(
      (snap) => setLoaded({ tab: filter, drafts: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
      () => setLoaded({ tab: filter, drafts: [], failed: true }),
    )
    let unsub = () => {}
    let stopped = false
    const fail = (err) => { console.error('Email drafts load failed', err); list.stop(); setLoaded({ tab: filter, drafts: [], failed: true }) }
    if (filter === 'all') {
      unsub = onSnapshot(query(col, ...newest), live, list.next, fail)
    } else {
      unsub = onSnapshot(query(col, where('status', '==', filter), ...newest), live, list.next, (err) => {
        // The status index can still be building just after a deploy.
        if (stopped || err?.code !== 'failed-precondition') return fail(err)
        unsub = onSnapshot(query(col, ...newest), live, list.next, fail)
      })
    }
    return () => { stopped = true; list.stop(); unsub() }
  }, [filter, pageSize, reload])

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
    { includeMetadataChanges: true },
    // Not knowing is not "Manual": the page must never say every email waits
    // while Auto may be on.
    (snap) => { if (snap.exists() || !snap.metadata?.fromCache) setControl(snap.exists() ? snap.data() : {}) },
    () => {},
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

  const inTab = useMemo(
    () => drafts.filter((d) => filter === 'all' || d.status === filter),
    [drafts, filter],
  )
  const kinds = useMemo(() => kindsIn(inTab), [inTab])
  const visible = useMemo(() => (kind ? inTab.filter((d) => d.kind === kind) : inTab), [inTab, kind])
  const { shown, more } = useShowMore(visible, SHOW_STEP, `${filter}|${kind}`)

  // The tab on screen counts what it is showing, unless the list is cut.
  const counts = loading || failed || mayHaveMore ? serverCounts : { ...serverCounts, [filter]: inTab.length }

  const setMode = useCallback(async (auto) => {
    setBusy('mode')
    try {
      await setDoc(doc(db, 'agentControl', 'emailAgent'), {
        autoSend: auto,
        autoSendChangedBy: currentUser?.uid || null,
        autoSendChangedAt: serverTimestamp(),
      }, { merge: true })
      toast.success(auto ? 'Auto is on: new drafts will be sent without waiting.' : 'Manual: every email waits for your approval.')
    } catch {
      toast.error('Could not change the sending mode. Check your connection and try again.')
    }
    setConfirmAuto(false)
    setBusy(null)
  }, [currentUser?.uid, toast])

  const call = useCallback(async (key, payload, done) => {
    setBusy(key)
    try {
      const res = await manageEmailDrafts(payload)
      done?.(res.data)
    } catch (e) {
      toast.error(callErrorWords(e))
    }
    setBusy(null)
  }, [toast])

  const runCallable = useCallback((payload) => manageEmailDrafts(payload).then((r) => r.data), [])

  const draftNow = () => {
    const run = () => call('draftNow', { op: 'draftNow' }, (r) => {
      const s = r?.summary || {}
      toast.success(`Wrote ${s.drafted || 0} new email${s.drafted === 1 ? '' : 's'}` + (s.sent ? `, sent ${s.sent}` : '') + '.')
    })
    if (!autoOn) return run()
    setQuestion({
      title: 'Write and send new emails now?',
      message: 'Auto is on, so every new email is sent straight away without waiting for you.',
      confirmLabel: 'Write and send',
      run,
    })
  }

  // One draft, with the admin's changes. A result other than "sent" keeps them.
  const approve = (d) => {
    const mine = isEditable(d) && edits[d.id] ? withEdit(d, edits[d.id]) : {}
    call(`approve:${d.id}`, { op: 'approve', id: d.id, ...mine }, (r) => {
      if (r?.status !== 'failed') dropEdits([d.id])
      if (isGroup(d)) {
        if (r?.status === 'partial' && filter !== 'partial') {
          setFilter('partial')
          setOpenIds((prev) => new Set(prev).add(d.id))
        }
        return groupToast(toast, r)
      }
      if (r?.status === 'sent') toast.success(`Sent to ${d.name || d.to}.`)
      else if (r?.status === 'skipped') toast.info(`Not sent. ${skipWords(r.reason)}.`)
      else toast.error(mailErrorWords(r?.reason))
    })
  }

  const askApprove = (d) => {
    if (!isGroup(d)) return approve(d)
    const q = groupQuestion(d)
    setQuestion({
      title: q.title,
      message: (
        <>
          <span className="block">To: <b>{q.who}</b></span>
          <span className="block">Subject: <b>{withEdit(d, edits[d.id]).subject}</b></span>
          <span className="mt-2 block">{q.note} A sent email cannot be taken back.</span>
        </>
      ),
      confirmLabel: 'Yes, send',
      run: () => approve(d),
    })
  }

  // Reject waits a few seconds on the page, so a wrong tap can be undone.
  const [rejecting, setRejecting] = useState({})
  const rejectTimers = useRef(new Map())
  const clearRejecting = (id) => setRejecting(({ [id]: _gone, ...rest }) => rest)
  const sendReject = async (id) => {
    rejectTimers.current.delete(id)
    try {
      await manageEmailDrafts({ op: 'reject', id })
      dropEdits([id])
    } catch (e) {
      toast.error(`Not rejected. ${callErrorWords(e)}`)
    }
    clearRejecting(id)
  }
  const reject = (d) => {
    setRejecting((prev) => ({ ...prev, [d.id]: true }))
    setSelected((prev) => { const next = new Set(prev); next.delete(d.id); return next })
    rejectTimers.current.set(d.id, setTimeout(() => sendReject(d.id), UNDO_MS))
  }
  const undoReject = (id) => {
    clearTimeout(rejectTimers.current.get(id))
    rejectTimers.current.delete(id)
    clearRejecting(id)
  }
  // Leaving the page is not an Undo: the ones still counting are rejected now.
  useEffect(() => {
    const timers = rejectTimers.current
    return () => timers.forEach((timer, id) => {
      clearTimeout(timer)
      manageEmailDrafts({ op: 'reject', id }).catch(() => {})
    })
  }, [])

  // Closing or reloading the tab cannot send them, so the browser asks first.
  const countingDown = Object.keys(rejecting).length > 0
  useEffect(() => {
    if (!countingDown) return undefined
    const askFirst = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', askFirst)
    return () => window.removeEventListener('beforeunload', askFirst)
  }, [countingDown])

  const tickable = visible.filter((d) => canTick(d) && !rejecting[d.id])
  const ticked = tickable.filter((d) => selected.has(d.id))
  const limitNote = () => toast.info(`You can send ${MAX_BULK} at a time.`)

  const sendTicked = async () => {
    flush()
    const plan = bulkPlan(ticked, edits)
    const results = {}
    let problem = null
    setBusy('bulk')
    // A changed email is sent on its own, with the words on the screen.
    for (const words of plan.changed) {
      try {
        const res = await manageEmailDrafts({ op: 'approve', ...words })
        results[words.id] = res.data || {}
      } catch (e) {
        results[words.id] = { status: 'refused' }
        problem = callErrorWords(e)
      }
    }
    if (plan.asWritten.length) {
      try {
        const res = await manageEmailDrafts({ op: 'approveMany', ids: plan.asWritten })
        Object.assign(results, res.data?.results || {})
      } catch (e) {
        problem = callErrorWords(e)
      }
    }
    const done = Object.keys(results).filter((id) => results[id].status === 'sent')
    dropEdits(Object.keys(results).filter((id) => ['sent', 'skipped'].includes(results[id].status)))
    const total = plan.changed.length + plan.asWritten.length
    if (done.length === total) toast.success(`Sent ${total === 1 ? '1 email' : `all ${total} emails`}.`)
    else toast.error(problem ? `Sent ${done.length} of ${total}. ${problem}` : `Sent ${done.length} of ${total}. The rest are under Failed or Not sent.`)
    setSelected(new Set())
    setBusy(null)
  }

  const approveTicked = () => {
    const { empty } = bulkPlan(ticked, edits)
    if (empty.length) {
      toast.error(`The email to ${empty[0].name || empty[0].to} has no subject or no message. Nothing was sent.`)
      return
    }
    if (ticked.length === 1) return sendTicked()
    const changed = ticked.filter((d) => edits[d.id]).length
    setQuestion({
      title: `Send ${ticked.length} emails to ${people(ticked.length)}?`,
      message: `Each person gets their own email.${changed ? ` ${changed} ${changed === 1 ? 'goes' : 'go'} out with your changes.` : ''} A sent email cannot be taken back.`,
      confirmLabel: 'Yes, send',
      run: sendTicked,
    })
  }

  const toggle = (id) => {
    if (!selected.has(id) && ticked.length >= MAX_BULK) return limitNote()
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  const tickAll = () => {
    setSelected(new Set(tickable.slice(0, MAX_BULK).map((d) => d.id)))
    if (tickable.length > MAX_BULK) toast.info(`You can send ${MAX_BULK} at a time, so the first ${MAX_BULK} are ticked.`)
  }

  const toggleOpen = (id) => setOpenIds((prev) => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const summary = control?.lastRunSummary

  return (
    <div className="space-y-5">
      <SeoHelmet title="Email drafts" noIndex />
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black text-gray-800">✉️ Email drafts</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            ZedExams writes welcome, reminder, feedback and holiday emails for you. Open one to read or change it, then send or reject it.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setComposing(true)}
            disabled={composing}
            className="text-sm font-black px-4 min-h-[44px] rounded-full bg-gray-800 text-white disabled:opacity-50"
          >
            ✍️ Write email
          </button>
          <button
            type="button"
            onClick={() => setShowSubscribers(true)}
            disabled={showSubscribers}
            className="text-sm font-black px-4 min-h-[44px] rounded-full border theme-border hover:theme-bg-subtle disabled:opacity-50"
          >
            📰 Newsletter subscribers
          </button>
          <button
            type="button"
            onClick={draftNow}
            disabled={!!busy || paused || control === null}
            className="text-sm font-black px-4 min-h-[44px] rounded-full border theme-border hover:theme-bg-subtle disabled:opacity-50"
          >
            {busy === 'draftNow' ? 'Writing…' : 'Write new emails now'}
          </button>
        </div>
      </div>

      {composing && (
        <ComposeEmailPanel
          run={runCallable}
          uid={currentUser?.uid}
          onClose={() => setComposing(false)}
          onSaved={(r) => {
            setComposing(false)
            setFilter('pending')
            if (r?.id) setOpenIds((prev) => new Set(prev).add(r.id))
            toast.success(`Saved for ${people(r?.recipients || 0)}. It waits below until you press Approve & send.`)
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
              {control === null ? 'Checking the sending mode…' : autoOn
                ? 'Auto: new drafts are sent straight away. Opt-outs and parent consent are still checked. Emails you write, holiday greetings, newsletter welcomes and "sorry, payments are fixed" emails still wait for you.'
                : 'Manual: every email waits here until you approve it.'}
            </p>
          </div>
          <div role="radiogroup" aria-label="Sending mode" className="inline-flex rounded-full border theme-border p-1 text-sm font-black">
            <button
              type="button" role="radio" aria-checked={control !== null && !autoOn}
              disabled={!!busy || control === null}
              onClick={() => { if (autoOn) setMode(false); setConfirmAuto(false) }}
              className={`px-4 min-h-[40px] rounded-full ${control !== null && !autoOn ? 'bg-gray-800 text-white' : 'theme-text-muted'}`}
            >
              Manual
            </button>
            <button
              type="button" role="radio" aria-checked={autoOn}
              disabled={!!busy || control === null}
              onClick={() => { if (!autoOn) setConfirmAuto(true) }}
              className={`px-4 min-h-[40px] rounded-full ${autoOn ? 'bg-green-600 text-white' : 'theme-text-muted'}`}
            >
              Auto
            </button>
          </div>
        </div>
        {confirmAuto && !autoOn && (
          <div className="rounded-xl bg-yellow-50 border border-yellow-200 p-3 text-sm space-y-2">
            <p className="font-bold text-yellow-900">
              Turn on Auto? From the next run, ZedExams will send every new welcome, reminder, feedback and "we miss you" email without asking you.
              Emails already waiting here stay waiting.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setMode(true)} disabled={!!busy}
                className="font-black px-4 min-h-[44px] rounded-full bg-green-600 text-white disabled:opacity-50">
                Yes, send automatically
              </button>
              <button type="button" onClick={() => setConfirmAuto(false)}
                className="font-black px-4 min-h-[44px] rounded-full border theme-border">
                Keep Manual
              </button>
            </div>
          </div>
        )}
        {paused && <p className="text-sm font-bold text-red-700">The email writer (Posta) is paused, so it writes nothing and sends nothing by itself. You can still approve an email below.</p>}
        {summary && (
          <p className="text-xs theme-text-muted">
            Last run {fmt(control.lastRunAt)}: {summary.drafted || 0} written
            {summary.sent ? `, ${summary.sent} sent` : ''}
            {summary.alreadyDrafted ? `, ${summary.alreadyDrafted} already had one` : ''}
            {Object.values(summary.skipped || {}).reduce((a, b) => a + b, 0)
              ? `, ${Object.values(summary.skipped).reduce((a, b) => a + b, 0)} left out (opted out, no email, or a child with no parent email)` : ''}.
          </p>
        )}
      </section>

      {/* Lists, kinds and ticking */}
      <div className="space-y-2 text-sm">
        <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Which emails">
          {FILTERS.map(([val, lbl]) => (
            <button
              key={val} type="button" onClick={() => setFilter(val)} aria-pressed={filter === val}
              className={`font-black px-3 min-h-[40px] rounded-full border theme-border ${filter === val ? 'bg-gray-800 text-white' : ''}`}
            >
              {lbl} {counts[val] ? `(${counts[val]})` : ''}
            </button>
          ))}
        </div>
        {!loading && !failed && (kinds.length > 1 || kind) && (
          <label className="flex items-center gap-2 font-bold theme-text">
            Kind
            <select
              value={kind} onChange={(e) => goTo(filter, e.target.value)}
              className="min-h-[44px] min-w-0 flex-1 sm:flex-none rounded-xl border theme-border bg-white px-3 text-sm font-bold text-gray-800"
            >
              <option value="">All kinds ({inTab.length})</option>
              {(kind && !kinds.some(([k]) => k === kind) ? [...kinds, [kind, 0]] : kinds).map(([k, n]) => (
                <option key={k} value={k}>{KIND_CHIPS[k]} ({n})</option>
              ))}
            </select>
          </label>
        )}
        {!loading && !failed && tickable.length > 1 && (
          <button
            type="button" onClick={ticked.length ? () => setSelected(new Set()) : tickAll} disabled={!!busy}
            className="font-black px-4 min-h-[44px] rounded-full border theme-border disabled:opacity-50"
          >
            {ticked.length ? 'Untick all' : tickable.length > MAX_BULK ? `Tick the first ${MAX_BULK}` : `Tick all ${tickable.length}`}
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={160} className="!rounded-2xl" />)}
        </div>
      ) : failed ? (
        <ContentLoadError
          title="Could not load these emails"
          onRetry={() => { setLoaded({ tab: null, drafts: [] }); setReload((n) => n + 1) }}
        />
      ) : visible.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <div className="text-5xl mb-3" aria-hidden="true">📭</div>
          <p className="font-black theme-text">Nothing here</p>
          <p className="theme-text-muted text-sm mt-1">
            {kind ? 'No emails of this kind in this list.' : filter === 'pending' ? 'No emails are waiting for you.' : 'No emails in this list.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((d) => (rejecting[d.id] ? (
            <div key={d.id} role="status" className="flex items-center justify-between gap-3 rounded-2xl border theme-border theme-card p-4">
              <p className="min-w-0 text-sm font-bold theme-text break-words">Rejecting the email to {d.name || d.to}…</p>
              <button type="button" onClick={() => undoReject(d.id)} className="shrink-0 min-h-[44px] rounded-full border theme-border px-5 text-sm font-black">
                Undo
              </button>
            </div>
          ) : (
            <EmailDraftCard
              key={d.id}
              draft={d}
              edit={edits[d.id]}
              busy={busy}
              checked={selected.has(d.id)}
              open={openIds.has(d.id)}
              onOpen={() => toggleOpen(d.id)}
              onToggle={() => toggle(d.id)}
              onEdit={(next) => setEdits((prev) => putEdit(prev, d, next))}
              onUndoEdit={() => dropEdits([d.id])}
              onApprove={() => askApprove(d)}
              onReject={() => reject(d)}
              onTest={() => call(`test:${d.id}`, { op: 'sendTest', id: d.id, ...(edits[d.id] && isEditable(d) ? withEdit(d, edits[d.id]) : {}) },
                (r) => toast.success(`Test copy sent to ${r?.to || 'you'}.`))}
            />
          )))}
        </div>
      )}
      {!loading && !failed && <ShowMore {...more} />}
      {mayHaveMore && !more.left && (
        <div className="text-center">
          <button
            type="button" onClick={() => setPageSize((n) => n + PAGE_SIZE)}
            className="text-sm font-black px-4 min-h-[44px] rounded-full border theme-border hover:theme-bg-subtle"
          >
            Show older emails
          </button>
        </div>
      )}

      {ticked.length > 0 && (
        <div className="sticky bottom-3 z-10 flex justify-center">
          <button
            type="button" onClick={approveTicked} disabled={!!busy}
            className="min-h-[48px] rounded-full bg-green-600 px-6 text-sm font-black text-white shadow-lg disabled:opacity-60"
          >
            {busy === 'bulk' ? 'Sending…' : `Approve & send ${ticked.length} ticked`}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(question)}
        variant="primary"
        title={question?.title}
        message={question?.message}
        confirmLabel={question?.confirmLabel}
        cancelLabel="Not now"
        onCancel={() => setQuestion(null)}
        onConfirm={() => { const { run } = question; setQuestion(null); run() }}
      />
    </div>
  )
}

function groupToast(toast, r) {
  if (!r) return toast.success('Done.')
  if (r.status === 'failed') return toast.error(`${mailErrorWords(r.reason)} Press Send to the rest to try again.`)
  const sent = `Sent to ${people(r.sentNow || 0)}`
  if (r.status === 'sent') return toast.success(`${sent}. Everyone in the group has it now.`)
  return toast.info(`${sent}. ${r.remaining || 0} still to go: press Send to the rest.`)
}
