import { useCallback, useEffect, useRef, useState } from 'react'
import useBackHandler from '../../../shared/hooks/useBackHandler.js'
import { readHistoryIdx, setPopGuard } from '../../../shared/utils/navHistoryCore.js'
import { setActiveShellNavGuard } from '../../../shared/utils/shellNavGuardCore.js'

/** How long after the last change the plan is saved by itself. */
export const PLAN_AUTOSAVE_MS = 2500
/** After this long without an answer the page says it is waiting for the internet. */
export const PLAN_SAVE_WAIT_MS = 6000

const NOT_SAVED = 'Your plan is not saved. Check your internet, then try again.'
const LEAVE_QUESTION = 'This lesson plan has changes that are not saved. Leave without saving?'

/** Everything a saved plan holds, as one comparable value. */
export function planFingerprint(plan) {
  return plan?.planJson
    ? JSON.stringify({ plan: plan.planJson, diagrams: plan.diagrams || [], meta: plan.meta || {} })
    : null
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/**
 * usePlanLibrarySave — the library copy of the plan on screen.
 *
 * ONE document per plan: the first save creates it, every later one updates
 * that same document. Only `saveCopy` makes a second.
 *
 * With `autosave` on, a change is saved PLAN_AUTOSAVE_MS after the last one, and
 * at once when the teacher leaves (another page, another tab, a locked phone).
 * With it off, the menus and Back ask before leaving a changed plan. Either
 * way the browser asks before a reload or a closed tab loses a change.
 *
 * `status`: 'idle' (never saved) | 'saving' | 'waiting' (sent, but there is no
 * answer: no internet) | 'saved' | 'error'. `dirty` says the plan on screen
 * differs from the saved one, whatever the status.
 *
 * @param {object} args
 * @param {{ planJson: object, meta: object, diagrams: object[], scope: object }|null} args.plan
 * @param {boolean} args.autosave
 * @param {(plan: object, opts?: { copy?: boolean }) => Promise<string>} args.createDoc
 * @param {(id: string, plan: object) => Promise<string>} args.updateDoc
 */
export function usePlanLibrarySave({ plan, autosave, createDoc, updateDoc }) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [savedId, setSavedId] = useState(null)
  const [savedPrint, setSavedPrint] = useState(null)

  const print = planFingerprint(plan)
  const live = useRef({})
  live.current = { plan, print, autosave, createDoc, updateDoc }

  // The document behind the plan on screen. `sent` is the last version sent
  // off, answered or not, so the same version is never sent twice.
  const docRef = useRef({ id: null, saved: null, sent: null, creating: null })
  const aliveRef = useRef(true)
  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  /** Follow one save to its end. Ignored once another plan took the screen. */
  const follow = useCallback((record, promise, sentPrint) => {
    const current = () => aliveRef.current && docRef.current === record
    setError(null)
    setStatus(isOffline() ? 'waiting' : 'saving')
    const slow = setTimeout(() => {
      if (current() && record.sent === sentPrint) setStatus('waiting')
    }, PLAN_SAVE_WAIT_MS)
    return promise.then((id) => {
      record.id = id
      record.saved = sentPrint
      if (current()) {
        setSavedId(id)
        setSavedPrint(sentPrint)
        // A newer version may already be on its way; its own answer decides.
        if (record.sent === sentPrint) setStatus('saved')
      }
      return id
    }, (err) => {
      if (record.sent === sentPrint) {
        record.sent = record.saved
        record.failed = sentPrint
        if (current()) {
          console.warn('[zedexams] lesson plan save failed', err)
          setError(NOT_SAVED)
          setStatus('error')
        }
      }
      throw err
    }).finally(() => clearTimeout(slow))
  }, [])

  /** Save the plan on screen as it is now. Resolves to its id. */
  const saveNow = useCallback(async () => {
    const record = docRef.current
    // The first save is still on its way: wait for its id, or this would file
    // the same plan twice.
    if (record.creating) {
      try { await record.creating } catch { /* tried again below */ }
      if (docRef.current !== record) return record.id
    }
    const { plan: now, print: nowPrint } = live.current
    if (!nowPrint) return null
    if (record.id && nowPrint === record.saved) return record.id
    record.sent = nowPrint
    record.failed = null
    if (record.id) return follow(record, live.current.updateDoc(record.id, now), nowPrint)
    record.creating = follow(record, live.current.createDoc(now), nowPrint)
    try {
      return await record.creating
    } finally {
      record.creating = null
    }
  }, [follow])

  /** Save what is not sent yet, without waiting. For leaving the page. */
  const flush = useCallback(() => {
    const record = docRef.current
    const { print: nowPrint, autosave: on } = live.current
    if (!on || !nowPrint || nowPrint === record.saved || nowPrint === record.sent) return
    saveNow().catch(() => {})
  }, [saveNow])

  /** A new plan took the screen and `promise` is its first save. */
  const adoptCreated = useCallback((newPlan, promise) => {
    flush()
    const print0 = planFingerprint(newPlan)
    const record = { id: null, saved: null, sent: print0, creating: null }
    docRef.current = record
    setSavedId(null)
    setSavedPrint(null)
    record.creating = follow(record, promise, print0)
    return record.creating.finally(() => { record.creating = null })
  }, [flush, follow])

  /** A saved plan was opened. `id` is null for one this teacher cannot change. */
  const adoptSaved = useCallback((id, savedPlan) => {
    flush()
    const print0 = planFingerprint(savedPlan)
    docRef.current = { id, saved: print0, sent: print0, creating: null }
    setError(null)
    setSavedId(id)
    setSavedPrint(print0)
    setStatus(id ? 'saved' : 'idle')
  }, [flush])

  /** File the plan on screen as a second document and carry on with that one. */
  const saveCopy = useCallback(() => {
    const { plan: now, print: nowPrint } = live.current
    if (!nowPrint) return Promise.resolve(null)
    return adoptCreated(now, live.current.createDoc(now, { copy: true }))
  }, [adoptCreated])

  const dirty = Boolean(print) && print !== savedPrint

  // Save by itself, a moment after the last change. A version that failed is
  // not retried until it changes, or the teacher presses Save.
  useEffect(() => {
    if (!autosave || !dirty) return undefined
    const record = docRef.current
    // Nothing saved yet and nothing on its way: there is no copy to keep up
    // to date (the plan was never filed). Save does that.
    if (!record.id && !record.creating) return undefined
    if (print === record.sent || print === record.failed) return undefined
    const timer = setTimeout(() => { saveNow().catch(() => {}) }, PLAN_AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [autosave, dirty, print, savedId, saveNow])

  // Leaving: another tab, a locked phone, another page of the website.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = (e) => {
      flush()
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty, flush])

  // With autosave on, leaving saves; otherwise, or when the last save failed,
  // the website's menus and the Back button ask first.
  const needsAnswer = dirty && (!autosave || status === 'error')
  const clearPopGuardRef = useRef(null)
  useEffect(() => {
    if (!needsAnswer) return undefined
    const clearShell = setActiveShellNavGuard(() => window.confirm(LEAVE_QUESTION))
    const here = readHistoryIdx()
    let timer = null
    // The Back press is being undone when this is called. A question stops the
    // browser, so it waits until the address is this page's again.
    const ask = (retry) => {
      if (readHistoryIdx() !== here) { timer = setTimeout(() => ask(retry), 20); return }
      if (window.confirm(LEAVE_QUESTION)) retry()
    }
    const clearPop = setPopGuard((retry) => { clearTimeout(timer); ask(retry) }, here)
    clearPopGuardRef.current = clearPop
    return () => {
      clearTimeout(timer)
      clearShell()
      clearPop()
    }
  }, [needsAnswer])
  // The Android app's Back button. Once they say leave, it goes on as usual.
  useBackHandler(needsAnswer, () => {
    if (!window.confirm(LEAVE_QUESTION)) return true
    clearPopGuardRef.current?.()
    return false
  })

  return { status, error, savedId, dirty, saveNow, saveCopy, adoptCreated, adoptSaved }
}
