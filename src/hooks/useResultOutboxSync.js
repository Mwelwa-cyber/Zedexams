// useResultOutboxSync — sends quiz results that a weak network held back.
//
// Mounted once (headless <ResultOutboxSync /> in App.jsx). When someone is
// signed in and this phone still holds results the server never confirmed
// (src/hooks/firestore/resultOutbox.js), it asks drainResultOutbox to finish
// them: on start, and again whenever the browser reports it is back online.
//
// The outbox check is a localStorage read, so a phone with nothing waiting —
// almost every start — loads no extra code and makes no request. The data
// module is imported only when there is something to send.

import { useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { listOutbox, OUTBOX_RETRY_LIMIT } from './firestore/resultOutbox.js'

function hasWaiting(uid) {
  return listOutbox(uid).some((e) => e.attempts < OUTBOX_RETRY_LIMIT)
}

export function useResultOutboxSync() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null

  useEffect(() => {
    if (!uid || typeof window === 'undefined') return undefined
    // One object, not two lets: the flags are read across awaits.
    const flags = { running: false, cancelled: false }

    async function drain() {
      if (flags.running || flags.cancelled || !hasWaiting(uid)) return
      flags.running = true
      try {
        const { drainResultOutbox } = await import('./firestore/learnerData.js')
        if (!flags.cancelled) await drainResultOutbox(uid)
      } catch (e) {
        console.warn('[resultOutbox] could not send waiting results yet:', e?.code || e?.message || e)
      } finally {
        // eslint-disable-next-line require-atomic-updates -- single-flight latch, only this function sets it
        flags.running = false
      }
    }

    drain()
    window.addEventListener('online', drain)
    return () => {
      flags.cancelled = true
      window.removeEventListener('online', drain)
    }
  }, [uid])
}

export function ResultOutboxSync() {
  useResultOutboxSync()
  return null
}
