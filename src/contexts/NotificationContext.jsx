import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from './AuthContext'
import { useToast } from '../shared/components/Toast'
import { onForegroundMessage } from '../services/notifications/fcm'

/**
 * NotificationContext — the client side of the Smart Notification System.
 *
 * Subscribes (live) to the newest page of the signed-in user's notification
 * feed at notifications/{uid}/feed, exposes an exact unread count, pagination
 * for older notifications, and the read / delete mutations the Notification
 * Center calls. Notifications themselves are written server-side by the
 * createNotification Cloud Function — the client only ever flips read/readAt or
 * deletes (matching firestore.rules), it never creates.
 *
 * Mounted in src/main.jsx inside AuthProvider + ToastProvider.
 */

const PAGE_SIZE = 20
// Cap bulk mark-all / delete-all so a single op stays inside one Firestore
// batch. The archival cron keeps per-user volume well under this.
const BULK_CAP = 450
// Bound on removeAll's delete passes. 450 × 12 is far past any real feed,
// and having a bound is what stops a concurrent write turning the loop
// into a spin.
const MAX_CLEAR_PASSES = 12

const NotificationContext = createContext(null)

export function useNotifications() {
  const ctx = useContext(NotificationContext)
  if (!ctx) {
    throw new Error('useNotifications must be used within a <NotificationProvider> (src/main.jsx)')
  }
  return ctx
}

function dedupeById(list) {
  const seen = new Set()
  const out = []
  for (const n of list) {
    if (seen.has(n.id)) continue
    seen.add(n.id)
    out.push(n)
  }
  return out
}

