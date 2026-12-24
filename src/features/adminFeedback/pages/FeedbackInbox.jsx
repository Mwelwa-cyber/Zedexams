import { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  collection, query, orderBy, limit, onSnapshot,
  doc, updateDoc, serverTimestamp,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import Button from '../../../shared/components/Button'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import Skeleton from '../../../shared/components/Skeleton'
import { useToast } from '../../../shared/components/Toast'
import { settleBlind } from '../../../shared/utils/liveList'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { FEEDBACK_TYPES, FEEDBACK_STATUSES, STUDIO_FEEDBACK_TYPE } from '../../feedback'
import ReplyPanel from '../components/ReplyPanel'
import { STUDIO_FEEDBACK_RATING_LABELS, studioToolLabel } from '../../studioFeedback'

// Private inbox for the learner/teacher suggestion box. Admins read every
// submission (per firestore.rules) and move each one through new → planned
// → done / declined. Submitters never see this surface or each other's
// requests.

// The box's own types plus teachers' one-off studio ratings
// (features/studioFeedback), which arrive with a tool and a 1–5 rating.
const INBOX_TYPES = [...FEEDBACK_TYPES, STUDIO_FEEDBACK_TYPE]

const TYPE_META = Object.fromEntries(
  INBOX_TYPES.map((t) => [t.value, { emoji: t.label.split(' ')[0], label: t.label.replace(/^\S+\s/, '') }]),
)

function studioRatingLine(item) {
  if (item.type !== 'studio') return ''
  const parts = [studioToolLabel(item.tool)]
  if (Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5) {
    parts.push(`${STUDIO_FEEDBACK_RATING_LABELS[item.rating - 1]} (${item.rating} of 5)`)
  }
  return parts.join(' · ')
}

const STATUS_STYLES = {
  new:      'bg-yellow-100 text-yellow-700',
  planned:  'bg-blue-100 text-blue-700',
  done:     'bg-green-100 text-green-700',
  declined: 'bg-gray-200 text-gray-600',
}

const STATUS_LABELS = {
  new: 'New', planned: 'Planned', done: 'Done', declined: 'Declined',
}

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function FeedbackCard({ item, onSetStatus, busy }) {
  const meta = TYPE_META[item.type] || { emoji: '💬', label: item.type }
  return (
    <div className="bg-white rounded-2xl border theme-border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 bg-gray-50 border theme-border rounded-xl flex items-center justify-center text-xl flex-shrink-0" aria-hidden="true">
          {meta.emoji}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-black theme-text text-sm whitespace-pre-wrap break-words">{item.message}</p>
          {item.type === 'studio' && (
            <p className="text-xs font-bold text-amber-700 mt-1" data-testid="studio-rating-line">{studioRatingLine(item)}</p>
          )}
          <div className="flex gap-1.5 mt-2 flex-wrap items-center">
            <span className="text-xs theme-text-muted font-bold">{meta.label}</span>
            {item.role && <span className="bg-violet-100 text-violet-700 text-xs font-bold px-2 py-0.5 rounded-full capitalize">{item.role}</span>}
            <span className={`text-xs font-black px-2 py-0.5 rounded-full ${STATUS_STYLES[item.status] || STATUS_STYLES.new}`}>
              {STATUS_LABELS[item.status] || STATUS_LABELS.new}
            </span>
            <span className="text-xs theme-text-muted">{fmt(item.createdAt)}</span>
          </div>
          {(item.name || item.email) && (
            <p className="text-xs theme-text-muted mt-1.5">
              From <span className="font-bold">{item.name || 'Unknown'}</span>
              {item.email && (
                <> · <a className="underline theme-accent-text" href={`mailto:${item.email}`}>{item.email}</a></>
              )}
              {item.context && <> · <span className="theme-text-muted">{item.context}</span></>}
            </p>
          )}
        </div>
      </div>

      <ReplyPanel item={item} kind="feedback" />

      <div className="flex flex-wrap gap-2">
        {FEEDBACK_STATUSES.filter((s) => s !== (item.status || 'new')).map((s) => (
          <Button key={s} size="sm" className="!min-h-[44px]" variant="secondary" disabled={busy} onClick={() => onSetStatus(item, s)}>
            Mark {STATUS_LABELS[s].toLowerCase()}
          </Button>
        ))}
      </div>
    </div>
  )
}

export default function FeedbackInbox() {
  const { currentUser } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  // The filters live in the address. New first: that is what still needs a look.
  const statusFilter = params.get('status') || 'new'
  const typeFilter = params.get('type') || 'all'
  const put = (key, value, usual) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    if (value === usual) next.delete(key)
    else next.set(key, value)
    return next
  }, { replace: true })

  useEffect(() => {
    setLoading(true)
    setLoadFailed(false)
    const q = query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(300))
    // Offline, the listener does not fail: it answers from the device's own
    // copy, which may hold nothing. That is not an empty inbox.
    const list = settleBlind((snap) => {
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLoadFailed(false)
      setLoading(false)
    }, () => { setLoadFailed(true); setLoading(false) })
    const stop = onSnapshot(q, { includeMetadataChanges: true }, list.next, (err) => {
      console.error('Feedback inbox load failed', err)
      list.stop()
      setLoadFailed(true)
      setLoading(false)
    })
    return () => { list.stop(); stop() }
  }, [reloadKey])

  const setStatus = useCallback(async (item, status) => {
    setBusy(true)
    try {
      await updateDoc(doc(db, 'feedback', item.id), {
        status,
        reviewedAt: serverTimestamp(),
        reviewedBy: currentUser?.uid || null,
      })
      toast.success(`Marked ${STATUS_LABELS[status].toLowerCase()}`)
    } catch {
      toast.error('That did not save. Try again.')
    }
    setBusy(false)
  }, [currentUser?.uid, toast])

  const filtered = useMemo(() => items.filter((it) =>
    (statusFilter === 'all' || (it.status || 'new') === statusFilter) &&
    (typeFilter === 'all' || it.type === typeFilter),
  ), [items, statusFilter, typeFilter])

  const { shown, more } = useShowMore(filtered, 30, `${statusFilter}|${typeFilter}`)
  const newCount = useMemo(() => items.filter((it) => (it.status || 'new') === 'new').length, [items])

  return (
    <div className="space-y-5">
      <SeoHelmet title="Suggestions & requests" noIndex />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black theme-text">Suggestions &amp; requests</h1>
          <p className="theme-text-muted text-sm mt-0.5">What learners and teachers ask for. Open the reply on one to answer it by email.</p>
        </div>
        {!loading && !loadFailed && (
          <span className={`shrink-0 whitespace-nowrap text-sm font-black px-3 py-1.5 rounded-full ${newCount > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'}`}>
            {newCount} new
          </span>
        )}
      </div>

      {/* Filters */}
      <div className="space-y-2 text-sm">
        <FilterRow
          label="Status"
          value={statusFilter}
          onChange={(v) => put('status', v, 'new')}
          options={[['all', 'All'], ...FEEDBACK_STATUSES.map((s) => [s, STATUS_LABELS[s]])]}
        />
        <FilterRow
          label="Type"
          value={typeFilter}
          onChange={(v) => put('type', v, 'all')}
          options={[['all', 'All'], ...INBOX_TYPES.map((t) => [t.value, t.label])]}
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={120} className="!rounded-2xl" />)}
        </div>
      ) : loadFailed && items.length === 0 ? (
        <ContentLoadError title="Could not load suggestions" message="Check your connection and try again." onRetry={() => setReloadKey((k) => k + 1)} />
      ) : filtered.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <p className="font-bold theme-text">
            {items.length === 0 ? 'No suggestions have come in yet.'
              : statusFilter === 'new' && typeFilter === 'all' ? 'No new suggestions. You have looked at them all.'
                : 'No suggestions match these filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((item) => (
            <FeedbackCard key={item.id} item={item} onSetStatus={setStatus} busy={busy} />
          ))}
          <ShowMore {...more} />
        </div>
      )}
    </div>
  )
}

function FilterRow({ label, value, onChange, options }) {
  return (
    <div className="flex items-center gap-2 flex-wrap" role="group" aria-label={label}>
      <span className="w-full font-bold theme-text sm:w-auto">{label}</span>
      {options.map(([val, lbl]) => (
        <button
          key={val}
          type="button"
          onClick={() => onChange(val)}
          aria-pressed={value === val}
          className={`min-h-[44px] rounded-full border px-4 font-bold ${
            value === val ? 'border-emerald-700 bg-emerald-700 text-white' : 'theme-border theme-text'
          }`}
        >
          {lbl}
        </button>
      ))}
    </div>
  )
}
