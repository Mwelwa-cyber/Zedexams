import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { hasEnded } from '../lib/announcementCore'
import AnnouncementBar from './AnnouncementBar'

const AUDIENCE_BY_ROLE = {
  admin: ['all', 'admins'],
  superAdmin: ['all', 'admins'],
  teacher: ['all', 'teachers'],
  learner: ['all', 'learners'],
  student: ['all', 'learners'],
}

/** Joining and setting up: the notice waits, and still shows on Home later. */
const QUIET_PATHS = /^\/(?:register|verify-email|auth\/action|setup)(?:\/|$)/

/**
 * Which notices this person has closed, on the device for good. It was the
 * tab's own storage, which the Android app starts empty every time it opens,
 * so a closed notice came back each day.
 */
const DISMISSED_KEY = 'zedAnnouncementsDismissed'

function readDismissed() {
  try { return JSON.parse(localStorage.getItem(DISMISSED_KEY) || '{}') || {} } catch { return {} }
}

export default function AnnouncementBanner() {
  const { pathname } = useLocation()
  const { userProfile } = useAuth()
  const [items, setItems] = useState([])
  const [dismissed, setDismissed] = useState(readDismissed)

  useEffect(() => {
    // Listen to all active announcements — Firestore rules allow public reads
    // (or for any signed-in user). We filter audience client-side because
    // the matching audience depends on the viewer's role which may change.
    const unsub = onSnapshot(
      query(collection(db, 'announcements'), where('active', '==', true)),
      snap => setItems(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      err => { console.warn('announcement subscribe:', err) },
    )
    return () => unsub()
  }, [])

  function dismiss(id) {
    const next = { ...dismissed, [id]: true }
    setDismissed(next)
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(next)) } catch { /* noop */ }
  }

  const audience = userProfile?.role ? AUDIENCE_BY_ROLE[userProfile.role] || ['all'] : ['all']
  const visible = items
    .filter(it => audience.includes(it.audience || 'all'))
    .filter(it => !dismissed[it.id] && !hasEnded(it))

  if (visible.length === 0 || QUIET_PATHS.test(pathname)) return null

  return visible.slice(0, 2).map(it => (
    <AnnouncementBar key={it.id} item={it} onDismiss={() => dismiss(it.id)} />
  ))
}
