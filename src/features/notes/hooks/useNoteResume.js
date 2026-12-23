// src/features/notes/hooks/useNoteResume.js
//
// Where the learner stopped in a note's Learn pass, from this device AND
// their account — so a note started on a phone resumes on a tablet or in
// the Android app (lib/readingResume.js explains the two places).
//
// Returns:
//   • remote   — the learner's noteProgress record (null when signed out,
//                new to the note, offline or slow);
//   • settled  — true once that read has answered or given up. The page
//                waits for it before mounting the reader, because the
//                reader seeds its first section from the resume point;
//   • recordStep(step, maxStep) — called on every section revealed in
//                Learn: keeps this device's marker and, when the account
//                is further behind, the account's.
//
// The account read is capped at READ_TIMEOUT_MS: a slow or offline
// connection must never hold a note closed — the device marker alone is
// a fine answer then.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { getNoteProgress, recordNoteStep, NOTE_PROGRESS_STATUS } from '../lib/progress'
import { writeLearnStep } from '../lib/learnStep'
import { stepProgress } from '../lib/readingResume'

const READ_TIMEOUT_MS = 1800

export function useNoteResume(noteId, note, { record = true } = {}) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  // The answer for ONE note id: `{ id, remote }`. Settled means "answered
  // for this id", so a stale answer for another note never counts.
  const [answer, setAnswer] = useState({ id: null, remote: null })
  // Furthest step already in the account; steps never move backwards there.
  const knownRef = useRef(0)
  const completedRef = useRef(false)
  // The account's record has been read for this note. Until then a section
  // may not be written: it says "in progress", and the note may be finished.
  const readRef = useRef(false)

  useEffect(() => {
    if (!uid || !noteId) return
    let cancelled = false
    let timedOut = false
    knownRef.current = 0
    completedRef.current = false
    readRef.current = false
    const timer = setTimeout(() => {
      if (cancelled) return
      timedOut = true
      setAnswer({ id: noteId, remote: null })
    }, READ_TIMEOUT_MS)
    getNoteProgress(uid, noteId, { strict: true }).then((rec) => {
      if (cancelled) return
      clearTimeout(timer)
      readRef.current = true
      knownRef.current = Math.max(knownRef.current, Number(rec?.step) || 0)
      completedRef.current = rec?.status === NOTE_PROGRESS_STATUS.COMPLETED
      // Too late to choose where the reader opens — the reader already
      // has; the record still guards the writes above.
      if (!timedOut) setAnswer({ id: noteId, remote: rec || null })
    }).catch(() => {
      // Could not read it: open from this device's marker. recordStep reads
      // again before it writes.
      if (!cancelled && !timedOut) { clearTimeout(timer); setAnswer({ id: noteId, remote: null }) }
    })
    return () => { cancelled = true; clearTimeout(timer) }
  }, [uid, noteId])

  const settled = !uid || !noteId || answer.id === noteId
  const remote = answer.id === noteId ? answer.remote : null

  const noteIdRef = useRef(noteId)
  noteIdRef.current = noteId
  const recordRef = useRef(record)
  recordRef.current = record

  const recordStep = useCallback((step, maxStep) => {
    writeLearnStep(noteId, step)
    if (!uid || !note?.id || !recordRef.current) return
    const send = () => {
      // A finished note re-read from the top stays finished.
      if (completedRef.current) return
      if (!(step > knownRef.current)) return
      knownRef.current = step
      recordNoteStep(uid, note, stepProgress(step, maxStep))
    }
    if (readRef.current) { send(); return }
    getNoteProgress(uid, noteId, { strict: true }).then((rec) => {
      if (noteIdRef.current !== noteId) return
      readRef.current = true
      knownRef.current = Math.max(knownRef.current, Number(rec?.step) || 0)
      if (rec?.status === NOTE_PROGRESS_STATUS.COMPLETED) completedRef.current = true
      send()
    }).catch(() => {})
  }, [uid, note, noteId])

  return { remote, settled, recordStep }
}
