import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { fetchContents } from '../services/bookApi'
import { confirmBook, savedContents } from '../services/savedUnits'
import { endMs } from '../lib/savedUnitsCore'

// The contents of a book as this reader may see them. Kept for as long as who
// is reading, and what they have paid for, stay the same: paying opens the
// locked units at once, without a reload.
const kept = new Map()

export function useStanding() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const ends = userProfile?.teacherPlanExpiresAt
  return [
    currentUser?.uid || '', isAdmin ? 'admin' : userProfile?.role || '',
    userProfile?.teacherPlan || '', ends?.toMillis?.() || ends?.seconds || String(ends || ''),
  ].join('|')
}

/**
 * @param {string} bookId '' reads nothing
 * @returns {{status: 'loading'|'ready'|'missing'|'error', book: object|null, reload: () => void}}
 */
export function useBook(bookId) {
  const standing = useStanding()
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || ''
  const planEndsAt = endMs(userProfile?.teacherPlanExpiresAt)
  const key = `${standing}|${bookId}`
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ key: '', bookId: '', status: 'loading', book: null })

  useEffect(() => {
    if (!bookId) return undefined
    let live = true
    if (!kept.has(key)) {
      const job = fetchContents(bookId).then(
        (book) => {
          // The server has answered: units saved on this phone are trusted again, or deleted if the plan has ended.
          confirmBook(uid, book, planEndsAt).catch(() => {})
          return book
        },
        async (err) => {
          // No connection (no answer at all): the units saved on this phone, if any may still be read.
          const saved = err?.status ? null : await savedContents(uid, bookId).catch(() => null)
          if (saved) return saved
          throw err
        },
      )
      job.then((book) => { if (book?.offline) kept.delete(key) }, () => kept.delete(key))
      if (kept.size > 8) kept.clear()
      kept.set(key, job)
    }
    kept.get(key).then(
      (book) => { if (live) setState({ key, bookId, status: 'ready', book }) },
      (err) => { if (live) setState({ key, bookId, status: err?.status === 404 || err?.status === 403 ? 'missing' : 'error', book: null }) },
    )
    return () => { live = false }
  }, [bookId, key, attempt]) // eslint-disable-line react-hooks/exhaustive-deps -- uid and the plan's end are in `key`

  const reload = useCallback(() => {
    kept.delete(key)
    setState((s) => (s.status === 'ready' ? s : { ...s, status: 'loading' }))
    setAttempt((n) => n + 1)
  }, [key])

  // While a plan change is looked up, the book already open stays on the screen.
  const same = state.bookId === bookId
  return { status: same ? state.status : 'loading', book: same ? state.book : null, reload }
}
