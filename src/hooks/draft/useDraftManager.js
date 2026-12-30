/**
 * useDraftManager — the single front door every ZedExams studio connects to for
 * "never lose work" auto-save, recovery, and session protection.
 *
 * It composes the pure core (draftCore), the on-device store (draftIdbStore),
 * the cloud mirror (draftCloudSync), cross-tab coordination (draftTabLock), the
 * network signal (useNetworkStatus) and the app's critical-work guard
 * (criticalWork — which gives us PWA-update deferral AND a beforeunload warning
 * for free while a draft is unsaved).
 *
 * A studio wires it in with a descriptor + its live state:
 *
 *   const draft = useDraftManager({
 *     studioId: 'worksheet', uid, draftId, descriptor, state,
 *     enabled, cloud: true, onRestore: (payload) => applyToState(payload),
 *   })
 *
 * and renders <DraftRecoveryPrompt {...draft} /> + <DraftStatusIndicator … />.
 * On the studio's real save, it calls draft.clear().
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildDraftPayload,
  isLiveDraft,
  computeDirtyFingerprint,
  pushVersion,
  DRAFT_TTL,
} from './draftCore.js'
import {
  writeLocalMirror,
  idbGetDraft,
  idbPutDraft,
  idbDeleteDraft,
  idbSweepExpired,
} from './draftIdbStore.js'
import {
  saveDraftRemote,
  deleteDraftRemote,
  loadDraftMerged,
} from './draftCloudSync.js'
import { createTabLock } from './draftTabLock.js'
import { useNetworkStatus } from '../useNetworkStatus.js'
import { beginCriticalWork } from '../../utils/criticalWork.js'
import { useAutosavePreference } from '../useAutosavePreference.js'

const EMPTY_RECOVERY = { available: false, payload: null, source: null }
const NO_OFFERS = []

/**
 * Where work goes while an older draft is still waiting for an answer: beside
 * it, on this device only, so the older one is never written over. It moves to
 * the normal place once the teacher has answered.
 */
const besideDraftId = (draftId) => `${draftId}~new`

