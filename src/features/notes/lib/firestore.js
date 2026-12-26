// src/features/notes/lib/firestore.js
//
// All Firestore operations for notes live here. UI components and hooks
// call these — never the SDK directly.
//
// Notes are stored in the existing `lessons` collection alongside the
// older slide-built lessons (which carry `noteFormat: undefined` and a
// `slides[]` array). Field names here mirror the lessons schema:
//   createdBy (not authorId), grade as string '4'|'5'|'6', term/week as strings.

import {
  collection, doc, query, where, orderBy, limit as fsLimit,
  getDoc, getDocs, addDoc, updateDoc, runTransaction,
  serverTimestamp, onSnapshot,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { NOTE_STATUS, NOTE_FORMAT, normalizeSubject } from '../../../config/curriculum'
import { buildNoteSearchText } from '../reader/readerCore'
import { deleteLessonDoc } from '../../../utils/deleteLessonDoc'
import { loadGradeMaterials, usableNotesList } from '../../../utils/notesList'
import { hasHubFields } from './hubNote'
import { isBlindEmpty } from '../../../shared/utils/liveRead'

const NOTES = 'lessons'

const toGrade  = (v) => v == null || v === '' ? null : String(v)
const toString = (v) => v == null || v === '' ? null : String(v)

// ─── reads ───────────────────────────────────────────────────────────

/** Get a single note by id. Returns { id, ...data } or null. */
export async function getNote(id) {
  if (!id) return null
  const snap = await getDoc(doc(db, NOTES, id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

/** Follow a note's status, so an editor left open notices that the note went
 *  live (or came back) from another tab or by another admin. */
export function watchNoteStatus(id, onStatus) {
  if (!id) return () => {}
  return onSnapshot(
    doc(db, NOTES, id),
    (snap) => { if (snap.exists()) onStatus(snap.data().status || NOTE_STATUS.DRAFT) },
    (err) => console.warn('[notes] watchNoteStatus error:', err),
  )
}

/**
 * Follow every note, newest edit first, with optional filters. Admin pages
 * only: the `lessons` rule lets an admin list all notes, and refuses this
 * query to anyone else. `createdBy` narrows it to one author.
 * `onChange(notes, { blind })`: blind means an empty answer that came from this
 * device, not from the server, so it does not say there are no notes.
 */
export function subscribeAdminNotes({ createdBy, subject, grade, status } = {}, onChange, onError) {
  const constraints = []
  if (createdBy) constraints.push(where('createdBy', '==', createdBy))
  if (subject) constraints.push(where('subject', '==', subject))
  if (grade)   constraints.push(where('grade', '==', String(grade)))
  if (status)  constraints.push(where('status', '==', status))
  constraints.push(orderBy('updatedAt', 'desc'))

  const q = query(collection(db, NOTES), ...constraints)
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => onChange(snap.docs.map(d => ({ id: d.id, ...d.data() })), { blind: isBlindEmpty(snap) }),
    (err) => {
      console.error('[notes] subscribeAdminNotes error:', err)
      onError?.(err)
    },
  )
}

const makerNames = new Map()

/** The names of the people who made the listed notes: `{ uid: name }`. A name
 *  that cannot be read is left out. Each person is looked up once. */
export async function fetchMakerNames(uids) {
  await Promise.all([...new Set(uids)].filter((u) => u && !makerNames.has(u)).map(async (uid) => {
    try {
      const snap = await getDoc(doc(db, 'users', uid))
      if (snap.exists()) makerNames.set(uid, snap.data().displayName || snap.data().email || '')
    } catch { /* looked up again next time */ }
  }))
  return Object.fromEntries(makerNames)
}

/** Subscribe to published notes for a specific grade (used by the learner side).
 *
 * NOTE: must filter by `isPublished` (boolean), not `status`. The Firestore
 * rule for the lessons collection grants learner reads via
 * `resource.data.isPublished == true`, and Firestore requires the query
 * to include that exact field. publishNote / unpublishNote write both
 * fields in lock-step so they always agree.
 */
export function subscribeLearnerNotes({ grade, subject }, onChange, onError) {
  if (!grade) {
    onChange([])
    return () => {}
  }
  const constraints = [
    where('isPublished', '==', true),
    where('grade', '==', String(grade)),
  ]
  if (subject) constraints.push(where('subject', '==', subject))
  constraints.push(orderBy('publishedAt', 'desc'))

  const q = query(collection(db, NOTES), ...constraints)
  return onSnapshot(
    q,
    (snap) => onChange(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('[notes] subscribeLearnerNotes error:', err)
      onError?.(err)
    },
  )
}

/** How long a copy on this device that cannot be used waits for the server's. */
const NOTES_LIST_WAIT_MS = 4000

/**
 * Follow a grade's small notes list for the Notes hub. Calls `onChange` with
 * its entries (the copy on this device first, then the server's), or
 * `onUnusable` once, and nothing more, when the hub must read the notes
 * themselves. Returns an unsubscribe function.
 */
export function subscribeNotesList({ grade }, onChange, onUnusable) {
  let stop = () => {}
  let timer = null
  let ended = false
  let shown = null
  const end = () => { if (ended) return; ended = true; clearTimeout(timer); stop() }
  const giveUp = () => { if (!ended) { end(); onUnusable() } }
  stop = onSnapshot(
    doc(db, 'notesIndex', String(grade)),
    // The server's answer is news even when it changes nothing: it is what says
    // the list is still being kept.
    { includeMetadataChanges: true },
    (snap) => {
      if (ended) return
      const fromCache = snap.metadata?.fromCache === true
      const list = usableNotesList(snap, { checkAge: !fromCache })
      if (list && hasHubFields(list)) {
        clearTimeout(timer)
        timer = null
        const stamp = JSON.stringify(list)
        if (stamp !== shown) { shown = stamp; onChange(list) }
        return
      }
      if (!fromCache || !snap.exists()) { giveUp(); return }
      if (timer == null) timer = setTimeout(giveUp, NOTES_LIST_WAIT_MS)
    },
    giveUp,
  )
  if (ended) stop()
  return end
}

/**
 * One-shot fetch of a grade's published notes, words included — used by the
 * teacher Books & Guides page, which needs each note's blocks to tell a reader
 * note and find its quiz. A page that only names notes wants `fetchLearnerNotesList`. Bounded by `limit` (default 200).
 */
export async function fetchLearnerNotes({ grade, limit = 200, throwOnError = false } = {}) {
  if (!grade) return []
  try {
    const snap = await getDocs(query(
      collection(db, NOTES),
      where('isPublished', '==', true),
      where('grade', '==', String(grade)),
      orderBy('publishedAt', 'desc'),
      fsLimit(limit),
    ))
    // Offline, Firestore answers with whatever is saved on the device. An
    // empty answer from there is not "this grade has no notes".
    if (throwOnError && snap.empty && snap.metadata?.fromCache) throw new Error('offline')
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (err) {
    console.error('[notes] fetchLearnerNotes error:', err)
    if (throwOnError) throw err
    return []
  }
}

/**
 * A grade's published notes by NAME: id, title, subject, topic, term. For the
 * pages that only list topics (Take a quiz, Study a topic, search), so they
 * read the server's small list and not every note in full; the full notes are
 * the fallback when that list cannot be used. Never throws: [] on any failure.
 */
export async function fetchLearnerNotesList({ grade } = {}) {
  if (!grade) return []
  try {
    return (await loadGradeMaterials(String(grade))).materials
  } catch (err) {
    console.error('[notes] fetchLearnerNotesList error:', err)
    return []
  }
}

/**
 * Published notes for ONE grade and subject. Used by the quiz result page to
 * find the note on a topic the learner got wrong, so it reads one subject's
 * notes rather than the whole grade's.
 *
 * Three equality filters and no ordering, so Firestore serves it from the
 * single-field indexes and no composite index is needed. `subject` is the
 * stored display label (createNote normalises it), so the caller's value is
 * normalised the same way. Never throws: [] on any failure.
 */
export async function fetchLearnerNotesForSubject({ grade, subject, limit = 80 } = {}) {
  const label = normalizeSubject(subject)
  if (!grade || !label) return []
  try {
    const snap = await getDocs(query(
      collection(db, NOTES),
      where('isPublished', '==', true),
      where('grade', '==', String(grade)),
      where('subject', '==', label),
      fsLimit(limit),
    ))
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (err) {
    console.error('[notes] fetchLearnerNotesForSubject error:', err)
    return []
  }
}

// ─── writes ──────────────────────────────────────────────────────────

/**
 * Create a new note in the lessons collection.
 * Required: title, subject, grade, createdBy.
 * Returns the new note id.
 */
export async function createNote(data) {
  const required = ['title', 'subject', 'grade', 'createdBy']
  for (const key of required) {
    if (data[key] == null || data[key] === '') {
      throw new Error(`createNote: missing required field "${key}"`)
    }
  }

  const noteFormat = data.noteFormat || NOTE_FORMAT.RICH_TEXT

  const payload = {
    title:        String(data.title).trim(),
    // Repair a stray curriculum slug ("mathematics") to its display label
    // ("Mathematics"). The note editor only offers labels today, so this is
    // defensive — it future-proofs against any importer that writes a slug.
    subject:      normalizeSubject(data.subject),
    grade:        toGrade(data.grade),
    noteFormat,
    content:      noteFormat === NOTE_FORMAT.RICH_TEXT ? (data.content || '') : '',
    excerpt:      data.excerpt || '',
    // Visual slide-notes carry their whole deck ({header, theme, slides[]})
    // and a link back to the aiGenerations draft they were generated from.
    deck:             noteFormat === NOTE_FORMAT.VISUAL ? (data.deck || null) : null,
    sourceGenerationId: noteFormat === NOTE_FORMAT.VISUAL ? (data.sourceGenerationId || null) : null,
    // Structured study notes store their block array (parallel to `deck`).
    blocks:           noteFormat === NOTE_FORMAT.STUDY ? (Array.isArray(data.blocks) ? data.blocks : []) : null,
    // A study note's recorded reading (noteReadings.webReadingFor), when it has one.
    ...(noteFormat === NOTE_FORMAT.STUDY && data.reading && typeof data.reading === 'object' ? { reading: data.reading } : {}),
    fileUrl:      noteFormat === NOTE_FORMAT.FILE ? (data.fileUrl || null) : null,
    fileName:     noteFormat === NOTE_FORMAT.FILE ? (data.fileName || null) : null,
    storagePath:  noteFormat === NOTE_FORMAT.FILE ? (data.storagePath || null) : null,
    fileSize:     noteFormat === NOTE_FORMAT.FILE ? (data.fileSize || null) : null,
    status:       data.status || NOTE_STATUS.DRAFT,
    isPublished:  false,
    publishedAt:  null,
    term:         toString(data.term),
    week:         toString(data.week),
    assetBatchId: data.assetBatchId || null,
    // Optional 16:9 cover illustration shown on the learner note card.
    coverImage:   data.coverImage || null,
    // Stable key for idempotent seed imports (skip a note that's already seeded).
    seedKey:      data.seedKey || null,
    // What the Notes hub searches this note by: title + subject +
    // headings + key points, lower-cased (readerCore.buildNoteSearchText).
    // Stamped here so the cross-subject search can reach INTO a note
    // without the hub loading every note's blocks. Notes written before
    // this field existed are searched on a value the hub recomputes with
    // the same function, so both are searched identically.
    searchText:   buildNoteSearchText(
      // The NORMALISED subject, matching the stored field — a raw slug
      // ("integrated-science") would not be found by anyone typing the
      // subject as they read it on the page.
      { title: data.title, subject: normalizeSubject(data.subject), topic: data.topic },
      noteFormat === NOTE_FORMAT.STUDY && Array.isArray(data.blocks) ? data.blocks : [],
    ),
    createdBy:    data.createdBy,
    createdAt:    serverTimestamp(),
    updatedAt:    serverTimestamp(),
  }

  const ref = await addDoc(collection(db, NOTES), payload)
  return ref.id
}

/**
 * Update an existing note. Pass only the fields you want to change.
 * Status changes go through publishNote / unpublishNote — don't update status here.
 */
export async function updateNote(id, patch) {
  if (!id) throw new Error('updateNote: id is required')
  await updateDoc(doc(db, NOTES, id), await readyToStore(patch, () => getNote(id)))
}

/**
 * The note editor's save. `updateNote` offline waits on the device and is sent
 * whenever the connection returns, whatever the note has become by then: words
 * typed into a draft could reach learners hours after somebody published it.
 * This one saves now or fails. `check(stored)` sees the note as it is on the
 * server and throws to refuse the save.
 */
export async function saveNote(id, patch, check = () => {}) {
  if (!id) throw new Error('saveNote: id is required')
  if (globalThis.navigator?.onLine === false) throw Object.assign(new Error('No internet.'), { code: 'unavailable' })
  const ref = doc(db, NOTES, id)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new Error('The note is gone.')
    const stored = { id, ...snap.data() }
    check(stored)
    tx.update(ref, await readyToStore(patch, () => stored))
  })
}

/** A patch as it is stored. `readStored` is asked only when the patch needs it. */
async function readyToStore(patch, readStored) {
  if ('status' in patch) {
    throw new Error('updateNote: use publishNote/unpublishNote to change status')
  }

  const safe = { ...patch, updatedAt: serverTimestamp() }
  if ('subject' in safe) safe.subject = normalizeSubject(safe.subject)
  if ('grade' in safe) safe.grade = toGrade(safe.grade)
  if ('term'  in safe) safe.term  = toString(safe.term)
  if ('week'  in safe) safe.week  = toString(safe.week)
  if ('title' in safe && typeof safe.title === 'string') safe.title = safe.title.trim()

  // Editing a note edits BOTH views, so the search index has to move with
  // it. Recomputed only when an input to it changed, and from the note as
  // it will be AFTER the patch — a title-only edit still needs the
  // stored headings, so the existing doc supplies whatever the patch
  // does not.
  if ('title' in safe || 'subject' in safe || 'blocks' in safe || 'topic' in safe) {
    const existing = 'blocks' in safe && 'title' in safe && 'subject' in safe
      ? null
      : await readStored()
    safe.searchText = buildNoteSearchText(
      {
        title:   'title'   in safe ? safe.title   : existing?.title,
        subject: 'subject' in safe ? safe.subject : existing?.subject,
        topic:   'topic'   in safe ? safe.topic   : existing?.topic,
      },
      Array.isArray('blocks' in safe ? safe.blocks : existing?.blocks)
        ? ('blocks' in safe ? safe.blocks : existing.blocks)
        : [],
    )
  }
  return safe
}

/** Mark a note as published, stamping publishedAt. */
export async function publishNote(id) {
  if (!id) throw new Error('publishNote: id is required')
  await updateDoc(doc(db, NOTES, id), {
    status:      NOTE_STATUS.PUBLISHED,
    isPublished: true,
    publishedAt: serverTimestamp(),
    updatedAt:   serverTimestamp(),
  })
}

/** Move a note back to draft state. `unpublishedAt` tells the notes import that
 *  an admin did this, so it does not publish the note again (seedImport.js). */
export async function unpublishNote(id) {
  if (!id) throw new Error('unpublishNote: id is required')
  await updateDoc(doc(db, NOTES, id), {
    status:      NOTE_STATUS.DRAFT,
    isPublished: false,
    publishedAt: null,
    unpublishedAt: serverTimestamp(),
    updatedAt:   serverTimestamp(),
  })
}

/** Delete a note. Caller is responsible for removing any attached file from Storage first. */
export async function deleteNote(id) {
  if (!id) throw new Error('deleteNote: id is required')
  await deleteLessonDoc(id)
}
