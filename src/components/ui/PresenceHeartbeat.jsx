/**
 * PresenceHeartbeat — headless. While someone is signed in and the tab is in
 * view, stamps presence/{uid}.lastActiveAt every couple of minutes so admins
 * can see who is online now (Admin › Users › Online now).
 *
 * Stamps once on sign-in, then every PRESENCE_HEARTBEAT_MS while visible, and
 * again when the tab comes back into view. A hidden tab stamps nothing, so a
 * forgotten background tab does not keep someone "online" all day. Signed-out
 * visitors stamp nothing. Never throws (services/presence is best-effort).
 */
import { useEffect, useRef } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { markPresent } from '../../services/presence'
import { PRESENCE_HEARTBEAT_MS, shouldBeat } from '../../shared/utils/presenceCore'

function tabVisible() {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

export default function PresenceHeartbeat() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const lastBeatRef = useRef(null)

  useEffect(() => {
    if (!uid) return undefined
    lastBeatRef.current = null
    const beat = () => {
      const now = Date.now()
      if (!shouldBeat({ lastBeatAt: lastBeatRef.current, now, visible: tabVisible() })) return
      lastBeatRef.current = now
      markPresent(uid)
    }
    beat()
    const timer = setInterval(beat, PRESENCE_HEARTBEAT_MS)
    const onVisible = () => { if (tabVisible()) beat() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid])

  return null
}
