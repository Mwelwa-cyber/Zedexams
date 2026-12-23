import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import {
  getFlashcardProgress,
  saveFlashcardProgress,
} from '../services/flashcardProgress'

/**
 * Loads and persists mastery state for a single flashcard deck.
 *
 * Nothing is saved until the stored marks have LOADED: a save replaces the
 * whole stored list, so saving over a read that failed or is still on its way
 * would wipe the marks we never saw. Marks made before then are held, laid over
 * the loaded list when it arrives, and saved with it. After a failed read, the
 * next mark or the connection coming back tries the read again.
 *
 * @param {string|null} deckId  — the generationId of the saved deck.
 *   Pass null/undefined when there is no persisted deck (e.g. a freshly
 *   generated deck that hasn't been saved yet).
 *
 * @returns {{
 *   masteredCards: Set<number>,
 *   loading: boolean,
 *   markMastered: (index: number, totalCards: number) => void,
 *   markReview:   (index: number, totalCards: number) => void,
 * }}
 */
export function useFlashcardProgress(deckId) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const [masteredCards, setMasteredCards] = useState(() => new Set())
  const [loading, setLoading] = useState(false)
  // The deck being studied: its marks, whether the stored list has loaded, and
  // the marks made before it did (card index → mastered). One object per
  // user + deck, so a read that answers late cannot touch the next deck.
  const sessionRef = useRef(null)

  const load = useCallback((session) => {
    if (session.loading || session.loaded) return
    session.loading = true
    setLoading(true)
    getFlashcardProgress(session.uid, session.deckId)
      .then((rec) => {
        if (sessionRef.current !== session) return
        const next = new Set(rec?.masteredCards || [])
        let changed = false
        for (const [index, mastered] of session.pending) {
          if (next.has(index) === mastered) continue
          changed = true
          if (mastered) next.add(index)
          else next.delete(index)
        }
        session.pending.clear()
        session.loaded = true
        session.marks = next
        setMasteredCards(next)
        if (changed) save(session)
      })
      .catch(() => {})
      .finally(() => {
        session.loading = false
        if (sessionRef.current === session) setLoading(false)
      })
  }, [])

  useEffect(() => {
    setMasteredCards(new Set())
    if (!uid || !deckId) {
      sessionRef.current = null
      return undefined
    }
    const session = { uid, deckId, marks: new Set(), loaded: false, loading: false, pending: new Map(), totalCards: 0 }
    sessionRef.current = session
    load(session)
    const onOnline = () => load(session)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('online', onOnline)
      if (sessionRef.current === session) sessionRef.current = null
    }
  }, [uid, deckId, load])

  const mark = useCallback((index, mastered, totalCards) => {
    const session = sessionRef.current
    if (!session) {
      // No saved deck to keep the marks on: they last as long as the screen.
      setMasteredCards((prev) => withMark(prev, index, mastered))
      return
    }
    const next = withMark(session.marks, index, mastered)
    if (next === session.marks) return
    session.marks = next
    session.totalCards = totalCards
    setMasteredCards(next)
    if (session.loaded) {
      save(session)
    } else {
      session.pending.set(index, mastered)
      load(session)
    }
  }, [load])

  const markMastered = useCallback((index, totalCards) => mark(index, true, totalCards), [mark])
  const markReview = useCallback((index, totalCards) => mark(index, false, totalCards), [mark])

  return { masteredCards, loading, markMastered, markReview }
}

/** The set with one card marked or cleared; the SAME set when nothing changes. */
function withMark(set, index, mastered) {
  if (set.has(index) === mastered) return set
  const next = new Set(set)
  if (mastered) next.add(index)
  else next.delete(index)
  return next
}

function save(session) {
  const cards = Array.from(session.marks).sort((a, b) => a - b)
  Promise.resolve(saveFlashcardProgress(session.uid, session.deckId, cards, session.totalCards)).catch(() => {})
}
