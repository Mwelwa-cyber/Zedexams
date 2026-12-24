/**
 * savedPaperCopy — the edits to a SAVED paper that its library copy does not
 * have yet, kept on this device (T3-42).
 *
 * A new paper has always had a device draft. A saved one had nothing: a
 * refresh, a closed tab or a dead connection before the next library save lost
 * whatever had just been typed. This is the same idea for a saved paper, one
 * copy per account and paper, written while there are unsaved edits and removed
 * once a save has them.
 *
 * Pure apart from localStorage. Tested under plain `node`.
 */

import { hydrateQuizSections, serializeQuizSections } from '../../../utils/quizSections.js'
import { DRAFT_TTL, buildDraftPayload, isLiveDraft } from './assessmentDraftCore.js'

const PREFIX = 'examprep:assessmentstudio:paper:'
const keyFor = (uid, paperId) => `${PREFIX}${uid}:${paperId}`

function store() {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

// When this page last started saving each paper. A page closed while its save is
// on the way leaves a copy older than the paper, though nobody else saved it.
// Kept short: a later save may be another device's, and then the teacher is asked.
const saveStarts = new Map()
const OWN_SAVE_MS = 30 * 1000

/** A save of this paper is on its way to the library: note it on the copy. */
export function noteSaveStarted(uid, paperId, now = Date.now()) {
  if (!uid || !paperId) return
  const key = keyFor(uid, paperId)
  saveStarts.set(key, now)
  try {
    const copy = JSON.parse(store()?.getItem(key) || 'null')
    if (copy) store().setItem(key, JSON.stringify({ ...copy, saveStartedAt: now }))
  } catch { /* no room: the copy stays as it is */ }
}

/** A picture that lives only in this page. A copy on the device cannot hold it. */
export function holdsUnsavedPicture(sections) {
  return JSON.stringify(sections || []).includes('"blob:')
}

/** Write the copy. False when the device could not keep all of it. */
export function writePaperCopy(uid, paperId, { form, sections, parts }) {
  const storage = store()
  if (!storage || !uid || !paperId) return false
  try {
    storage.setItem(keyFor(uid, paperId), JSON.stringify({
      ...buildDraftPayload({ form, sections, parts }),
      saveStartedAt: saveStarts.get(keyFor(uid, paperId)) || 0,
    }))
    return !holdsUnsavedPicture(sections)
  } catch {
    return false
  }
}

export function clearPaperCopy(uid, paperId) {
  if (!uid || !paperId) return
  try { store()?.removeItem(keyFor(uid, paperId)) } catch { /* storage is blocked: nothing was kept */ }
}

export function readPaperCopy(uid, paperId) {
  if (!uid || !paperId) return null
  try {
    const parsed = JSON.parse(store()?.getItem(keyFor(uid, paperId)) || 'null')
    if (!parsed) return null
    if (isLiveDraft(parsed)) return parsed
    clearPaperCopy(uid, paperId)
    return null
  } catch {
    return null
  }
}

/** Remove copies nobody came back for. */
export function pruneOldPaperCopies(now = Date.now()) {
  const storage = store()
  if (!storage) return
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
    for (const key of keys) {
      if (!key?.startsWith(PREFIX)) continue
      let at = 0
      try { at = Number(JSON.parse(storage.getItem(key))?.savedAt) || 0 } catch { /* unreadable: remove it */ }
      if (now - at > DRAFT_TTL) storage.removeItem(key)
    }
  } catch { /* best effort */ }
}

// Ids are given by a save and are not the teacher's work. The rest is
// bookkeeping the save and the reopening each write in their own way.
const BOOKKEEPING = new Set(['_id', 'localId', 'id', 'teacherEdited', 'imageAssetId', 'imageUploading', 'imageUploadStep'])

function plain(value, key) {
  if (BOOKKEEPING.has(key)) return undefined
  if (value === null || value === '' || value === false) return undefined
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]))
  }
  return value
}

/** The paper as a save would store it, read back, so two routes to one paper agree. */
function contentOf({ form, sections, parts }) {
  const once = serializeQuizSections(sections || [], parts || [])
  const again = hydrateQuizSections(once.questions, once.passages, once.parts, once.pagebreaks)
  const paper = serializeQuizSections(again.sections, again.parts)
  return JSON.stringify(
    { form, questions: paper.questions, passages: paper.passages, parts: paper.parts, pagebreaks: paper.pagebreaks },
    (key, value) => plain(value, key),
  )
}

export function samePaper(a, b) {
  return contentOf(a) === contentOf(b)
}

/**
 * What to do with a copy found when a saved paper opens.
 *
 *   'none'    — no copy, or the saved paper already has everything in it
 *   'restore' — the copy is the newer one, or the save that followed it was
 *               this device's own: put it back
 *   'ask'     — the paper was saved again after the copy was made, somewhere
 *               else, so only the teacher can say which one is right
 */
export function paperCopyDecision({ copy, saved, savedAtMs = 0 }) {
  if (!copy) return 'none'
  if (samePaper(copy, saved)) return 'none'
  const paperAt = Number(savedAtMs) || 0
  const ownSave = Number(copy.saveStartedAt) || 0
  const newest = Math.max(Number(copy.savedAt) || 0, ownSave && ownSave + OWN_SAVE_MS)
  return newest >= paperAt ? 'restore' : 'ask'
}

/** Firestore Timestamp, Date or number → milliseconds; 0 when it cannot be read. */
export function timeMs(value) {
  if (!value) return 0
  if (typeof value === 'number') return value
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : 0
}
