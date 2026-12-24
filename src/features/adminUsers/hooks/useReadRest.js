import { useEffect } from 'react'
import { ADMIN_USERS_LOAD_ALL_CAP } from '../../../hooks/useAdminUsersPaged.js'

// Up to this many accounts are read straight away, so the newest sign-up really
// is the first row and a filter looks at everyone. Above it, only when asked.
const READ_ALL_UP_TO = 1000

/**
 * Reads the rest of a people list by itself when the first page is not enough:
 * something is being looked for, the list is small, or the reader came back to a
 * place further down. A filter over part of the list would say "nobody" about
 * people it never read.
 *
 * @param paged what useAdminUsersPaged returned
 * @returns {boolean} true while an answer of "nobody" would be too early
 */
export function useReadRest(paged, { looking, wanted }) {
  const { users, total, loading, loadingMore, error, done, loadAll } = paged
  const partial = !done && !error && users.length < ADMIN_USERS_LOAD_ALL_CAP
  const go = partial && !loading && !loadingMore
    && (looking || wanted > users.length || (total != null && total <= READ_ALL_UP_TO))
  useEffect(() => { if (go) loadAll() }, [go, loadAll])
  return looking && partial
}
