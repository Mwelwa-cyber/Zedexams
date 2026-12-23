// Learner Settings — autosave engine + status/undo context.
//
// Panels call `commit(patch)` with the exact Firestore fields they changed
// (flat keys like `displayName`, or dot-paths like `learnerSettings.security`
// for a nested merge). The provider:
//   • debounces writes (auto-save in the background) via updateProfileFields
//   • drives the sticky bar's "Saving…" / "Saved" / "Couldn't save" status
//   • captures a one-step undo snapshot of the pre-edit values
//   • shows panels the profile AS EDITED (`profile`, `readProfile()`): the
//     stored one with every waiting and in-flight change on top. A panel that
//     rewrites a whole map must build it from there. Built from the stored
//     profile, a second quick change carried the old value of the first one
//     and silently undid it, and a switch did not move until the save landed.
//   • warns before the tab unloads while a write is pending
//
// Firestore's offline persistence queues the write when offline and replays it
// on reconnect, so a learner can change settings on the bus and they sync when
// signal returns — no extra code here.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'

const SaveContext = createContext(null)

export function useSettingsSave() {
  const ctx = useContext(SaveContext)
  if (!ctx) throw new Error('useSettingsSave must be used within <SettingsSaveProvider>')
  return ctx
}

// Read a possibly dot-pathed key out of an object (for undo snapshots).
function getByPath(obj, path) {
  if (!obj) return undefined
  if (!path.includes('.')) return obj[path]
  return path.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj)
}

// Lay a patch over a profile without touching the original. `undefined` means
// the field has been removed (undo of a field that did not exist before).
function applyPatch(profile, patch) {
  let out = profile
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split('.')
    out = { ...out }
    let node = out
    for (const key of keys.slice(0, -1)) {
      node[key] = isPlainObject(node[key]) ? { ...node[key] } : {}
      node = node[key]
    }
    node[keys[keys.length - 1]] = value
  }
  return out
}

function isPlainObject(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v)
}

// Merge a new patch into the pending patch. Panels commit whole nested objects
// under a single key (e.g. `learnerSettings.personalisation`); if two such
// commits land in the same debounce window, a plain replace would drop the
// first change, so same-key object values are merged instead.
function mergePatch(base, patch) {
  const out = { ...base }
  for (const [key, val] of Object.entries(patch)) {
    out[key] = isPlainObject(val) && isPlainObject(out[key]) ? { ...out[key], ...val } : val
  }
  return out
}

const DEBOUNCE_MS = 750
const SAVED_LINGER_MS = 1800

