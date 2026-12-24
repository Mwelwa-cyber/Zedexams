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
 *   newDocId   the id the first save files it under. Chosen beforehand (see
 *              newGenerationId) and kept in the draft, so words typed while
 *              that save is on its way, or restored after the page was closed,
 *              go to the same document and never make a second one
 *   canCreate  false while a first save should wait (no subject chosen yet);
 *              a document that already exists is always kept up to date
 *   write      (docId | null, doc, newDocId) => Promise<id>; docId is null for
 *              the first save, and newDocId is only given then
 *   onSaved    (id, { created }) => void, while the page is still open
 *   onSettled  (id, { created, onScreen }) => void, once My Library holds
 *              everything typed; also after the page was left. The place to
 *              drop the draft
 *
 * Returns
 *   state      'clean' | 'dirty' | 'saving' | 'waiting' | 'failed'
 *              ('waiting': no connection; the change is on this device and
 *              Firestore sends it when there is one)
 *   save()     save now, for the Save button. Rejects when the save fails.
 *   hasCopy    the document is in My Library, or its first save is on its way
 *   flush()    send an unsaved change to a document that has a copy, at once
 *   adopt()    call when another document is put on screen: what it holds
 *              after that update counts as saved, unless told { saved: false }
 *
 * Whether something changed is decided by content, so undoing an edit, or a
 * picker reporting the value it already had, is not a change.
 */
export function useLibraryDocSave({
  doc, docId, newDocId = null, canCreate = true, write, onSaved, onSettled, delay = 2500,
}) {
  const key = useMemo(() => (doc ? JSON.stringify(doc) : null), [doc])
  const [adoptions, setAdoptions] = useState(0)
  // What the saved copy holds, for the document that is on screen now.
  const [saved, setSaved] = useState({ key: null, adoption: 0 })
  const savedKey = saved.key
  // The save on its way: { key, epoch, waiting }.
  const [flight, setFlight] = useState(null)
  const [failedKey, setFailedKey] = useState(null)
  // The first save is on its way.
  const [creating, setCreating] = useState(false)

  const live = useRef({})
  live.current = { doc, docId, newDocId, key, savedKey, write, onSaved, onSettled }
  const flightRef = useRef(null)
  // Goes up when another document is put on screen, so a save that was already
  // running cannot give its id to the new one.
  const epochRef = useRef(0)
  // The first save of the document on screen: { id, last, lastKey }. `last` is
  // the newest content sent, by that save or after it.
  const firstRef = useRef(null)
  const onScreenRef = useRef(true)
  useEffect(() => {
    onScreenRef.current = true
    return () => { onScreenRef.current = false }
  }, [])

  const setInFlight = useCallback((next) => { flightRef.current = next; setFlight(next) }, [])

  const run = useCallback(async () => {
    const { doc: content, docId: openId, newDocId: newId, key: contentKey, write: send } = live.current
    if (!content || flightRef.current?.key === contentKey) return
    const create = !openId && !firstRef.current
    if (create) firstRef.current = { id: newId }
    const first = openId ? null : firstRef.current
    const id = openId || first.id
    // The first save has not answered, and only its answer names the document.
    if (!create && !id) return
    if (first) Object.assign(first, { last: content, lastKey: contentKey })
    const mine = { key: contentKey, epoch: epochRef.current, waiting: false }
    setInFlight(mine)
    setFailedKey(null)
    if (create) setCreating(true)
    const timer = setTimeout(() => {
      if (flightRef.current === mine) setFlight({ ...mine, waiting: true })
    }, WAITING_MS)
    let sentKey = contentKey
    try {
      let savedId
      try {
        if (create) savedId = await send(null, content, newId)
        else { await send(id, content); savedId = id }
      } catch (err) {
        // Refused because it is there already: the draft was restored after its
        // first save had landed. Then this is a change to that document.
        if (!create || !newId || err?.code !== 'permission-denied') throw err
        sentKey = first.lastKey
        try { await send(newId, first.last); savedId = newId } catch { throw err }
      }
      if (epochRef.current === mine.epoch) {
        if (create) first.id = savedId
        setSaved((prev) => ({ ...prev, key: sentKey }))
        const onScreen = onScreenRef.current
        if (onScreen) live.current.onSaved?.(savedId, { created: create })
        if (sentKey === live.current.key) live.current.onSettled?.(savedId, { created: create, onScreen })
      }
    } catch (err) {
      if (create && firstRef.current === first) firstRef.current = null
      if (epochRef.current === mine.epoch) setFailedKey(sentKey)
      throw err
    } finally {
      clearTimeout(timer)
      if (create && epochRef.current === mine.epoch) setCreating(false)
      if (flightRef.current === mine) setInFlight(null)
    }
  }, [setInFlight])

  const quietRun = useCallback(() => { run().catch(() => { /* shown as 'failed' */ }) }, [run])

  const adoptAsSavedRef = useRef(true)
  const adopt = useCallback(({ saved = true } = {}) => {
    epochRef.current += 1
    adoptAsSavedRef.current = saved
    firstRef.current = null
    setCreating(false)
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
    // While the teacher stays, later changes wait for the first save to finish.
    if (!dirty || !allowed || sending || creating) return undefined
    const timer = setTimeout(quietRun, failed ? RETRY_MS : delay)
    return () => clearTimeout(timer)
  }, [dirty, allowed, sending, creating, failed, key, delay, quietRun])

  const flush = useCallback(() => {
    const now = live.current
    if ((now.docId || firstRef.current) && now.doc && now.key !== now.savedKey) quietRun()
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

  return { state, dirty, hasCopy: Boolean(docId) || creating, save: run, flush, adopt }
}
