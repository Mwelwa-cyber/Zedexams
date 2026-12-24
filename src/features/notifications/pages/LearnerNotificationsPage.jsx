// src/features/notifications/pages/LearnerNotificationsPage.jsx
//
// /notifications — the prototype-v6 learner notification centre (learner
// redesign step 10), a full-screen view inside the learner shell (the
// mockup keeps the four-tab nav visible). The topbar bell lands here.
//
// It is a THIN VIEW over the existing notification system: the docs live
// in notifications/{uid}/feed (server-written only), the one app-wide
// listener lives in NotificationProvider, and read-state mutations go
// through the context's markRead; "Clear all" goes through removeAll.
// A message that opens a page is a button with an arrow. One that opens nothing
// is a plain card: it marks itself read once it has been on screen.
// The overlay
// NotificationCenter remains for the teacher/admin shells.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import '../../../shared/styles/learnerTheme.css'
import '../learnerNotifications.css'
import { useNotifications } from '../../../contexts/NotificationContext'
import { relativeTime } from '../lib/notificationIcons'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'

// Per-category tile: emoji + the mockup's soft radial gradients.
const CATEGORY_TILE = {
  learning: { emoji: '🧠', cls: 'lhx-ni-quiz' },
  lessonPlans: { emoji: '📘', cls: 'lhx-ni-duel' },
  assessments: { emoji: '📅', cls: 'lhx-ni-exam' },
  payments: { emoji: '💳', cls: 'lhx-ni-ok' },
  account: { emoji: '✅', cls: 'lhx-ni-ok' },
  system: { emoji: '⚙️', cls: 'lhx-ni-streak' },
  announcements: { emoji: '📣', cls: 'lhx-ni-badge' },
}
const tileFor = (category) => CATEGORY_TILE[category] || { emoji: '🔔', cls: 'lhx-ni-quiz' }

function startOfToday(now = new Date()) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function toMillis(ts) {
  if (!ts) return 0
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (typeof ts.seconds === 'number') return ts.seconds * 1000
  return 0
}

/** The page a message opens, or null. */
function linkOf(n) {
  const url = n?.action?.url
  return typeof url === 'string' && url.startsWith('/') ? url : null
}

// Long enough to have been seen, and for the "new" mark to have been noticed.
const SEEN_MS = 3000

function NotifCard({ n, onOpen }) {
  const tile = tileFor(n.category)
  const cls = `lhx-notif-item ${n.read ? '' : 'is-unread'}`
  const inside = (
    <>
      <span className={`lhx-notif-ic ${tile.cls}`} aria-hidden="true">{tile.emoji}</span>
      <span className="lhx-notif-body">
        <span className="lhx-notif-title" style={{ display: 'block' }}>{n.title}</span>
        {n.body && <span className="lhx-notif-text" style={{ display: 'block' }}>{n.body}</span>}
        <span className="lhx-notif-time" style={{ display: 'block' }}>{relativeTime(n.createdAt)}</span>
      </span>
    </>
  )
  if (!linkOf(n)) return <div className={`${cls} is-plain`}>{inside}</div>
  return (
    <button type="button" className={cls} onClick={() => onOpen(n)}>
      {inside}
      <ChevronRight className="lhx-notif-go" size={20} aria-hidden="true" />
    </button>
  )
}