export function SettingsSaveProvider({ children }) {
  const { userProfile, updateProfileFields } = useAuth()

  // Keep the freshest profile in a ref so undo snapshots read live values
  // without re-creating `commit` on every profile snapshot.
  const profileRef = useRef(userProfile)
  useEffect(() => { profileRef.current = userProfile }, [userProfile])

  const [status, setStatus] = useState('idle') // idle | dirty | saving | saved | error
  const [canUndo, setCanUndo] = useState(false)
  // Bumped by Undo, so a panel holding typed text in its own state re-reads it.
  const [revision, setRevision] = useState(0)
  // What the panels see on top of the stored profile (mirrors the two refs).
  const [overlay, setOverlay] = useState([])

  const pendingRef = useRef({}) // field → new value (undefined = remove it), accumulated across a burst
  const inFlightRef = useRef([]) // patches being written now, oldest first
  const undoRef = useRef(null) // field → previous value, captured once per burst
  const sentRef = useRef(new Set()) // fields of this burst that a write has gone out for
  const burstRef = useRef(0) // bumped by Undo: an older write must not touch the bar or re-queue
  const timerRef = useRef(null)
  const savedTimerRef = useRef(null)

  const syncOverlay = useCallback(() => {
    setOverlay([...inFlightRef.current, pendingRef.current])
  }, [])

  // The profile as edited, read at the moment of the call.
  const readProfile = useCallback(
    () => [...inFlightRef.current, pendingRef.current].reduce(applyPatch, profileRef.current || {}),
    [],
  )

  const flush = useCallback(async () => {
    clearTimeout(timerRef.current)
    const patch = pendingRef.current
    const keys = Object.keys(patch)
    if (keys.length === 0) return
    const burst = burstRef.current
    pendingRef.current = {}
    inFlightRef.current = [...inFlightRef.current, patch]
    keys.forEach((key) => sentRef.current.add(key))
    setStatus('saving')
    // Firestore rejects `undefined`, so a field to remove goes separately.
    const remove = keys.filter((key) => patch[key] === undefined)
    const fields = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
    let failed = false
    try {
      await (remove.length > 0 ? updateProfileFields(fields, { remove }) : updateProfileFields(fields))
    } catch {
      failed = true
    }
    const later = inFlightRef.current.slice(inFlightRef.current.indexOf(patch) + 1)
    inFlightRef.current = inFlightRef.current.filter((p) => p !== patch)
    if (burst === burstRef.current) {
      if (failed) {
        // Re-queue so a retry (Save button) or the next edit re-attempts,
        // leaving out anything a newer write has already replaced.
        const again = Object.fromEntries(
          Object.entries(patch).filter(([key]) => !later.some((p) => key in p)),
        )
        pendingRef.current = { ...again, ...pendingRef.current }
        setStatus('error')
      } else if (Object.keys(pendingRef.current).length === 0 && inFlightRef.current.length === 0) {
        // Only when nothing newer is waiting: "saved" ends the undo burst.
        setStatus('saved')
        clearTimeout(savedTimerRef.current)
        savedTimerRef.current = setTimeout(() => {
          setStatus((s) => (s === 'saved' ? 'idle' : s))
        }, SAVED_LINGER_MS)
      }
    }
    syncOverlay()
  }, [updateProfileFields, syncOverlay])

  const commit = useCallback((patch) => {
    if (!patch || typeof patch !== 'object') return
    const profile = readProfile()
    // Capture the pre-edit value the first time each field is touched in
    // this burst, so a single Undo reverts the whole burst.
    if (!undoRef.current) {
      undoRef.current = {}
      sentRef.current = new Set()
    }
    for (const key of Object.keys(patch)) {
      if (!(key in undoRef.current)) {
        undoRef.current[key] = getByPath(profile, key)
      }
    }
    pendingRef.current = mergePatch(pendingRef.current, patch)
    syncOverlay()
    setStatus('dirty')
    setCanUndo(true)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(flush, DEBOUNCE_MS)
  }, [flush, readProfile, syncOverlay])

  const saveNow = useCallback(() => { flush() }, [flush])

  const undo = useCallback(async () => {
    const snapshot = undoRef.current
    if (!snapshot) return
    undoRef.current = null
    burstRef.current += 1
    setCanUndo(false)
    clearTimeout(timerRef.current)
    // A field no write went out for is undone by not sending it. The rest go
    // back to what they were; one that did not exist before is removed again.
    pendingRef.current = Object.fromEntries(
      Object.entries(snapshot).filter(([key]) => sentRef.current.has(key)),
    )
    if (Object.keys(pendingRef.current).length === 0) setStatus('idle')
    const written = flush()
    syncOverlay()
    setRevision((n) => n + 1)
    await written
  }, [flush, syncOverlay])

  // The undo burst ends when the bar settles back to idle — NOT the moment the
  // save lands. The "All changes saved" phase still renders the Undo button, so
  // clearing the snapshot on 'saved' left a visible Undo that did nothing.
  useEffect(() => {
    if (status === 'idle') {
      undoRef.current = null
      setCanUndo(false)
    }
  }, [status])

  // Warn before leaving with an unsaved / in-flight change.
  useEffect(() => {
    const pending = status === 'dirty' || status === 'saving' || status === 'error'
    if (!pending) return undefined
    const onBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
      return ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [status])

  // Flush any pending write on unmount.
  useEffect(() => () => {
    clearTimeout(timerRef.current)
    clearTimeout(savedTimerRef.current)
    if (Object.keys(pendingRef.current).length > 0) flush()
  }, [flush])

  const profile = useMemo(
    () => (userProfile ? overlay.reduce(applyPatch, userProfile) : userProfile),
    [userProfile, overlay],
  )

  const value = { status, canUndo, commit, saveNow, undo, profile, readProfile, revision }
  return <SaveContext.Provider value={value}>{children}</SaveContext.Provider>
}
