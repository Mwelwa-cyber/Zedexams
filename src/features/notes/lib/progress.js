// src/features/notes/lib/progress.js
//
// Per-learner reading progress for notes. One document per learner+note in the
// `noteProgress` collection, keyed `{uid}_{noteId}` so a learner only ever
// addresses their own records (the Firestore rule also pins `uid` to the
// caller). UI talks to these helpers — never the SDK directly.
//
// Document shape:
//   { uid, noteId, grade, subject, title,
//     status: 'in-progress' | 'completed',
//     percent: 0..100,
//     step?, maxStep?   (reader notes: furthest section revealed in Learn,
//                        and the note's section count — the resume point
//                        that follows the learner across devices)
//     startedAt?, lastOpenedAt?, completedAt?, updatedAt }

import {
  collection, doc, getDoc, getDocs, setDoc, query, where, onSnapshot, serverTimestamp,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { recordLearning } from '../../../utils/learningDay'

const COL = 'noteProgress'

export const NOTE_PROGRESS_STATUS = {
  NOT_STARTED: 'not-started',
  IN_PROGRESS: 'in-progress',
  COMPLETED:   'completed',
}

const idFor = (uid, noteId) => `${uid}_${noteId}`

// ─── reads ───────────────────────────────────────────────────────────

/**
 * Subscribe to all of a learner's progress records.
 * Calls onChange with a `{ [noteId]: progress }` map. Returns an unsubscribe.
 */
export function subscribeNoteProgress(uid, onChange, onError) {
  if (!uid) {
    onChange({})
    return () => {}
  }
  const q = query(collection(db, COL), where('uid', '==', uid))
  return onSnapshot(
    q,
    (snap) => {
      const map = {}
      snap.docs.forEach((d) => {
        const data = d.data()
        if (data?.noteId) map[data.noteId] = { id: d.id, ...data }
      })
      onChange(map)
    },
    (err) => {
      console.error('[notes] subscribeNoteProgress error:', err)
      onError?.(err)
    },
  )
}

/** Read a single progress record, or null. Best-effort: a denied/failed read
 * resolves to null rather than rejecting, so it never becomes "Missing or
 * insufficient permissions" noise. Null then means either "no record" or
 * "could not read". A caller that WRITES on the answer must tell them apart
 * (or it turns a finished note back to in-progress): it passes `strict`,
 * which rejects on a failed read, and handles that. */
export async function getNoteProgress(uid, noteId, { strict = false } = {}) {
  if (!uid || !noteId) return null
  try {
    const snap = await getDoc(doc(db, COL, idFor(uid, noteId)))
    return snap.exists() ? { id: snap.id, ...snap.data() } : null
  } catch (err) {
    console.warn('[notes] progress read skipped:', err?.code || err?.message || err)
    if (strict) throw err
    return null
  }
}

/** The ids of every note this learner has finished, read once. Best-effort:
 * an empty set on any failure, so a caller treats every note as unread. */
export async function fetchCompletedNoteIds(uid) {
  const done = new Set()
  if (!uid) return done
  try {
    const snap = await getDocs(query(collection(db, COL), where('uid', '==', uid)))
    snap.docs.forEach((d) => {
      const data = d.data()
      if (data?.noteId && data.status === NOTE_PROGRESS_STATUS.COMPLETED) done.add(data.noteId)
    })
  } catch (err) {
    console.warn('[notes] progress list skipped:', err?.code || err?.message || err)
  }
  return done
}

// ─── writes ──────────────────────────────────────────────────────────

/** Merge a patch onto a learner's progress record, always re-stamping the note metadata.
 *
 * Reading progress is best-effort telemetry — the callers in
 * useRecordNoteProgress fire these writes without awaiting. A failed write
 * (most often `permission-denied` from a listener firing after sign-out, or
 * a transient offline/network error) must therefore never escape as an
 * unhandled promise rejection: that was surfacing as "Missing or insufficient
 * permissions" client_errors on /notes/:id even though the reading experience
 * is unaffected. Swallow it here, logged but not thrown. */
async function writeNoteProgress(uid, note, patch) {
  if (!uid || !note?.id) return
  try {
    await setDoc(
      doc(db, COL, idFor(uid, note.id)),
      {
        uid,
        noteId: note.id,
        grade: note.grade != null ? String(note.grade) : null,
        subject: note.subject || null,
        title: note.title || null,
        ...patch,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
  } catch (err) {
    console.warn('[notes] progress write skipped:', err?.code || err?.message || err)
  }
}

/** Record that the learner opened the note. Never downgrades a completed note.
 * `unknown`: the existing record could not be read, so only the open itself
 * is recorded — no status, which might undo a finished note. */
export function recordNoteOpened(uid, note, { alreadyCompleted = false, isNew = false, unknown = false } = {}) {
  const patch = { lastOpenedAt: serverTimestamp() }
  if (unknown) return writeNoteProgress(uid, note, patch)
  if (isNew) patch.startedAt = serverTimestamp()
  if (!alreadyCompleted) patch.status = NOTE_PROGRESS_STATUS.IN_PROGRESS
  return writeNoteProgress(uid, note, patch)
}

/** Record the furthest read position (kept under the completion threshold). */
export function recordNotePercent(uid, note, percent) {
  return writeNoteProgress(uid, note, {
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    status: NOTE_PROGRESS_STATUS.IN_PROGRESS,
  })
}

/** Record the furthest Learn section reached (reader notes). `patch` is
 * readingResume.stepProgress's `{ step, maxStep, percent }` — never 100:
 * finishing is recordNoteCompleted's job, once the last section is read. */
export function recordNoteStep(uid, note, { step, maxStep, percent }) {
  return writeNoteProgress(uid, note, {
    step, maxStep, percent,
    status: NOTE_PROGRESS_STATUS.IN_PROGRESS,
  })
}

/** Mark the note completed (idempotent — completedAt is merged once). */
export function recordNoteCompleted(uid, note, { maxStep } = {}) {
  // A finished note counts today towards the streak and earns XP. Never throws.
  if (uid && note?.id) recordLearning({ kind: 'note', id: note.id })
  const patch = {
    status: NOTE_PROGRESS_STATUS.COMPLETED,
    percent: 100,
    completedAt: serverTimestamp(),
  }
  if (Number.isFinite(maxStep) && maxStep >= 0) Object.assign(patch, { step: maxStep, maxStep })
  return writeNoteProgress(uid, note, patch)
}
