import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { beginCriticalWork } from '../utils/criticalWork.js'
import { useFlushOnLeave } from './useFlushOnLeave.js'

/** A save still waiting after this long is kept on the device until there is a connection. */
const WAITING_MS = 6000
/** How long before a save that failed is tried again by itself. */
const RETRY_MS = 30000

/**
 * Keeps ONE document in My Library up to date while a teacher works on it:
 * a short while after typing stops, and at once when they leave the page.
 *
 *   doc        what would be saved now, or null when there is nothing yet
 *   docId      the saved document's id, or null before its first save
 *   canCreate  false while a first save should wait (no subject chosen yet);
 *              a document that already exists is always kept up to date
 *   write      (docId | null, doc) => Promise<id>
 *   onSaved    (id, { created }) => void
 *
 * Returns
 *   state      'clean' | 'dirty' | 'saving' | 'waiting' | 'failed'
 *              ('waiting': no connection; the change is on this device and
 *              Firestore sends it when there is one)
 *   save()     save now, for the Save button. Rejects when the save fails.
 *   flush()    send an unsaved change to an existing document at once
 *   adopt()    call when another document is put on screen: what it holds
 *              after that update counts as saved, unless told { saved: false }
 *
 * Whether something changed is decided by content, so undoing an edit, or a
 * picker reporting the value it already had, is not a change.
 */
export function useLibraryDocSave({ doc, docId, canCreate = true, write, onSaved, delay = 2500 }) {
  const key = useMemo(() => (doc ? JSON.stringify(doc) : null), [doc])
  const [adoptions, setAdoptions] = useState(0)
  // What the saved copy holds, for the document that is on screen now.
  const [saved, setSaved] = useState({ key: null, adoption: 0 })
  const savedKey = saved.key
  // The save on its way: { key, epoch, creating, waiting }.
  const [flight, setFlight] = useState(null)
  const [failedKey, setFailedKey] = useState(null)

  const live = useRef({})
  live.current = { doc, docId, key, savedKey, canCreate, write, onSaved }
  const flightRef = useRef(null)
  // Goes up when another document is put on screen, so a save that was already
  // running cannot give its id to the new one.
  const epochRef = useRef(0)

  const setInFlight = useCallback((next) => { flightRef.current = next; setFlight(next) }, [])

  const run = useCallback(async () => {
    const { doc: content, docId: id, key: contentKey, write: send } = live.current
    const inFlight = flightRef.current
    if (!content || inFlight?.key === contentKey || inFlight?.creating) return
    const mine = { key: contentKey, epoch: epochRef.current, creating: !id, waiting: false }
    setInFlight(mine)
    setFailedKey(null)
    const timer = setTimeout(() => {
      if (flightRef.current === mine) setFlight({ ...mine, waiting: true })
    }, WAITING_MS)
    try {
      const savedId = await send(id || null, content)
      if (epochRef.current === mine.epoch) {
        setSaved((prev) => ({ ...prev, key: contentKey }))
        live.current.onSaved?.(savedId, { created: !id })
      }
    } catch (err) {
      if (epochRef.current === mine.epoch) setFailedKey(contentKey)
      throw err
    } finally {
      clearTimeout(timer)
      if (flightRef.current === mine) setInFlight(null)
    }
  }, [setInFlight])

  const quietRun = useCallback(() => { run().catch(() => { /* shown as 'failed' */ }) }, [run])

  const adoptAsSavedRef = useRef(true)
  const adopt = useCallback(({ saved = true } = {}) => {
    epochRef.current += 1
    adoptAsSavedRef.current = saved
    setInFlight(null)
    setFailedKey(null)
    setAdoptions((n) => n + 1)
  }, [setInFlight])

  const adopting = saved.adoption !== adoptions
  useEffect(() => {
    setSaved((prev) => (prev.adoption === adoptions
      ? prev
      : { key: adoptAsSavedRef.current ? live.current.key : null, adoption: adoptions }))
  }, [adoptions])

  const dirty = Boolean(doc) && !adopting && key !== savedKey
  const allowed = Boolean(docId) || canCreate
  const sending = Boolean(flight) && flight.key === key
  const failed = dirty && failedKey === key

  useEffect(() => {
    // A first save must finish before the next, or it would make a second copy.
    if (!dirty || !allowed || sending || flight?.creating) return undefined
    const timer = setTimeout(quietRun, failed ? RETRY_MS : delay)
    return () => clearTimeout(timer)
  }, [dirty, allowed, sending, flight, failed, key, delay, quietRun])

  const flush = useCallback(() => {
    const now = live.current
    if (now.docId && now.doc && now.key !== now.savedKey) quietRun()
  }, [quietRun])
  useFlushOnLeave(flush)

  // The draft manager looks after work that has never been saved. From the
  // first save on, warn before the page closes on an unsaved change.
  const hold = Boolean(docId) && dirty && !flight?.waiting
  useEffect(() => (hold ? beginCriticalWork() : undefined), [hold])

  let state = 'clean'
  if (flight) state = flight.waiting ? 'waiting' : 'saving'
  else if (failed) state = 'failed'
  else if (dirty) state = 'dirty'

  return { state, dirty, save: run, flush, adopt }
}
