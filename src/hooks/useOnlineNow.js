import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listOnlineNow } from '../services/presence'
import { loadUserDirectory } from '../utils/adminUserDirectory'
import { onlineList } from '../shared/utils/presenceCore'

export const ONLINE_POLL_MS = 60 * 1000

/**
 * Admin-only: who has ZedExams open right now, checked again every minute
 * while the admin's tab is in view. Names come from users/{uid}, read once
 * per account and kept for the life of the page.
 *
 * @param {{ group?: 'all'|'learner'|'teacher'|'admin', pollMs?: number }} opts
 */
export function useOnlineNow({ group = 'all', pollMs = ONLINE_POLL_MS } = {}) {
  const [entries, setEntries] = useState([])
  const [directory, setDirectory] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [refreshedAt, setRefreshedAt] = useState(null)
  const dirRef = useRef({})

  const refresh = useCallback(async () => {
    try {
      const list = await listOnlineNow()
      const missing = list.map((e) => e.uid).filter((uid) => !(uid in dirRef.current))
      if (missing.length) {
        const more = await loadUserDirectory(missing)
        dirRef.current = { ...dirRef.current, ...more }
        setDirectory(dirRef.current)
      }
      setEntries(list)
      setError(null)
      setRefreshedAt(Date.now())
    } catch (e) {
      console.error('useOnlineNow:', e)
      setError('Could not check who is online. Try again in a moment.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh()
    }, pollMs)
    return () => clearInterval(timer)
  }, [refresh, pollMs])

  const rows = useMemo(
    () => onlineList(entries, directory, { group, now: refreshedAt || Date.now() }),
    [entries, directory, group, refreshedAt],
  )
  const onlineIds = useMemo(() => new Set(rows.map((r) => r.uid)), [rows])

  return { rows, onlineIds, loading, error, refreshedAt, refresh }
}
