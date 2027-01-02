import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { collection, doc, getCountFromServer, getDoc, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { SPECIAL_PAPER_NAMES, SPECIAL_PAPERS_HIDDEN } from '../../../utils/specialPapers.js'
import { AI_LIMIT_LEVEL } from './waitingItems'

/**
 * The numbers of things waiting for an admin: the menu, the page tabs, the ⌘K
 * list, the bell and the dashboard's "Needs you today" all read this one set.
 *
 * Every one is an aggregate count, but the AI limit, which is a level. The timer runs only while the page is
 * visible, and becoming visible refreshes at once: a tab left open in the
 * background costs nothing, and an admin who comes back sees fresh numbers.
 */

const REFRESH_MS = 60_000
/** A page change refreshes too, but not more often than this. */
const FRESH_MS = 15_000

const count = async (name, ...conditions) => {
  const snap = await getCountFromServer(query(collection(db, name), ...conditions))
  return snap.data().count
}

const COUNTS = {
  content: async () => {
    const [quizzes, notes] = await Promise.all([
      count('quizzes', where('status', '==', 'pending')),
      count('lessons', where('status', '==', 'pending')),
    ])
    return quizzes + notes
  },
  // A payment whose amount did not match needs checking as much as a waiting one.
  payments: () => count('payments', where('status', 'in', ['pending', 'amount_mismatch'])),
  incidents: () => count('opsIncidents', where('status', '==', 'open')),
  feedback: () => count('feedback', where('status', '==', 'new')),
  // The server stamps status 'new' on every contact message as it arrives, so
  // this counts what no admin has picked up yet. Older messages without a
  // status still show as New on /admin/reports but are not counted here.
  reports: () => count('contactMessages', where('status', '==', 'new')),
  childSafety: () => count('contactMessages', where('status', '==', 'new'), where('category', '==', 'child_safety')),
  questionReports: () => count('questionReports', where('status', '==', 'open')),
  // The same questions the Question review page lists.
  questions: async () => {
    const waiting = where('reviewStatus', 'in', ['needs_admin', 'duplicate'])
    const [all, hidden] = await Promise.all([
      count('questionBank', waiting),
      SPECIAL_PAPERS_HIDDEN ? count('questionBank', waiting, where('subject', 'in', [...SPECIAL_PAPER_NAMES])) : 0,
    ])
    return all - hidden
  },
  emailDrafts: () => count('emailDrafts', where('status', '==', 'pending')),
  // Not a count: AI_LIMIT_LEVEL, as functions/monitoring/aiLimitAlert.js last
  // saw it. A month in which the limit was never near has no document.
  aiLimit: async () => {
    const snap = await getDoc(doc(db, 'aiLimitAlerts', new Date().toISOString().slice(0, 7)))
    if (!snap.exists() && snap.metadata?.fromCache) throw new Error('No connection to the server.')
    return AI_LIMIT_LEVEL[snap.data()?.level] || 0
  },
}

/** Every count, or null where it could not be loaded. */
async function loadBadges() {
  const pairs = await Promise.all(Object.entries(COUNTS).map(async ([key, read]) => {
    try {
      return [key, await read()]
    } catch {
      return [key, null]
    }
  }))
  return Object.fromEntries(pairs)
}

/** New numbers over old: one that failed to load keeps the last one known. Pure. */
export function mergeBadges(prev, next) {
  return Object.fromEntries(Object.keys(next).map((key) => [key, next[key] ?? prev?.[key] ?? null]))
}

/**
 * @param {string} pathname the page being shown
 * @returns {{badges: object, loaded: boolean, refresh: () => Promise<void>}}
 *   `badges` is empty until the first load answers.
 */
export function useAdminBadgeCounts(pathname) {
  const [badges, setBadges] = useState(null)
  const alive = useRef(true)
  const loadedAt = useRef(0)

  const refresh = useCallback(async () => {
    loadedAt.current = Date.now()
    const next = await loadBadges()
    if (alive.current) setBadges((prev) => mergeBadges(prev, next))
  }, [])

  useEffect(() => {
    alive.current = true
    let interval = null
    const stop = () => { if (interval) { clearInterval(interval); interval = null } }
    const start = () => { stop(); refresh(); interval = setInterval(refresh, REFRESH_MS) }
    const onVisibility = () => (document.visibilityState === 'hidden' ? stop() : start())

    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      alive.current = false
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh])

  // Work just done on one page should be off the number on the next.
  useEffect(() => {
    if (loadedAt.current && Date.now() - loadedAt.current > FRESH_MS) refresh()
  }, [pathname, refresh])

  return { badges: badges || {}, loaded: badges !== null, refresh }
}

export const AdminBadgesContext = createContext({ badges: {}, loaded: false, refresh: async () => {} })

/** The shell's counts, for a page drawn inside it (the dashboard). */
export const useAdminBadges = () => useContext(AdminBadgesContext)
