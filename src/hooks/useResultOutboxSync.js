// useResultOutboxSync — sends work that a weak or missing network held back.
//
// Mounted once (headless <ResultOutboxSync /> in App.jsx). On start, and again
// whenever the browser reports it is back online, it sends what this phone
// still holds for the person signed in, in this order:
//
//   1. quiz results the server never confirmed (firestore/resultOutbox.js);
//   2. exams answered without internet (features/papers, deviceExam.js), so an
//      exam whose time ran out offline is marked with all its answers;
//   3. the streak days and XP of all of it (utils/learningOutbox.js).
//
// Each check is a localStorage read, so a phone with nothing waiting — almost
// every start — loads no extra code and makes no request.

import { useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { listOutbox, OUTBOX_RETRY_LIMIT } from './firestore/resultOutbox.js'
import { waitingLearning } from '../utils/learningOutbox.js'
import { publishLearningMoment } from '../shared/utils/learningMoments.js'

/** An exam, not a practice run: those end in `:practice` (features/papers, deviceRuns.js). */
function holdsExam(uid) {
  try {
    return Object.keys(window.localStorage)
      .some((k) => /^zedexams:paperQuiz(Run|Abandon):/.test(k) && k.endsWith(`:${uid}`))
  } catch { return false }
}

const JOBS = [
  async (uid) => {
    if (!listOutbox(uid).some((e) => e.attempts < OUTBOX_RETRY_LIMIT)) return
    const { drainResultOutbox } = await import('./firestore/learnerData.js')
    await drainResultOutbox(uid)
  },
  async (uid) => {
    if (!holdsExam(uid)) return
    const { settleDeviceExams } = await import('../features/papers')
    const words = await settleDeviceExams(uid)
    // The paper's own page says it itself.
    if (/^\/papers\/[^/]+\/quiz/.test(window.location.pathname)) return
    words.forEach((text) => publishLearningMoment({ tone: 'level', text }))
  },
  async (uid) => {
    if (!waitingLearning(uid).length) return
    const { sendWaitingLearning } = await import('../utils/learningDay.js')
    await sendWaitingLearning()
  },
]

export function useResultOutboxSync() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null

  useEffect(() => {
    if (!uid || typeof window === 'undefined') return undefined
    // One object, not two lets: the flags are read across awaits.
    const flags = { running: false, cancelled: false }

    async function drain() {
      if (flags.running || flags.cancelled) return
      flags.running = true
      for (const job of JOBS) {
        if (flags.cancelled) break
        // One that fails must not hold back the others.
        try { await job(uid) } catch (e) {
          console.warn('[outbox] could not send waiting work yet:', e?.code || e?.message || e)
        }
      }
      // eslint-disable-next-line require-atomic-updates -- single-flight latch, only this function sets it
      flags.running = false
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
