// src/features/notes/components/NextNoteCard.jsx
//
// "Up next" at the end of a note: the note that follows this one in the
// subject's order, skipping any the learner has already finished.
//
// It sits in the reader's footer, which the reader renders only once the
// last section is on screen — so the two reads below are made by a learner
// who has reached the end, never on every open. Either read failing (offline
// is the usual reason) leaves no card rather than a broken one.
//
// The ORDER is the subject screen's, and that rule lives in learnerHome. It
// is pure and reached through that feature's front door with a dynamic
// import, so the reader's chunk does not take on the rest of the door.

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { capture } from '../../../utils/analytics'
import { fetchLearnerNotesForSubject } from '../lib/firestore'
import { fetchCompletedNoteIds } from '../lib/progress'

export default function NextNoteCard({ note }) {
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const [next, setNext] = useState(null)

  const noteId = note?.id
  const grade = note?.grade
  const subject = note?.subject

  useEffect(() => {
    setNext(null)
    if (!noteId || !grade || !subject) return undefined
    let stale = false
    Promise.all([
      import('../../learnerHome'),
      fetchLearnerNotesForSubject({ grade, subject }),
      fetchCompletedNoteIds(uid),
    ])
      .then(([order, notes, completedIds]) => {
        if (stale) return
        setNext(order.nextSubjectNote({
          subjectId: order.subjectIdOf(subject),
          grade,
          notes,
          currentId: noteId,
          completedIds,
        }))
      })
      .catch(() => {})
    return () => { stale = true }
  }, [noteId, grade, subject, uid])

  if (!next) return null

  const open = () => {
    capture('note_up_next', { subject })
    // REPLACE: the finished note gives its place in history to the next one,
    // so back from there goes to wherever this note was opened from rather
    // than through every note read in a row.
    navigate(`/notes/${next.id}`, { replace: true })
  }

  return (
    <section className="lhx-saved-note" data-testid="note-up-next" aria-labelledby="note-up-next-title">
      <div className="lhx-saved-note-line" id="note-up-next-title">Up next: {next.title}</div>
      <button type="button" className="lhx-btn lhx-btn-block" onClick={open}>
        Read the next note
      </button>
    </section>
  )
}