export default function LearnerNotificationsPage() {
  const navigate = useNavigate()
  const back = useBackTo('/dashboard')
  const {
    notifications, loading, feedError, hasMore, loadMore, markRead, removeAll,
  } = useNotifications()

  // "Clear all" DELETES the feed, and there is no undo. The prototype
  // fires it on one tap — it can afford to, because its own "Show demo
  // notifications" button puts everything back. The real app has no such
  // button, so the control asks once. It is still a single control in the
  // same place, not a modal: one deliberate beat, then it does exactly
  // what the mockup does.
  const [confirming, setConfirming] = useState(false)
  const confirmTimer = useRef(null)
  useEffect(() => () => clearTimeout(confirmTimer.current), [])

  const clearAll = () => {
    if (!confirming) {
      setConfirming(true)
      clearTimeout(confirmTimer.current)
      confirmTimer.current = setTimeout(() => setConfirming(false), 4000)
      return
    }
    clearTimeout(confirmTimer.current)
    setConfirming(false)
    removeAll()
  }

  // A plain function, not a component: a component declared in the render
  // body is a new type on every render, so React unmounts and remounts it
  // — which would drop keyboard focus the moment the label changes to
  // "Tap again to clear", i.e. exactly when focus matters most.
  const clearAllButton = () => (
    <button type="button" className={`lhx-btn lhx-btn-sm ${confirming ? 'lhx-btn-danger' : 'lhx-btn-quiet'}`} onClick={clearAll}>
      {confirming ? 'Tap again to clear' : 'Clear all'}
    </button>
  )

  const { today, earlier } = useMemo(() => {
    const cutoff = startOfToday()
    const t = []
    const e = []
    for (const n of notifications || []) {
      (toMillis(n.createdAt) >= cutoff ? t : e).push(n)
    }
    return { today: t, earlier: e }
  }, [notifications])

  function openNotification(n) {
    if (!n.read) markRead(n.id)
    const url = linkOf(n)
    if (url) navigate(url)
  }

  // Nothing to tap on a plain card, so being shown is what marks it read.
  const seenKey = (notifications || []).filter((n) => !n.read && !linkOf(n)).map((n) => n.id).join('|')
  const markReadRef = useRef(markRead)
  useEffect(() => { markReadRef.current = markRead })
  useEffect(() => {
    if (!seenKey) return undefined
    const id = setTimeout(() => seenKey.split('|').forEach((one) => markReadRef.current(one)), SEEN_MS)
    return () => clearTimeout(id)
  }, [seenKey])

  const empty = !loading && (notifications || []).length === 0

  return (
    <div className="lhx-stack">
      <SeoHelmet title="Notifications" path="/notifications" noIndex />
      <LearnerPageTop back={back} title="Notifications" />

      {loading ? (
        <LearnerLoading shape="list" label="Loading your messages…" />
      ) : empty && feedError ? (
        // A feed that failed to load is not an empty one — never tell a
        // learner they are "all caught up" when we simply couldn't look.
        <div className="lhx-card" role="alert" style={{ padding: 24, textAlign: 'center' }}>
          <p className="lhx-back-title" style={{ fontSize: 16 }}>Notifications couldn&rsquo;t load</p>
          <p className="lhx-notif-text">Check your connection — they&rsquo;ll appear here once you&rsquo;re back online.</p>
        </div>
      ) : empty ? (
        <div className="lhx-card" style={{ padding: 24, textAlign: 'center' }}>
          <img
            src="/images/characters/poses/zed-celebrate.webp"
            alt=""
            aria-hidden="true"
            style={{ width: 90, height: 112, objectFit: 'contain', margin: '0 auto 10px' }}
          />
          <p className="lhx-back-title" style={{ fontSize: 16 }}>You&rsquo;re all caught up!</p>
          <p className="lhx-notif-text">
            No new notifications right now. We&rsquo;ll ping you when there&rsquo;s something new.
          </p>
        </div>
      ) : (
        <>
          {today.length > 0 && (
            <section aria-label="Today">
              <div className="lhx-notif-head-row">
                <div style={{ fontSize: '12.5px', color: 'var(--lhx-muted)', fontWeight: 800 }}>Today</div>
                {clearAllButton()}
              </div>
              <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                {today.map((n) => <NotifCard key={n.id} n={n} onOpen={openNotification} />)}
              </div>
            </section>
          )}

          {earlier.length > 0 && (
            <section aria-label="Earlier">
              <div className="lhx-notif-head-row">
                <div style={{ fontSize: '12.5px', color: 'var(--lhx-muted)', fontWeight: 800 }}>Earlier</div>
                {today.length === 0 && clearAllButton()}
              </div>
              <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                {earlier.map((n) => <NotifCard key={n.id} n={n} onOpen={openNotification} />)}
              </div>
            </section>
          )}

          {hasMore && (
            <button
              type="button"
              className="lhx-btn lhx-btn-second lhx-btn-block"
              onClick={loadMore}
            >
              Show earlier notifications
            </button>
          )}
        </>
      )}
    </div>
  )
}