export function NotificationProvider({ children }) {
  const { currentUser, emailVerified } = useAuth()
  const toast = useToast()
  const uid = currentUser?.uid || null

  // The live first page (newest PAGE_SIZE) and any older pages appended via
  // loadMore. Kept separate so a live update to the first page never wipes the
  // older docs the user already scrolled into.
  const [livePage, setLivePage] = useState([])
  const [olderPages, setOlderPages] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  // The live feed failed to load (offline, permissions). Without this an
  // unreadable feed looked exactly like an empty one: "You're all caught up!".
  const [feedError, setFeedError] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [open, setOpen] = useState(false)

  const liveCursorRef = useRef(null) // last QueryDocumentSnapshot of live page
  const olderCursorRef = useRef(null) // last QueryDocumentSnapshot loaded so far
  const unreadTimerRef = useRef(null)

  // Mirrors `uid` for the deferred reads below, which can outlive the account
  // they were scheduled for. Assigned during RENDER rather than in an effect:
  // an effect runs after the async callback may already have resumed, and a
  // guard that compares against a stale value is not a guard.
  //
  // Zambian households commonly share one handset between siblings, so "the
  // account changed while a read was in flight" is an ordinary Tuesday here,
  // not an edge case.
  const uidRef = useRef(uid)
  uidRef.current = uid

  // Live subscription to the newest page. `emailVerified` is a dependency
  // because the rules refuse this read until a new account's address is
  // confirmed, and Firestore never revives a refused listener: without it the
  // bell stayed dead for the rest of a new account's first visit.
  useEffect(() => {
    if (!uid) {
      setLivePage([])
      setOlderPages([])
      setUnreadCount(0)
      setLoading(false)
      setFeedError(false)
      setHasMore(false)
      liveCursorRef.current = null
      olderCursorRef.current = null
      return undefined
    }
    setLoading(true)
    setFeedError(false)
    const q = query(
      collection(db, 'notifications', uid, 'feed'),
      orderBy('createdAt', 'desc'),
      limit(PAGE_SIZE),
    )
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLivePage(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        liveCursorRef.current = snap.docs[snap.docs.length - 1] || null
        // Only the first page can grow the "load more" affordance until the
        // user paginates; once they do, olderCursorRef drives it.
        if (!olderCursorRef.current) setHasMore(snap.size === PAGE_SIZE)
        setFeedError(false)
        setLoading(false)
      },
      (err) => {
        console.warn('[notifications] feed subscribe failed:', err)
        setFeedError(true)
        setLoading(false)
      },
    )
    return () => unsub()
  }, [uid, emailVerified])

  const notifications = useMemo(
    () => dedupeById([...livePage, ...olderPages]),
    [livePage, olderPages],
  )

  // Exact unread count via a server-side aggregation, debounced and refreshed
  // whenever the live page moves (a cheap signal that something changed).
  const refreshUnread = useCallback(() => {
    if (!uid) return
    if (unreadTimerRef.current) clearTimeout(unreadTimerRef.current)
    // The account this count is FOR. clearTimeout on the effect's cleanup only
    // helps while the timer is still pending; once it has fired, the callback
    // is in flight holding this uid in its closure, and nothing recalls it. So
    // the uid is checked twice — before the query is issued, and again after
    // it resolves — and both checks matter for different reasons: the first
    // stops a departed account's query being sent at all, the second stops its
    // answer being written into the session that replaced it.
    const scheduledFor = uid
    unreadTimerRef.current = setTimeout(async () => {
      if (uidRef.current !== scheduledFor) return
      try {
        const snap = await getCountFromServer(
          query(collection(db, 'notifications', scheduledFor, 'feed'), where('read', '==', false)),
        )
        if (uidRef.current !== scheduledFor) return
        setUnreadCount(snap.data().count)
      } catch (err) {
        // Aggregation can fail offline / before the index warms — fall back to
        // counting what we have loaded.
        if (uidRef.current !== scheduledFor) return
        setUnreadCount((prev) => {
          const loaded = dedupeById([...livePage, ...olderPages]).filter((n) => !n.read).length
          return loaded || prev
        })
      }
    }, 500)
  }, [uid, livePage, olderPages])

  useEffect(() => {
    refreshUnread()
    return () => {
      if (unreadTimerRef.current) clearTimeout(unreadTimerRef.current)
    }
  }, [refreshUnread])

  // Foreground FCM → toast. The in-app doc is already written server-side, so
  // the live listener updates the bell/list; the toast is just the in-focus
  // surface (the OS won't render a notification while the tab is focused).
  useEffect(() => {
    if (!uid) return undefined
    const unsub = onForegroundMessage((payload) => {
      const n = (payload && (payload.notification || payload.data)) || {}
      const title = n.title || ''
      const body = n.body || ''
      if (title || body) toast(title && body ? `${title} — ${body}` : title || body)
    })
    return () => {
      try {
        if (typeof unsub === 'function') unsub()
      } catch {
        /* no-op */
      }
    }
  }, [uid, toast])

  const loadMore = useCallback(async () => {
    if (!uid || !hasMore) return
    const cursor = olderCursorRef.current || liveCursorRef.current
    if (!cursor) return
    // Same rule as refreshUnread, and the stakes are higher here: this resolves
    // with notification BODIES rather than a count, so a page that lands after
    // an account switch would render one child's notifications inside another
    // child's session.
    const scheduledFor = uid
    try {
      const snap = await getDocs(
        query(
          collection(db, 'notifications', scheduledFor, 'feed'),
          orderBy('createdAt', 'desc'),
          startAfter(cursor),
          limit(PAGE_SIZE),
        ),
      )
      if (uidRef.current !== scheduledFor) return
      setOlderPages((prev) =>
        dedupeById([...prev, ...snap.docs.map((d) => ({ id: d.id, ...d.data() }))]),
      )
      const newCursor = snap.docs[snap.docs.length - 1]
      // loadMore is serialised by the hasMore guard + single trigger, and the
      // account check above has already returned if this page belongs to a
      // departed session.
      // eslint-disable-next-line require-atomic-updates
      if (newCursor) olderCursorRef.current = newCursor
      setHasMore(snap.size === PAGE_SIZE)
    } catch (err) {
      console.warn('[notifications] loadMore failed:', err)
    }
  }, [uid, hasMore])

  const markRead = useCallback(
    async (id) => {
      if (!uid || !id) return
      const target = notifications.find((n) => n.id === id)
      if (!target || target.read) return
      // Optimistic.
      setLivePage((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
      setOlderPages((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
      setUnreadCount((c) => Math.max(0, c - 1))
      try {
        await updateDoc(doc(db, 'notifications', uid, 'feed', id), {
          read: true,
          readAt: serverTimestamp(),
        })
      } catch (err) {
        console.warn('[notifications] markRead failed:', err)
      }
      // Reconcile against the server either way (corrects any optimistic drift).
      refreshUnread()
    },
    [uid, notifications, refreshUnread],
  )

  const markAllRead = useCallback(async () => {
    if (!uid) return
    try {
      const snap = await getDocs(
        query(
          collection(db, 'notifications', uid, 'feed'),
          where('read', '==', false),
          limit(BULK_CAP),
        ),
      )
      if (snap.empty) return
      const batch = writeBatch(db)
      snap.docs.forEach((d) => batch.update(d.ref, { read: true, readAt: serverTimestamp() }))
      await batch.commit()
      setLivePage((prev) => prev.map((n) => ({ ...n, read: true })))
      setOlderPages((prev) => prev.map((n) => ({ ...n, read: true })))
      setUnreadCount(0)
    } catch (err) {
      console.warn('[notifications] markAllRead failed:', err)
      toast.error('Could not mark all as read. Please try again.')
    }
  }, [uid, toast])

  const remove = useCallback(
    async (id) => {
      if (!uid || !id) return
      setLivePage((prev) => prev.filter((n) => n.id !== id))
      setOlderPages((prev) => prev.filter((n) => n.id !== id))
      try {
        await deleteDoc(doc(db, 'notifications', uid, 'feed', id))
        refreshUnread()
      } catch (err) {
        console.warn('[notifications] remove failed:', err)
        toast.error('Could not delete that notification.')
      }
    },
    [uid, refreshUnread, toast],
  )

  /**
   * Clear the whole feed.
   *
   * Batched in passes rather than one capped read. A single
   * `limit(BULK_CAP)` deleted at most 450 documents and then emptied the
   * local state anyway, so a learner with more than that saw "cleared",
   * and the remainder reappeared on the next load — a button that looks
   * broken while having worked partially. The loop is bounded so a
   * pathological feed cannot spin forever; if it hits the bound, what is
   * left is genuinely left rather than reported as gone.
   */
  const removeAll = useCallback(async () => {
    if (!uid) return
    try {
      let cleared = 0
      for (let pass = 0; pass < MAX_CLEAR_PASSES; pass += 1) {
        const snap = await getDocs(
          query(collection(db, 'notifications', uid, 'feed'), limit(BULK_CAP)),
        )
        if (snap.empty) break
        const batch = writeBatch(db)
        snap.docs.forEach((d) => batch.delete(d.ref))
        await batch.commit()
        cleared += snap.size
        if (snap.size < BULK_CAP) break
      }
      if (cleared === 0) return
      setLivePage([])
      setOlderPages([])
      setUnreadCount(0)
      olderCursorRef.current = null
      setHasMore(false)
    } catch (err) {
      console.warn('[notifications] removeAll failed:', err)
      toast.error('Could not clear notifications. Please try again.')
      // The local state is deliberately NOT emptied on failure: showing an
      // empty feed for notifications still sitting in Firestore is the one
      // outcome worse than the error itself.
    }
  }, [uid, toast])

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      loading,
      feedError,
      hasMore,
      open,
      setOpen,
      loadMore,
      markRead,
      markAllRead,
      remove,
      removeAll,
    }),
    [notifications, unreadCount, loading, feedError, hasMore, open, loadMore, markRead, markAllRead, remove, removeAll],
  )

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}
