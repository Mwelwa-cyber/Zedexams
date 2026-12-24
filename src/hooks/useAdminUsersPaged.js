import { useCallback, useEffect, useRef, useState } from 'react'
import { getUsersPage, countUsers } from './firestore/adminData.js'

// "Load all" stops here. It is a guard against a runaway loop, not a product
// limit: the page says so when it is reached.
export const ADMIN_USERS_LOAD_ALL_CAP = 5000

/**
 * The admin user lists' data: the first page, the TRUE total, and the rest on
 * request.
 *
 * Both lists used to read one page of 200 and present it as everyone. This
 * keeps what is loaded and what exists as two separate numbers so the page can
 * print both, and never reports a failed read as an empty list.
 *
 * @param {'all'|'learner'|'teacher'|'admin'} roleSet
 * @param {unknown} reloadToken  changing it reloads from the first page
 */
export function useAdminUsersPaged(roleSet = 'all', reloadToken = null) {
  const [users, setUsers] = useState([])
  const [total, setTotal] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)
  const cursorRef = useRef(null)
  // The first page came from this device, with people missing in between, so
  // carrying on from its last row would skip them for good.
  const partialRef = useRef(false)
  // Every (re)load takes a new run id; a response from an older run — a role
  // switch mid-flight — is dropped rather than written over the newer list.
  const runRef = useRef(0)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const run = ++runRef.current
    cursorRef.current = null
    setLoading(true)
    setLoadingMore(false)
    setError(null)
    setDone(false)
    setTotal(null)
    countUsers(roleSet).then((n) => { if (runRef.current === run) setTotal(n) }).catch(() => {})
    getUsersPage({ roleSet }).then((page) => {
      if (runRef.current !== run) return
      cursorRef.current = page.cursor
      partialRef.current = page.fromDevice === true
      if (page.fromDevice) setError('No connection to the server. Only the people saved on this device are shown.')
      setUsers(page.rows)
      setDone(page.done)
      setLoading(false)
    }).catch((e) => {
      if (runRef.current !== run) return
      console.error('useAdminUsersPaged load:', e)
      setUsers([])
      setError('Could not load users. Check your connection and try again.')
      setLoading(false)
    })
  }, [roleSet, reloadToken, attempt])

  const loadPages = useCallback(async (all) => {
    if (loadingMore || loading || done) return
    if (partialRef.current) { setAttempt((n) => n + 1); return }
    const run = runRef.current
    setLoadingMore(true)
    setError(null)
    try {
      let loaded = 0
      let cursor = cursorRef.current
      for (;;) {
        const page = await getUsersPage({ roleSet, after: cursor })
        if (runRef.current !== run) return
        if (page.fromDevice) throw new Error('No connection to the server.')
        cursor = page.cursor
        // Safe: the run check above drops a response from a superseded load.
        // eslint-disable-next-line require-atomic-updates
        cursorRef.current = cursor
        loaded += page.rows.length
        setUsers((prev) => {
          const seen = new Set(prev.map((u) => u.id))
          return prev.concat(page.rows.filter((u) => !seen.has(u.id)))
        })
        if (page.done) { setDone(true); break }
        if (!all || loaded >= ADMIN_USERS_LOAD_ALL_CAP) break
      }
    } catch (e) {
      if (runRef.current !== run) return
      console.error('useAdminUsersPaged more:', e)
      setError('Could not load more users. What is shown is incomplete — try again.')
    } finally {
      if (runRef.current === run) setLoadingMore(false)
    }
  }, [roleSet, loadingMore, loading, done])

  const loadMore = useCallback(() => loadPages(false), [loadPages])
  const loadAll = useCallback(() => loadPages(true), [loadPages])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  return { users, setUsers, total, loading, loadingMore, error, done, loadMore, loadAll, reload }
}
