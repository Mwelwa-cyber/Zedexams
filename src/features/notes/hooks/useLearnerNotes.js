// src/features/notes/hooks/useLearnerNotes.js
//
// The published notes of a grade, for the Notes hub, kept up to date while the
// page is open.
//
// The hub lists notes and shows none of their words, so it follows
// `notesIndex/{grade}`, the one small document the server keeps for a grade,
// and a second visit draws from this device at once. When that list cannot be
// used (not built yet, refused, days old, or built before it carried what the
// hub needs) it follows the notes themselves, in full, as it always did.
// `lib/hubNote.js` reads either kind.
//
// Notes share the `lessons` Firestore collection with slide-based lessons.
// Slide-only docs belong on /lessons and are dropped here.

import { useCallback, useEffect, useState } from 'react'
import { subscribeLearnerNotes, subscribeNotesList } from '../lib/firestore'

function isReadingNote(doc) {
  if (!doc) return false
  if (doc.noteFormat) return true
  return !(doc.slideCount > 0) && !(Array.isArray(doc.slides) && doc.slides.length > 0)
}

export function useLearnerNotes({ grade }) {
  const [notes, setNotes]     = useState([])
  const [loading, setLoading] = useState(!!grade)
  const [error, setError]     = useState(null)
  // Bumping reloadKey tears down + re-creates the subscription, which is how
  // the "Try again" button recovers from a read error.
  const [reloadKey, setReloadKey] = useState(0)
  const reload = useCallback(() => setReloadKey(k => k + 1), [])

  useEffect(() => {
    if (!grade) {
      setNotes([])
      setLoading(false)
      return undefined
    }
    setLoading(true)
    setError(null)
    const show = (next) => { setNotes(next.filter(isReadingNote)); setLoading(false); setError(null) }
    let stopNotes = null
    let ended = false
    const stopList = subscribeNotesList({ grade }, show, () => {
      if (ended || stopNotes) return
      stopNotes = subscribeLearnerNotes({ grade }, show, (err) => { setError(err); setLoading(false) })
    })
    return () => { ended = true; stopList(); stopNotes?.() }
  }, [grade, reloadKey])

  return { allNotes: notes, loading, error, reload }
}
