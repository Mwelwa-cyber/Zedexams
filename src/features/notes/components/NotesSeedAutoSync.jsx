// src/features/notes/components/NotesSeedAutoSync.jsx
//
// Headless. When an admin is signed in, a short while after the app opens,
// brings the live notes and their end quizzes up to date with the deployed
// bundle — the same import as the "Import Grade-7 set" button, run only when
// the bundle changed since the last import (or a week has passed, to repair
// broken quiz links). See lib/seedSyncCore.js for why.
//
// No-op for everyone who is not an admin (only admins may write notes and
// quizzes), offline, in a hidden tab, or in the Android app (its bundle is
// as old as the installed version, so it would put old notes back). Runs at most once per page load.
// This file stays tiny (every visitor loads it): the importer, the bundle
// and the quiz-writing code load only when an admin's run starts.

import { useEffect } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { isNativePlatform } from '../../../utils/runtime'

/** Wait this long after sign-in, so the import never competes with the page the admin opened. */
const START_DELAY_MS = 20 * 1000

let ranThisPageLoad = false

export default function NotesSeedAutoSync() {
  const { currentUser, isAdmin } = useAuth()
  const uid = isAdmin ? currentUser?.uid || null : null

  useEffect(() => {
    if (!uid || ranThisPageLoad || isNativePlatform()) return undefined
    const timer = setTimeout(async () => {
      if (ranThisPageLoad) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      ranThisPageLoad = true
      try {
        const { runSeedAutoSync } = await import('../lib/seedAutoSync')
        await runSeedAutoSync({ uid })
      } catch { /* best-effort; the button still works */ }
    }, START_DELAY_MS)
    return () => clearTimeout(timer)
  }, [uid])

  return null
}
