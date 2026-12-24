// src/features/notes/hooks/useAdminNotes.js
//
// Real-time list of every note for the admin, with filters and search.
// Subject, grade and status are asked of the server; the search runs over all
// the rows that came back.

import { useCallback, useEffect, useState, useMemo } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { fetchMakerNames, subscribeAdminNotes } from '../lib/firestore'

const NO_NOTES = []
// How long to wait for the server before saying the list did not load.
const GIVE_UP_MS = 10_000

export function useAdminNotes({ subject = 'all', grade = 'all', status = 'all', mine = false, search = '' } = {}) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const [notes, setNotes]     = useState(null) // null = not known yet
  const [failed, setFailed]   = useState(false)
  const [names, setNames]     = useState({})
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!uid) return undefined
    setNotes(null)
    setFailed(false)
    // A weak connection does not fail, it only never answers.
    const timer = setTimeout(() => setFailed(true), GIVE_UP_MS)
    const stop = subscribeAdminNotes(
      {
        createdBy: mine ? uid : undefined,
        subject: subject === 'all' ? undefined : subject,
        grade:   grade   === 'all' ? undefined : grade,
        status:  status  === 'all' ? undefined : status,
      },
      // An empty answer from the device is "could not look", never "no notes".
      (next, { blind }) => {
        if (blind) { setNotes(null); if (navigator.onLine === false) setFailed(true); return }
        clearTimeout(timer)
        setNotes(next)
        setFailed(false)
      },
      () => { clearTimeout(timer); setNotes(null); setFailed(true) },
    )
    return () => { clearTimeout(timer); stop() }
  }, [uid, subject, grade, status, mine, attempt])

  // Who made each note.
  const makers = useMemo(() => [...new Set((notes || []).map((n) => n.createdBy).filter(Boolean))].sort().join(','), [notes])
  useEffect(() => {
    if (!makers) return undefined
    let on = true
    fetchMakerNames(makers.split(',')).then((found) => { if (on) setNames(found) }).catch(() => {})
    return () => { on = false }
  }, [makers])

  const shown = useMemo(() => {
    if (!notes) return NO_NOTES
    const asked = search.toLowerCase().split(/\s+/).filter(Boolean)
    if (!asked.length) return notes
    return notes.filter((n) => {
      const text = `${n.title || ''} ${n.subject || ''} grade ${n.grade || ''} ${names[n.createdBy] || ''}`.toLowerCase()
      return asked.every((w) => text.includes(w))
    })
  }, [notes, search, names])

  return {
    notes: shown,
    names,
    loading: notes === null && !failed,
    failed,
    totalCount: notes ? notes.length : null,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
  }
}
