import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchUserSignInBatch, SIGN_IN_BATCH } from '../services/userSignIns'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

// A batch that has not answered by now is treated as failed, so a row never
// sits on "…" for good. The callable's own cap is 30s (functions/index.js).
export const SIGN_IN_TIMEOUT_MS = 35_000

function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Sign-in times took too long to load.')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * Last sign-in times for the given uids, fetched only for uids not already
 * known — so "Load more" asks about the new page, not everyone again.
 *
 * Returns { signIns, loading, pending, error, retry }.
 *
 * Each batch of 100 is merged the moment it answers, so the first rows fill
 * in without waiting for the rest. A batch is never thrown away because the
 * uid list changed while it was in flight: that used to leave its uids marked
 * "asked" with no answer and `loading` stuck on true, so rows showed
 * "Last signed in: …" for good. Only unmounting drops a late answer.
 * `pending` holds the uids still being asked about; a failed or timed-out
 * batch sets `error` and frees its uids for `retry()`.
 */
export function useUserSignIns(uids, { timeoutMs = SIGN_IN_TIMEOUT_MS } = {}) {
  const [signIns, setSignIns] = useState({})
  const [inFlight, setInFlight] = useState(0)
  const [pending, setPending] = useState(() => new Set())
  const [error, setError] = useState(null)
  const [retryToken, setRetryToken] = useState(0)
  const askedRef = useRef(new Set())
  const mountedRef = useRef(true)
  const key = (uids || []).join(',')

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    const wanted = [...new Set((uids || []).filter((uid) => uid && !askedRef.current.has(uid)))]
    if (!wanted.length) return
    wanted.forEach((uid) => askedRef.current.add(uid))
    setPending((prev) => new Set([...prev, ...wanted]))
    setInFlight((n) => n + 1)

    const batches = []
    for (let i = 0; i < wanted.length; i += SIGN_IN_BATCH) batches.push(wanted.slice(i, i + SIGN_IN_BATCH))

    const settle = (batch) => {
      if (!mountedRef.current) return
      setPending((prev) => {
        const next = new Set(prev)
        batch.forEach((uid) => next.delete(uid))
        return next
      })
    }

    ;(async () => {
      // One batch after another so "Load all" never fires dozens at once.
      for (const batch of batches) {
        try {
          const found = await withTimeout(fetchUserSignInBatch(batch), timeoutMs)
          if (mountedRef.current) setSignIns((prev) => ({ ...prev, ...found }))
        } catch (e) {
          // Let retry() ask about these uids again.
          batch.forEach((uid) => askedRef.current.delete(uid))
          if (mountedRef.current) setError(serverMessage(e) || 'Could not load sign-in times.')
        } finally {
          settle(batch)
        }
      }
      if (mountedRef.current) setInFlight((n) => Math.max(0, n - 1))
    })()
    // `key` stands in for the uid list's contents; retryToken re-asks the
    // uids a failed batch released.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retryToken, timeoutMs])

  const retry = useCallback(() => {
    setError(null)
    setRetryToken((n) => n + 1)
  }, [])

  return { signIns, loading: inFlight > 0, pending, error, retry }
}
