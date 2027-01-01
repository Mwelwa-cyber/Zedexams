import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { endMs, maySaveUnits, sizeText } from '../lib/savedUnitsCore'
import { dropOtherReaders, removeUnit, savedUnitsOf, saveUnit, savingSupported } from '../services/savedUnits'

/** What went wrong while saving, in the teacher's words. */
function problemOf(err) {
  if (err?.name === 'QuotaExceededError' || /quota/i.test(String(err?.message || ''))) return 'Your phone is full. Remove a saved unit or free some space, then try again.'
  if (err?.reason === 'locked') return 'This unit is not open to your plan any more.'
  return 'The unit did not save. Check your internet and try again.'
}

/**
 * The units of this book saved on this phone, and saving or removing one.
 * `can`: this reader may save units of this book (their plan opens the whole book).
 */
export function useSavedUnits(book) {
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || ''
  const planEndsAt = endMs(userProfile?.teacherPlanExpiresAt)
  const supported = savingSupported()
  const [saved, setSaved] = useState([])
  const [busy, setBusy] = useState(null) // { n, done, total } while a unit saves
  const [said, setSaid] = useState({ n: 0, text: '', bad: false })
  const stop = useRef(null)

  useEffect(() => {
    if (!supported || !uid || !book?.id) return undefined
    let live = true
    dropOtherReaders(uid).finally(() => savedUnitsOf(uid, book.id).then((units) => { if (live) setSaved(units) }, () => {}))
    return () => { live = false; stop.current?.abort() }
  }, [supported, uid, book?.id, book?.whole])

  const save = useCallback(async (unit) => {
    if (busy || !book) return
    const stopper = new AbortController()
    stop.current = stopper
    setSaid({ n: 0, text: '', bad: false })
    setBusy({ n: unit.n, done: 0, total: 0 })
    try {
      const bytes = await saveUnit({
        uid, book, unit, planEndsAt, signal: stopper.signal,
        onProgress: (done, total) => setBusy({ n: unit.n, done, total }),
      })
      setSaved((list) => [...new Set([...list, unit.n])].sort((a, b) => a - b))
      setSaid({ n: unit.n, text: `Saved on this phone (${sizeText(bytes)}).`, bad: false })
    } catch (err) {
      if (err?.name !== 'AbortError') setSaid({ n: unit.n, text: problemOf(err), bad: true })
    } finally {
      stop.current = null
      setBusy(null)
    }
  }, [busy, book, uid, planEndsAt])

  const cancel = useCallback(() => stop.current?.abort(), [])

  const remove = useCallback(async (unit) => {
    await removeUnit(uid, book, unit).catch(() => {})
    setSaved((list) => list.filter((n) => n !== unit.n))
    setSaid({ n: unit.n, text: 'Taken off this phone.', bad: false })
  }, [uid, book])

  return {
    can: supported && Boolean(uid) && maySaveUnits(book) && !book?.offline,
    supported,
    saved,
    busy,
    said,
    save,
    cancel,
    remove,
  }
}

