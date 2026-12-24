// src/features/notes/hooks/useNextNote.js
//
// The note that follows this one in the subject's order, skipping any the
// learner has already finished.
//
// `enabled` turns true when the learner reaches the end of the note, so the two
// reads below are never made on opening one.
//
// The ORDER is the subject screen's, and that rule lives in learnerHome. It is
// pure and reached through that feature's front door with a dynamic import, so
// the reader's chunk does not take on the rest of the door.

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import { fetchLearnerNotesForSubject } from '../lib/firestore'
import { fetchCompletedNoteIds } from '../lib/progress'

// After this the end of the note stops waiting and offers something else.
const GIVE_UP_MS = 8000

/**
 * @returns `{ finding: true }` until there is an answer, null when no note
 *   follows (or it could not be found: offline is the usual reason), else
 *   `{ title, open }`.
 */
export function useNextNote(note, enabled) {
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const [next, setNext] = useState(undefined)

  const noteId = note?.id
  const grade = note?.grade
  const subject = note?.subject

  useEffect(() => {
    setNext(undefined)
    if (!enabled) return undefined
    if (!noteId || !grade || !subject) { setNext(null); return undefined }
    let done = false
    // The first answer stands: a button must not change under a finger.
    const answer = (value) => { if (!done) { done = true; setNext(value) } }
    const timer = setTimeout(() => answer(null), GIVE_UP_MS)
    Promise.all([
      import('../../learnerHome'),
      fetchLearnerNotesForSubject({ grade, subject }),
      fetchCompletedNoteIds(uid),
    ])
      .then(([order, notes, completedIds]) => answer(order.nextSubjectNote({
        subjectId: order.subjectIdOf(subject),
        grade,
        notes,
        currentId: noteId,
        completedIds,
      }) || null))
      .catch(() => answer(null))
    return () => { done = true; clearTimeout(timer) }
  }, [enabled, noteId, grade, subject, uid])

  return useMemo(() => (next === undefined ? { finding: true } : next && {
    title: next.title,
    open: () => {
      capture('note_up_next', { subject })
      // REPLACE: the finished note gives its place in history to the next one,
      // so back from there goes to wherever this note was opened from rather
      // than through every note read in a row.
      navigate(`/notes/${next.id}`, { replace: true })
    },
  }), [next, navigate, subject])
}
