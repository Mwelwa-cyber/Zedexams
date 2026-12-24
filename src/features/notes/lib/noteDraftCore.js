// A note's waiting changes, kept on this device.
//
// While a note is published, typing never reaches learners: the edit is kept
// here until the admin presses "Update the live note". A note that cannot be
// saved yet (no title or subject) is kept the same way. Pure apart from the
// localStorage calls at the end, which never throw.

import { normalizeSubject } from '../../../config/curriculum.js'

const PREFIX = 'zedexams-note-draft:'

export const noteDraftKey = (uid, noteId) => `${PREFIX}${uid}:${noteId || 'new'}`
/** Where a draft waits when its note was changed by somebody since, so new
 *  typing does not write over it. */
export const olderDraftKey = (key) => `${key}:old`

// The same value whatever order the keys came back in.
function stable(value) {
  if (Array.isArray(value)) return `[${value.map((v) => stable(v ?? null)).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

function hash(text) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${text.length}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`
}

const text = (v) => (v == null ? '' : String(v).trim())

/**
 * A short mark of a note's stored words. A draft remembers the mark of the note
 * it was started from, so a note that was changed since is noticed instead of
 * being quietly put back. Takes a note as read, or the payload just saved.
 */
export function noteSignature(note) {
  if (!note) return ''
  return hash(stable({
    title: text(note.title),
    subject: text(normalizeSubject(note.subject)),
    grade: text(note.grade),
    term: text(note.term),
    week: text(note.week),
    noteFormat: text(note.noteFormat),
    content: note.content || '',
    blocks: Array.isArray(note.blocks) ? note.blocks : [],
    fileUrl: text(note.fileUrl),
  }))
}

export function buildNoteDraft({ base, form, now = Date.now() }) {
  return { v: 1, base: base || '', savedAt: now, form }
}

/** The saved draft, or null for anything that is not one. */
export function parseNoteDraft(raw) {
  let d
  try { d = JSON.parse(raw) } catch { return null }
  if (!d || d.v !== 1 || !d.form || typeof d.form !== 'object') return null
  if (!Array.isArray(d.form.blocks) || typeof d.form.noteFormat !== 'string') return null
  return d
}

export function readNoteDraft(key) {
  try { return parseNoteDraft(localStorage.getItem(key)) } catch { return null }
}

/** False when the device could not keep it (full, or storage is blocked). */
export function writeNoteDraft(key, draft) {
  try { localStorage.setItem(key, JSON.stringify(draft)); return true } catch { return false }
}

export function removeNoteDraft(key) {
  try { localStorage.removeItem(key) } catch { /* nothing to remove */ }
}

/** The notes this person has waiting changes for on this device. */
export function notesWithDrafts(uid) {
  const found = new Set()
  try {
    const start = `${PREFIX}${uid}:`
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (k?.startsWith(start)) found.add(k.slice(start.length).replace(/:old$/, ''))
    }
  } catch { /* storage blocked: nothing to show */ }
  return found
}
