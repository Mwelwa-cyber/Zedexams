import { useCallback, useEffect, useRef, useState } from 'react'
import {
  collection, addDoc, updateDoc, deleteDoc, doc, getDocs, orderBy, query, serverTimestamp,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import { useToast } from '../../../shared/components/Toast'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek'
import AnnouncementBar from '../components/AnnouncementBar'
import { BODY_MAX, TITLE_MAX, hasEnded } from '../lib/announcementCore'
import { AUDIENCES, LOOKS, audienceLabel, dayWords, lookLabel } from '../lib/announcementWords'

const LABEL = 'mb-1 block text-sm font-bold theme-text'
const INPUT = 'theme-input min-h-[44px] w-full rounded-xl border theme-border px-3 py-2.5 text-base'
const EMPTY = { title: '', body: '', severity: 'info', audience: 'all', active: true, showUntil: '' }

function fmt(ts) {
  const d = ts?.toDate?.() ?? (ts ? new Date(ts) : null)
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
}

function Counter({ length, max }) {
  return <span className={`text-sm ${length > max ? 'font-bold text-red-700' : 'theme-text-muted'}`}>{length} of {max} letters</span>
}

function LastDay({ id, value, onChange }) {
  return (
    <div>
      <label className={LABEL} htmlFor={id}>Last day to show it <span className="font-normal theme-text-muted">(you can leave this empty)</span></label>
      <input id={id} type="date" min={lusakaDayString(new Date())} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} />
    </div>
  )
}

/** The last look before everybody sees it: the real bar, who gets it, and until when. */
function GoLiveDialog({ item, busy, onConfirm, onCancel }) {
  const [showUntil, setShowUntil] = useState(hasEnded(item) ? '' : item.showUntil || '')
  return (
    <ConfirmDialog
      open
      title="Show this now?"
      message={(
        <div className="space-y-3">
          <div className="overflow-hidden rounded-lg" data-testid="announcement-preview"><AnnouncementBar item={item} /></div>
          <p><strong className="theme-text">{item.audience && item.audience !== 'all' ? audienceLabel(item.audience) : 'Everybody, including visitors who are not signed in,'}</strong> will see this at the top of every page straight away.</p>
          {!item.notificationsFannedOut && <p>They also get it once in their notifications. That cannot be taken back.</p>}
          <LastDay id="live-last-day" value={showUntil} onChange={setShowUntil} />
        </div>
      )}
      confirmLabel="Show it"
      cancelLabel="Go back"
      variant="primary"
      loading={busy}
      onConfirm={() => onConfirm(showUntil)}
      onCancel={onCancel}
    />
  )
}

