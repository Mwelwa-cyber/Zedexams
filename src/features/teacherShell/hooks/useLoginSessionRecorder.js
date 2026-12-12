import { useEffect } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { HEARTBEAT_MS } from '../../../shared/utils/loginSessionCore'

// Mounted once by TeacherLayout: records this sign-in for Settings › Security's
// Active devices / Login history, keeps `lastSeenAt` fresh while the app is
// open, and signs this device out if another of the teacher's devices removes
// it. Everything is best-effort — a failure here is a missing row in a list,
// never a broken session — so nothing is surfaced and nothing is thrown.
//
// The service is imported lazily, inside the same try/catch as everything else,
// so that merely RENDERING the teacher shell never loads Firebase: a spec (or a
// build) without a Firebase config degrades to "no record" instead of crashing
// every page that mounts the layout.
export default function useLoginSessionRecorder() {
  const { currentUser, logout } = useAuth()
  const uid = currentUser?.uid || null
  const signInTime = currentUser?.metadata?.lastSignInTime || ''

  useEffect(() => {
    if (!uid || !currentUser) return undefined
    let cancelled = false
    let unwatch = () => {}
    let watchedId = null

    const sync = async () => {
      try {
        const svc = await import('../../../services/loginSessions')
        const sessionId = await svc.syncLoginSession(currentUser)
        if (cancelled || !sessionId || sessionId === watchedId) return
        unwatch()
        watchedId = sessionId
        unwatch = svc.watchSessionRevocation(uid, sessionId, () => {
          // Removed from another device. Forget the record first so the next
          // sign-in here starts a new one rather than resuming a dead id.
          svc.forgetStoredSession()
          logout()
        })
      } catch { /* best-effort */ }
    }

    sync()
    const timer = setInterval(sync, HEARTBEAT_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
      unwatch()
    }
    // currentUser is re-created on token refresh; uid + signInTime are the
    // identity of "this sign-in".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, signInTime, logout])
}
