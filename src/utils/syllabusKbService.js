/**
 * Client-side service for the editable Syllabi Studio used by the CBC KB
 * admin page and the read-only teacher Syllabi Library.
 *
 * Loads the canonical curriculum-data.json from /syllabi (served by
 * Hosting) and overlays admin overrides stored under
 *   cbcKnowledgeBase/{activeVersion}/syllabusOverrides/*
 *
 * Edits go through the admin-only callables (upsertSyllabusRow,
 * deleteSyllabusRow, restoreSyllabusRow) so write access stays gated at
 * the Cloud Functions layer — the rules deny direct client writes on
 * the overrides subcollection.
 */

import { collection, getDocs } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../firebase/config'
import { getActiveKbVersion, listCbcTopics } from './adminCbcKbService'
import { syllabiToKbTopics } from './syllabusMapping'
import { applySyllabusOverrides } from './syllabusOverrideMerge'

const functions = getFunctions(app, 'us-central1')
const upsertSyllabusRowCallable = httpsCallable(functions, 'upsertSyllabusRow', {
  timeout: 30_000,
})
const deleteSyllabusRowCallable = httpsCallable(functions, 'deleteSyllabusRow', {
  timeout: 30_000,
})
const restoreSyllabusRowCallable = httpsCallable(functions, 'restoreSyllabusRow', {
  timeout: 30_000,
})

let _rawCache = null
let _rawCachePromise = null

/**
 * Fetch the canonical Syllabi Studio JSON, cached in memory. ~1.3MB so we
 * deliberately avoid bundling it — first call kicks off a single fetch
 * and every subsequent caller awaits the same Promise.
 */
async function loadRawCurriculum() {
  if (_rawCache) return _rawCache
  if (_rawCachePromise) return _rawCachePromise
  _rawCachePromise = (async () => {
    try {
      const response = await fetch('/syllabi/curriculum-data.json')
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      _rawCache = await response.json()
      return _rawCache
    } catch (err) {
      console.error('loadRawCurriculum failed', err)
      // Keep _rawCache = null so the next call retries the fetch instead of
      // permanently serving an empty object. _rawCachePromise is cleared in
      // the finally block, which is enough to allow a fresh attempt.
      _rawCache = null
      throw err
    } finally {
      _rawCachePromise = null
    }
  })()
  return _rawCachePromise
}

let _overridesCache = null
let _overridesCacheAt = 0
const OVERRIDES_TTL_MS = 15_000

async function loadOverrides({ force = false } = {}) {
  const now = Date.now()
  if (!force && _overridesCache && (now - _overridesCacheAt) < OVERRIDES_TTL_MS) {
    return _overridesCache
  }
  try {
    const version = await getActiveKbVersion()
    const snap = await getDocs(
      collection(db, 'cbcKnowledgeBase', version, 'syllabusOverrides'),
    )
    // Last-write-wins is intentional — overlapping refreshes converge on
    // the most recent fetch; nothing reads _overridesCacheAt between the
    // two assignments below.
    // eslint-disable-next-line require-atomic-updates
    _overridesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    // eslint-disable-next-line require-atomic-updates
    _overridesCacheAt = now
    return _overridesCache
  } catch (err) {
    console.warn('loadOverrides failed (likely unauthenticated)', err)
    _overridesCache = []
    _overridesCacheAt = now
    return _overridesCache
  }
}

/**
 * Returns the merged syllabi shape: subject → sheet → { columns, rows[] }.
 * Each `data` row carries an optional `__override` marker the UI can use
 * to badge edited / inserted entries, and `__base`, the row's name before any
 * change (what an override is saved against).
 */
export async function getMergedSyllabi({ forceOverrides = false } = {}) {
  const [raw, overrides] = await Promise.all([
    loadRawCurriculum(),
    loadOverrides({ force: forceOverrides }),
  ])
  return applySyllabusOverrides(raw, overrides)
}

// `overrideId` names the saved change already on the row, so a renamed row is
// still the same row to the server; `occurrence` tells apart rows that share a
// topic and sub-topic.
export async function saveSyllabusRow({
  studioSubject, sheet, topic, subtopic, cells, mode = 'update', overrideId = '', occurrence = 0,
}) {
  try {
    const res = await upsertSyllabusRowCallable({
      studioSubject, sheet, topic, subtopic, cells, mode, overrideId, occurrence,
    })
    _overridesCache = null
    _overridesCacheAt = 0
    return { ok: true, ...(res?.data || {}) }
  } catch (err) {
    console.error('saveSyllabusRow failed', err)
    return {
      ok: false,
      error: err?.code === 'permission-denied' ?
        'Admin only.' :
        (err?.message || 'Save failed.'),
    }
  }
}

export async function removeSyllabusRow({
  studioSubject, sheet, topic, subtopic, overrideId = '', occurrence = 0,
}) {
  try {
    const res = await deleteSyllabusRowCallable({
      studioSubject, sheet, topic, subtopic, overrideId, occurrence,
    })
    _overridesCache = null
    _overridesCacheAt = 0
    return { ok: true, ...(res?.data || {}) }
  } catch (err) {
    console.error('removeSyllabusRow failed', err)
    return {
      ok: false,
      error: err?.code === 'permission-denied' ?
        'Admin only.' :
        (err?.message || 'Delete failed.'),
    }
  }
}

export async function restoreSyllabusRow({
  studioSubject, sheet, topic, subtopic, overrideId = '', occurrence = 0,
}) {
  try {
    const res = await restoreSyllabusRowCallable({
      studioSubject, sheet, topic, subtopic, overrideId, occurrence,
    })
    _overridesCache = null
    _overridesCacheAt = 0
    return { ok: true, ...(res?.data || {}) }
  } catch (err) {
    console.error('restoreSyllabusRow failed', err)
    return {
      ok: false,
      error: err?.code === 'permission-denied' ?
        'Admin only.' :
        (err?.message || 'Restore failed.'),
    }
  }
}

export function invalidateSyllabiCache() {
  _overridesCache = null
  _overridesCacheAt = 0
  _rawCache = null
  _rawCachePromise = null
}

/**
 * Returns the union of all syllabus topics — the curated rows from
 * curriculum-data.json (with admin overrides applied) plus everything in
 * Firestore's `cbcKnowledgeBase/{version}/topics/*`. Firestore entries
 * take precedence on a (grade, subject, topic) collision, mirroring the
 * server-side `cbcKnowledge.getAllTopics()` precedence so the picker the
 * teacher sees can't drift from what the AI grounds on.
 *
 * Returns an array of KB-shape topic entries:
 *   { id, grade, subject, topic, subtopics, specificOutcomes, ... }
 */
export async function listAllSyllabusTopics() {
  const [merged, firestoreTopics] = await Promise.all([
    getMergedSyllabi().catch(() => ({})),
    listCbcTopics().catch(() => []),
  ])
  const fromSyllabi = syllabiToKbTopics(merged)
  const byKey = new Map()
  for (const t of fromSyllabi) {
    const k = `${String(t.grade).toUpperCase()}|${String(t.subject).toLowerCase()}|${String(t.topic).toLowerCase()}`
    byKey.set(k, { ...t, _source: 'syllabi_studio' })
  }
  for (const t of firestoreTopics || []) {
    const k = `${String(t.grade || '').toUpperCase()}|${String(t.subject || '').toLowerCase()}|${String(t.topic || '').toLowerCase()}`
    byKey.set(k, { ...t, _source: 'firestore' })
  }
  return Array.from(byKey.values())
}