export default function AnnouncementsAdmin() {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [base, setBase] = useState(EMPTY) // the form as it was opened
  const [editing, setEditing] = useState(null) // the announcement being changed
  const [busy, setBusy] = useState(false)
  // { type: 'live', item } | { type: 'delete', item } | { type: 'switch', item }
  const [asking, setAsking] = useState(null)
  const formRef = useRef(null)
  const titleRef = useRef(null)

  const dirty = JSON.stringify(form) !== JSON.stringify(base)
  const tooLong = form.title.length > TITLE_MAX || form.body.length > BODY_MAX

  const reload = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(db, 'announcements'), orderBy('createdAt', 'desc')))
      // With no connection the device may hold only some of them.
      if (snap.metadata?.fromCache) throw new Error('No connection.')
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLoadFailed(false)
    } catch (e) {
      console.error('announcements load:', e)
      setLoadFailed(true)
    }
    setLoading(false)
  }, [])
  useEffect(() => { reload() }, [reload])

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  function openForm(item) {
    const next = item ? {
      title: item.title || '',
      body: item.body || '',
      severity: item.severity || 'info',
      audience: item.audience || 'all',
      active: Boolean(item.active) && !hasEnded(item),
      showUntil: item.showUntil || '',
    } : EMPTY
    setEditing(item)
    setForm(next)
    setBase(next)
    setAsking(null)
    if (item) {
      setTimeout(() => {
        titleRef.current?.focus({ preventScroll: true })
        formRef.current?.scrollIntoView?.({ block: 'start' })
      }, 0)
    }
  }

  async function run(fn, done) {
    setBusy(true)
    try {
      await fn()
      toast.success(done)
      setAsking(null)
      reload()
      return true
    } catch {
      toast.error('That did not save. Try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function save(showUntil) {
    const payload = {
      title: form.title.trim(),
      body: form.body.trim(),
      severity: form.severity,
      audience: form.audience,
      active: form.active,
      showUntil: showUntil || null,
      updatedAt: serverTimestamp(),
      createdBy: currentUser?.uid || null,
    }
    const saved = await run(
      () => (editing
        ? updateDoc(doc(db, 'announcements', editing.id), payload)
        : addDoc(collection(db, 'announcements'), { ...payload, createdAt: serverTimestamp() })),
      form.active ? 'Saved. People can see it now.' : 'Saved. Nobody sees it until you press Show.',
    )
    if (saved) openForm(null)
  }

  function submit(e) {
    e.preventDefault()
    if (!form.title.trim()) { toast.error('Write a title first.'); titleRef.current?.focus(); return }
    if (tooLong) { toast.error('Make it shorter. Look at the red number.'); return }
    if (form.active) setAsking({ type: 'live', item: { ...form, notificationsFannedOut: editing?.notificationsFannedOut, title: form.title.trim(), body: form.body.trim() } })
    else save(form.showUntil)
  }

  const goLive = (showUntil) => (asking.item.id
    ? run(() => updateDoc(doc(db, 'announcements', asking.item.id), { active: true, showUntil: showUntil || null }), 'People can see it now.')
    : save(showUntil))

  const stop = (item) => run(() => updateDoc(doc(db, 'announcements', item.id), { active: false }), 'Stopped. Nobody sees it any more.')

  async function remove() {
    const { item } = asking
    const gone = await run(() => deleteDoc(doc(db, 'announcements', item.id)), 'Deleted.')
    if (gone && editing?.id === item.id) openForm(null)
  }

  return (
    <div className="space-y-5">
      <LeaveGuard when={dirty} />
      <PageHeader
        eyebrow="Operations"
        title="Announcements"
        description="A short message in a bar at the top of every page. Keep it to one or two sentences: most people read it on a phone."
      />

      <div ref={formRef} className="scroll-mt-24">
        <Card variant="elevated" size="md">
          <form onSubmit={submit} className="space-y-4">
            <h2 className="break-words text-base font-black theme-text">{editing ? `Editing: ${editing.title}` : 'New announcement'}</h2>
            <div>
              <label className={LABEL} htmlFor="ann-title">Title</label>
              <input id="ann-title" ref={titleRef} value={form.title} onChange={(e) => set('title', e.target.value)} className={INPUT} placeholder="e.g. ZedExams is closed for repairs on Friday" />
              <Counter length={form.title.length} max={TITLE_MAX} />
            </div>
            <div>
              <label className={LABEL} htmlFor="ann-body">Message <span className="font-normal theme-text-muted">(you can leave this empty)</span></label>
              <textarea id="ann-body" value={form.body} onChange={(e) => set('body', e.target.value)} rows={3} className={INPUT} />
              <Counter length={form.body.length} max={BODY_MAX} />
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={LABEL} htmlFor="ann-look">What kind of message</label>
                <select id="ann-look" value={form.severity} onChange={(e) => set('severity', e.target.value)} className={INPUT}>
                  {LOOKS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className={LABEL} htmlFor="ann-who">Who sees it</label>
                <select id="ann-who" value={form.audience} onChange={(e) => set('audience', e.target.value)} className={INPUT}>
                  {AUDIENCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </div>
              <LastDay id="ann-last-day" value={form.showUntil} onChange={(v) => set('showUntil', v)} />
            </div>
            {(form.title || form.body) && (
              <div>
                <p className={LABEL}>How it looks</p>
                <div className="overflow-hidden rounded-lg"><AnnouncementBar item={form} /></div>
              </div>
            )}
            <label className="flex min-h-[44px] items-center gap-3 text-sm font-bold theme-text">
              <input type="checkbox" className="h-5 w-5" checked={form.active} onChange={(e) => set('active', e.target.checked)} />
              Show it as soon as I save
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={busy}>{form.active ? 'Save and show' : 'Save, do not show yet'}</Button>
              {editing && <Button variant="secondary" disabled={busy} onClick={() => openForm(null)}>Stop editing</Button>}
            </div>
          </form>
        </Card>
      </div>

      <section aria-label="All announcements" className="space-y-3">
        <h2 className="text-base font-black theme-text">All announcements</h2>
        {loading ? <p className="py-6 text-center text-sm theme-text-muted">Loading…</p>
          : loadFailed && items.length === 0 ? <ContentLoadError title="Could not load the announcements" message="Check your connection and try again." onRetry={() => { setLoading(true); reload() }} />
            : items.length === 0 ? <p className="py-6 text-center text-sm theme-text-muted">No announcements yet.</p>
              : items.map((item) => {
                const ended = item.active && hasEnded(item)
                const live = item.active && !ended
                return (
                  <Card key={item.id} variant="flat" size="md">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="min-w-0">
                        <p className="break-words font-black theme-text">
                          {item.title}
                          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${live ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                            {live ? 'Showing now' : ended ? 'Ended' : 'Not showing'}
                          </span>
                        </p>
                        {item.body && <p className="whitespace-pre-line break-words text-sm theme-text-muted">{item.body}</p>}
                        {ended && <p className="mt-1 text-sm theme-text-muted">Its last day has passed. An old phone app can still show it for a few hours. Press Stop showing to end it there now.</p>}
                        <p className="mt-1 text-sm theme-text-muted">
                          {[fmt(item.createdAt), audienceLabel(item.audience), lookLabel(item.severity), item.showUntil && `Last day ${dayWords(item.showUntil)}`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button variant="secondary" size="sm" className="!min-h-[44px]" disabled={busy} onClick={() => (item.active ? stop(item) : setAsking({ type: 'live', item }))}>{item.active ? 'Stop showing' : 'Show'}</Button>
                        <Button variant="secondary" size="sm" className="!min-h-[44px]" disabled={busy} onClick={() => (dirty ? setAsking({ type: 'switch', item }) : openForm(item))}>Edit</Button>
                        <Button variant="secondary" size="sm" className="!min-h-[44px]" disabled={busy} onClick={() => setAsking({ type: 'delete', item })}>Delete</Button>
                      </div>
                    </div>
                  </Card>
                )
              })}
      </section>

      {asking?.type === 'live' && <GoLiveDialog item={asking.item} busy={busy} onConfirm={goLive} onCancel={() => setAsking(null)} />}
      <ConfirmDialog
        open={asking?.type === 'delete'}
        title="Delete this announcement?"
        message={<><strong className="theme-text">{asking?.item.title}</strong> is removed for everybody. This cannot be undone.</>}
        confirmLabel="Delete"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking?.type === 'switch'}
        title="Leave what you typed?"
        message="The announcement in the form is not saved. If you open another one it is lost."
        confirmLabel="Open the other one"
        cancelLabel="Stay here"
        emphasis="cancel"
        onConfirm={() => openForm(asking.item)}
        onCancel={() => setAsking(null)}
      />
    </div>
  )
}