export function useDraftManager({
  studioId,
  uid,
  draftId,
  descriptor,
  state,
  enabled = true,
  debounceMs = 2500,
  cloud = true,
  onRestore,
}) {
  const online = useNetworkStatus()

  const [status, setStatus] = useState('idle') // idle | saving | saved | offline | local-only | error
  const [savedAt, setSavedAt] = useState(null)
  // Drafts found on load that the teacher has not answered yet, newest first:
  // { payload, source, beside }. Kept with the draft they were found for.
  const [offered, setOffered] = useState({ key: null, list: NO_OFFERS })
  // Set once this device has been searched (the cloud may still be answering).
  const [localLook, setLocalLook] = useState({ key: null, beside: false })
  const [checkedFor, setCheckedFor] = useState(null) // the draft whose first look-up has finished
  const [versions, setVersions] = useState([])
  const [tabStatus, setTabStatus] = useState('owner')

  // The teacher's "Autosave drafts" switch (Settings → Advanced). Read HERE, once,
  // rather than in each studio, so every studio that connects to the draft
  // manager honours it without a line of its own. Absent/unset means ON (the
  // normalizer's default) — a teacher who never opened Settings keeps the safety
  // net. Off means off all the way down: nothing is written, nothing is offered
  // back, and no unload warning is held for edits that will not be saved.
  const autosavePref = useAutosavePreference()

  const active = Boolean(enabled && autosavePref && uid && draftId && descriptor)

  // Refs so the persist path reads live values without re-subscribing effects.
  const lastFingerprintRef = useRef(null) // `${where}|${fingerprint}` last saved
  const clearedFingerprintRef = useRef(null) // the work clear() was called for
  const besideRef = useRef(null) // the draftId of a beside copy this visit made or took over
  // { payload, fingerprint, key, ident, save } scheduled for save. It carries the
  // draft it belongs to: a studio may switch drafts while an edit is waiting.
  const pendingRef = useRef(null)
  const persistCountRef = useRef(0)
  const inFlightRef = useRef(0)
  const clearedAtRef = useRef(0) // persistCount at the last clear()
  const stateRef = useRef(state)
  stateRef.current = state
  const versionsRef = useRef([])
  const releaseRef = useRef(null) // held critical-work token while dirty
  const tabStatusRef = useRef('owner')
  const onlineRef = useRef(online)
  onlineRef.current = online
  const onRestoreRef = useRef(onRestore)
  onRestoreRef.current = onRestore

  const ident = { studioId, uid, draftId }
  const checkKey = `${studioId}:${uid}:${draftId}`
  const loading = active && checkedFor !== checkKey
  // Set once the studio has moved from one draft to another on this visit.
  const firstKeyRef = useRef(null)
  const switchedRef = useRef(false)
  if (active && firstKeyRef.current === null) firstKeyRef.current = checkKey
  if (active && firstKeyRef.current !== checkKey) switchedRef.current = true
  const switching = loading && switchedRef.current

  const offers = offered.key === checkKey ? offered.list : NO_OFFERS
  const recovery = useMemo(() => (
    offers.length ? { available: true, payload: offers[0].payload, source: offers[0].source } : EMPTY_RECOVERY
  ), [offers])
  // Which stored copy the studio's current work belongs in. null = nowhere yet:
  // both copies hold work nobody has answered for.
  const besideId = besideDraftId(draftId)
  let target = draftId
  if (active && localLook.key === checkKey && (loading || offers.some((offer) => !offer.beside))) {
    target = (loading ? localLook.beside : offers.some((offer) => offer.beside)) ? null : besideId
  }

  const releaseCritical = useCallback(() => {
    if (releaseRef.current) {
      releaseRef.current()
      releaseRef.current = null
    }
  }, [])

  /* ── mount: sweep, then offer the freshest recoverable draft ── */
  useEffect(() => {
    if (!active) return undefined
    let cancelled = false
    ;(async () => {
      await idbSweepExpired({ studioId, ttl: descriptor.ttl ?? DRAFT_TTL })
      const live = (payload) => (payload && isLiveDraft(payload, descriptor) ? payload : null)
      const localRecord = await idbGetDraft(ident)
      const localLive = live(localRecord?.payload)
      const besideRecord = await idbGetDraft({ studioId, uid, draftId: besideId })
      const besideLive = live(besideRecord?.payload)
      if (cancelled) return
      setLocalLook({ key: checkKey, beside: Boolean(besideLive) })
      const { draft, source, remoteVersions } = await loadDraftMerged({
        uid, studioId, draftId, descriptor, local: localLive,
      })
      if (cancelled) return
      // Seed the version ring from whichever store had the most history.
      const seed = (localRecord?.versions?.length || 0) >= (remoteVersions?.length || 0)
        ? (localRecord?.versions || [])
        : remoteVersions
      versionsRef.current = seed
      setVersions(seed)
      const list = []
      if (live(draft)) list.push({ payload: draft, source, beside: false })
      if (besideLive) list.push({ payload: besideLive, source: 'local', beside: true })
      list.sort((a, b) => (b.payload.savedAt || 0) - (a.payload.savedAt || 0))
      setOffered({ key: checkKey, list })
    })().catch(() => {}).finally(() => { if (!cancelled) setCheckedFor(checkKey) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, uid, studioId, draftId])

  /* ── cross-tab lock: a shadow tab keeps saving locally but not to cloud ── */
  useEffect(() => {
    if (!active) return undefined
    const lock = createTabLock({
      studioId,
      draftId,
      onChange: (s) => { tabStatusRef.current = s; setTabStatus(s) },
    })
    tabStatusRef.current = lock.getStatus()
    setTabStatus(lock.getStatus())
    return () => lock.stop()
  }, [active, studioId, draftId])

  /* ── the write path ── */
  const persist = useCallback(async (payload, fingerprint, where) => {
    const run = persistCountRef.current += 1
    inFlightRef.current += 1
    lastFingerprintRef.current = `${where}|${fingerprint}`
    const beside = where !== draftId
    const place = { studioId, uid, draftId: where }
    // clear() was called while this save was on its way. Take back what it wrote,
    // unless a newer save has the place by now.
    const overtaken = () => clearedAtRef.current >= run
    const isLatest = () => persistCountRef.current === run

    let nextVersions = []
    if (beside) {
      besideRef.current = where
    } else {
      nextVersions = pushVersion(versionsRef.current, payload)
      versionsRef.current = nextVersions
      setVersions(nextVersions)
    }

    let cloudOutcome = null
    try {
      await idbPutDraft({ ...place, payload, versions: nextVersions })
      if (overtaken()) {
        if (isLatest()) await idbDeleteDraft(place)
        return
      }
      // The work has its normal place back, so the copy beside it is spent.
      if (!beside && besideRef.current === besideId) {
        besideRef.current = null
        await idbDeleteDraft({ studioId, uid, draftId: besideId })
      }
      if (cloud && !beside && tabStatusRef.current === 'owner') {
        cloudOutcome = await saveDraftRemote({ ...place, payload, versions: nextVersions })
        if (overtaken()) {
          if (isLatest()) await deleteDraftRemote({ uid, draftId: where })
          return
        }
      }
    } finally {
      inFlightRef.current -= 1
      // A newer edit, or another save, still needs the page kept open.
      if (!inFlightRef.current && !pendingRef.current) releaseCritical()
    }

    setSavedAt(payload.savedAt)
    if (pendingRef.current) return // a newer edit is waiting: still "saving"
    if (cloud && cloudOutcome === 'too-large') setStatus('local-only')
    else if (cloud && cloudOutcome === 'error') setStatus(onlineRef.current ? 'error' : 'offline')
    else if (!onlineRef.current) setStatus(cloud ? 'offline' : 'saved')
    else setStatus('saved')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, studioId, uid, draftId, releaseCritical])

  /* ── debounced auto-save on state change ── */
  useEffect(() => {
    if (!active) return undefined
    const waiting = pendingRef.current
    if (waiting && waiting.key !== checkKey) {
      pendingRef.current = null
      waiting.save()
    }
    // Just switched: the studio still holds the PREVIOUS draft's work, so nothing
    // is written under the new draft until its own stored copy has been looked for.
    if (switching) return undefined
    const payload = buildDraftPayload(state, descriptor)
    // Don't create a draft for an untouched / empty form — nothing worth
    // recovering, and it avoids a spurious recovery prompt on the next visit.
    if (descriptor.isNonEmpty && !descriptor.isNonEmpty(payload)) {
      pendingRef.current = null
      lastFingerprintRef.current = null
      clearedFingerprintRef.current = null
      releaseCritical()
      return undefined
    }
    const fingerprint = computeDirtyFingerprint(payload)
    // Nothing changed since it was saved, or since the studio said it was done.
    if (`${target}|${fingerprint}` === lastFingerprintRef.current || fingerprint === clearedFingerprintRef.current) {
      const undone = pendingRef.current
      pendingRef.current = null
      if (!inFlightRef.current) {
        releaseCritical()
        if (undone) setStatus('saved')
      }
      return undefined
    }
    clearedFingerprintRef.current = null

    // Dirty: announce critical work so a PWA update / unload can't silently
    // discard the pending edits (the token is released once the save lands).
    if (!releaseRef.current) releaseRef.current = beginCriticalWork()
    if (!target) {
      pendingRef.current = null // saved as soon as one of the prompts is answered
      return undefined
    }
    setStatus('saving')
    const save = () => persist(payload, fingerprint, target)
    pendingRef.current = { payload, fingerprint, key: checkKey, ident: { studioId, uid, draftId: target }, save }

    const timer = setTimeout(() => {
      // Cleared, or already flushed by a page leave: nothing is waiting any more.
      if (pendingRef.current?.save !== save) return
      pendingRef.current = null
      save()
    }, debounceMs)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, state, debounceMs, persist, switching, target])

  useEffect(() => () => releaseCritical(), [releaseCritical])

  /* ── never lose an edit that is still inside the debounce window ──
     The debounce means the newest keystrokes exist only in React state for up to
     `debounceMs`. A refresh, a tab switch on a phone, or leaving the studio inside
     that window used to discard them — the store's synchronous localStorage
     mirror (the one thing that survives a sudden unload) was only ever written
     AFTER the debounce. So on any "this page may be going away" signal, write the
     pending payload to the mirror NOW, synchronously, and start the full persist
     (IndexedDB + cloud) on a best-effort basis. */
  const activeRef = useRef(active)
  activeRef.current = active
  const flushOnLeaveRef = useRef(null)
  flushOnLeaveRef.current = () => {
    const pending = pendingRef.current
    if (!pending || !activeRef.current) return
    pendingRef.current = null
    writeLocalMirror(pending.ident, pending.payload)
    pending.save()
  }

  useEffect(() => {
    if (!active) return undefined
    const onPageHide = () => flushOnLeaveRef.current?.()
    // `visibilitychange` → hidden is the only signal mobile browsers reliably
    // deliver when the user switches apps (pagehide often never fires there).
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushOnLeaveRef.current?.()
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active])

  // Leaving the studio inside the SPA (route change) is the same hazard.
  useEffect(() => () => flushOnLeaveRef.current?.(), [])

  /* ── public actions ── */
  const flush = useCallback(async () => {
    if (!pendingRef.current) return
    const { save } = pendingRef.current
    pendingRef.current = null
    await save()
  }, [])

  const acceptRecovery = useCallback(() => {
    const offer = offers[0]
    if (!offer) return
    const { payload } = offer
    // Restoring sets the studio's state = payload, which would otherwise fire a
    // fresh auto-save; pin the fingerprint so the restored content isn't
    // re-persisted as a spurious new version.
    lastFingerprintRef.current = `${offer.beside ? besideId : draftId}|${computeDirtyFingerprint(payload)}`
    clearedFingerprintRef.current = null
    if (offer.beside) {
      besideRef.current = besideId
    } else if (besideRef.current === besideId) {
      // The older draft takes the place of the work kept beside it.
      besideRef.current = null
      idbDeleteDraft({ studioId, uid, draftId: besideId })
    }
    onRestoreRef.current?.(descriptor.hydrate ? descriptor.hydrate(payload) : payload)
    setOffered({ key: checkKey, list: offers.slice(1) })
    setSavedAt(payload.savedAt)
    setStatus('saved')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offers])

  const discardRecovery = useCallback(async () => {
    const offer = offers[0]
    if (!offer) return
    setOffered({ key: checkKey, list: offers.slice(1) })
    if (offer.beside) {
      await idbDeleteDraft({ studioId, uid, draftId: besideId })
      return
    }
    await idbDeleteDraft(ident)
    if (cloud) await deleteDraftRemote({ uid, draftId })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, uid, draftId, offers])

  // The work on screen is finished with. An older draft the teacher has not
  // answered for yet is other work, so it stays, and so does its prompt.
  const clear = useCallback(async () => {
    releaseCritical()
    pendingRef.current = null
    lastFingerprintRef.current = null
    // Only a later edit makes a draft again: the finished inputs stay on screen.
    clearedFingerprintRef.current = descriptor
      ? computeDirtyFingerprint(buildDraftPayload(stateRef.current, descriptor))
      : null
    clearedAtRef.current = persistCountRef.current
    setStatus('idle')
    setSavedAt(null)
    if (besideRef.current === besideId) {
      besideRef.current = null
      await idbDeleteDraft({ studioId, uid, draftId: besideId })
    }
    if (target !== draftId) return
    versionsRef.current = []
    setVersions([])
    await idbDeleteDraft(ident)
    if (cloud) await deleteDraftRemote({ uid, draftId })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, uid, draftId, target, descriptor, releaseCritical])

  // Drop only a stored draft that `match(payload)` recognises. For work saved
  // elsewhere by now, whether or not it is still what this page shows.
  const clearMatching = useCallback(async (match) => {
    for (const where of [draftId, besideId]) {
      const place = { studioId, uid, draftId: where }
      const record = await idbGetDraft(place)
      if (!record?.payload || !match(record.payload)) continue
      await idbDeleteDraft(place)
      if (cloud && where === draftId) await deleteDraftRemote({ uid, draftId })
    }
  }, [cloud, studioId, uid, draftId, besideId])

  return {
    status,
    savedAt,
    // True until this draftId's stored copy has been looked for. A studio that
    // loads a draft without asking keeps its sheet locked until then.
    loading,
    online,
    source: recovery.source,
    recovery,
    acceptRecovery,
    discardRecovery,
    versions,
    tabStatus,
    clear,
    clearMatching,
    flush,
  }
}
