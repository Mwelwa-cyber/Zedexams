/**
 * Pure rules for the classic Lesson Editor's local draft (no React, no storage
 * I/O — the editor owns that). Node-tested: lessonDraftCore.test.js.
 *
 * The editor used to WRITE `zedexams-lesson-draft-<mode>` after every edit and
 * label the toolbar "Auto-saved", but nothing ever READ it back, so a refresh
 * lost the lesson regardless. The old key also carried no user id, so on a
 * shared device one teacher's draft sat where the next could find it. The new
 * key is `zedexams-lesson-draft:<uid>:<lessonId|new>`; the old un-namespaced
 * keys are never restored (their `savedAt` was an ISO string, which
 * `parseLessonDraft` refuses) and are swept by `legacyLessonDraftKeys`.
 */

import { createEmptyLesson } from './lessonConstants.js'

export const LESSON_DRAFT_TTL = 7 * 24 * 60 * 60 * 1000 // 7 days, as every other draft here
const KEY_PREFIX = 'zedexams-lesson-draft'

export function lessonDraftKey(uid, lessonId) {
  if (!uid) return null
  return `${KEY_PREFIX}:${uid}:${lessonId || 'new'}`
}

// Slide ids are random per createEmptyLesson(), so "untouched" can never be a
// raw JSON compare. Strip every `id` and compare CONTENT.
function stripIds(value) {
  if (Array.isArray(value)) return value.map(stripIds)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (k === 'id') continue
      out[k] = stripIds(v)
    }
    return out
  }
  return value
}

export function lessonSignature(form, quickNotes) {
  return JSON.stringify([stripIds(form), String(quickNotes || '')])
}

/**
 * What to write, or `null` for "nothing worth saving". A new lesson is
 * untouched while it still matches the lesson it started as (`startForm`, which
 * may carry the teacher's own class), else the empty lesson for its mode; an edited one
 * while it still matches the signature captured when it finished loading.
 */
export function buildLessonDraftPayload({
  uid, lessonId, selectedMode, loading, form, quickNotes, baselineSignature, startForm, now = Date.now(),
}) {
  const key = lessonDraftKey(uid, lessonId)
  if (!key || !selectedMode || loading || !form) return null
  const current = lessonSignature(form, quickNotes)
  const baseline = lessonId
    ? baselineSignature
    : lessonSignature(startForm || createEmptyLesson(selectedMode), '')
  if (!baseline || current === baseline) return null
  return {
    key,
    draft: { form, quickNotes: String(quickNotes || ''), selectedMode, savedAt: now },
  }
}

export function parseLessonDraft(raw, now = Date.now()) {
  if (!raw) return null
  let parsed
  try { parsed = JSON.parse(raw) } catch { return null }
  if (!parsed || typeof parsed !== 'object') return null
  if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > LESSON_DRAFT_TTL) return null
  if (!parsed.form || typeof parsed.form !== 'object') return null
  if (typeof parsed.selectedMode !== 'string' || !parsed.selectedMode) return null
  return parsed
}

/**
 * A new lesson has nothing to clobber, so a live draft always restores. An
 * existing lesson restores only when the draft is NEWER than the saved copy —
 * otherwise restoring would silently overwrite a later save from another device.
 * An unknown server time counts as "draft wins": a draft only exists because
 * its edits were never saved.
 */
export function shouldRestoreLessonDraft(draft, { isEditing, serverUpdatedAtMs = 0 }) {
  if (!draft) return false
  if (!isEditing) return true
  return draft.savedAt > (Number(serverUpdatedAtMs) || 0)
}

/** Old un-namespaced keys to sweep. `storage` is anything with length + key(i). */
export function legacyLessonDraftKeys(storage) {
  const out = []
  if (!storage || typeof storage.key !== 'function') return out
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i)
    if (typeof k === 'string' && k.startsWith(`${KEY_PREFIX}-`)) out.push(k)
  }
  return out
}
