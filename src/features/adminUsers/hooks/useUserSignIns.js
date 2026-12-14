import { useEffect, useRef, useState } from 'react'
import { fetchUserSignIns } from '../services/userSignIns'

/**
 * Last sign-in times for the given uids, fetched only for uids not already
 * known — so "Load more" asks about the new page, not everyone again.
 *
 * Returns { signIns, loading, error }. A failed fetch leaves those uids out
 * and sets `error`; the list still renders, with "—" in the column.
 */
export function useUserSignIns(uids) {
  const [signIns, setSignIns] = useState({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const askedRef = useRef(new Set())
  const key = (uids || []).join(',')

  useEffect(() => {
    const wanted = (uids || []).filter((uid) => uid && !askedRef.current.has(uid))
    if (!wanted.length) return undefined
    wanted.forEach((uid) => askedRef.current.add(uid))
    let cancelled = false
    setLoading(true)
    fetchUserSignIns(wanted)
      .then((found) => {
        if (cancelled) return
        setSignIns((prev) => ({ ...prev, ...found }))
        setError(null)
      })
      .catch((e) => {
        // Let a later render try these uids again.
        wanted.forEach((uid) => askedRef.current.delete(uid))
        if (!cancelled) setError(e?.message || 'Could not load sign-in times.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // `key` stands in for the uid list's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { signIns, loading, error }
}
