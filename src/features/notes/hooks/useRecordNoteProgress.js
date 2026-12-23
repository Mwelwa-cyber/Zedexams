// src/features/notes/hooks/useRecordNoteProgress.js
//
// Records the learner's reading progress while a note is open. Works for every
// note format (it tracks page scroll, not the study-note block model):
//
//   • on open      → status 'in-progress' + lastOpenedAt (never downgrades a
//                    note that's already 'completed')
//   • while reading→ stores the furthest scroll % (throttled writes)
//   • at the bottom→ status 'completed' (≥95% scrolled, or, for notes that fit
//                    on one screen, after a short dwell)
//
// PACED notes (the reader's Learn pass, which reveals one section at a
// time) pass `{ paced: { reached, maxStep } }`. For those the page is only
// as long as the sections revealed so far, so "scrolled to the bottom"
// used to mean "reached the bottom of section 1" — and the note was
// recorded Learned (and earned its XP) after one section. Now a paced note
// completes only once its LAST section has been revealed and read to the
// bottom, and its progress percentage is the sections reached
// (recordNoteStep, written by the page), not a scroll position.
//
// A LOCKED note (a free preview) passes `{ canFinish: false }`: opening it and
// how far the learner got are saved, but it is never recorded as completed,
// however far they scroll or however long they stay.
//
// Safe to call before the note has loaded — it no-ops until `note?.id` exists.

import { useEffect, useRef } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import {
  getNoteProgress, recordNoteOpened, recordNotePercent, recordNoteCompleted,
  NOTE_PROGRESS_STATUS,
} from '../lib/progress'

const COMPLETE_AT = 95   // % scrolled that counts as "read to the end"
const WRITE_STEP = 15    // only persist intermediate progress every +15%
const FIT_DWELL_MS = 6000 // notes that fit on one screen complete after this

// Current scroll position as a 0–100 %. Returns 100 when the page isn't
// scrollable (the whole note already fits on screen).
function scrollPercent() {
  const el = document.documentElement
  const max = el.scrollHeight - el.clientHeight
  if (max <= 4) return 100
  const y = window.scrollY || el.scrollTop || 0
  return Math.round(Math.min(1, y / max) * 100)
}

export function useRecordNoteProgress(note, { paced = null, canFinish = true } = {}) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid
  const noteId = note?.id
  // `known`: the learner's saved record has been read. Until it has, nothing
  // that says "in progress" may be written — the note may be finished.
  const ref = useRef({ completed: false, maxPercent: 0, lastWritten: 0, known: false })
  // Read through a ref inside the listeners, which are bound once per note.
  const pacedRef = useRef(paced)
  pacedRef.current = paced
  const canComplete = canFinish && (!paced || paced.reached >= paced.maxStep)
  const canCompleteRef = useRef(canComplete)
  canCompleteRef.current = canComplete
  const checkRef = useRef(null)

  // Take in the saved record (null = the learner has none).
  const learn = (existing) => {
    const st = ref.current
    st.known = true
    if (st.completed || existing?.status === NOTE_PROGRESS_STATUS.COMPLETED) {
      st.completed = true
      st.maxPercent = 100
    } else {
      const saved = Math.round(existing?.percent || 0)
      st.maxPercent = Math.max(st.maxPercent, saved)
      st.lastWritten = Math.max(st.lastWritten, saved)
    }
  }

  // Write a scroll position, reading the saved record first if it is still
  // unknown; if it still can't be read, the position is left unsaved.
  const savePercent = (percent) => {
    const st = ref.current
    if (st.known) { st.lastWritten = percent; recordNotePercent(uid, note, percent); return }
    if (st.reading) return
    st.reading = true
    getNoteProgress(uid, noteId, { strict: true })
      .then((existing) => {
        learn(existing)
        if (st.completed || !(st.maxPercent > st.lastWritten)) return
        st.lastWritten = st.maxPercent
        recordNotePercent(uid, note, st.maxPercent)
      })
      .catch(() => {})
      .finally(() => { st.reading = false })
  }

  // Record the open once we know the existing state (so we never downgrade a
  // completed note back to in-progress).
  useEffect(() => {
    if (!uid || !noteId) return
    let cancelled = false
    ;(async () => {
      let existing = null
      try {
        existing = await getNoteProgress(uid, noteId, { strict: true })
      } catch {
        if (!cancelled) recordNoteOpened(uid, note, { unknown: true })
        return
      }
      if (cancelled) return
      learn(existing)
      recordNoteOpened(uid, note, { alreadyCompleted: ref.current.completed, isNew: !existing })
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, noteId])

  // Track scroll → percent + completion.
  useEffect(() => {
    if (!uid || !noteId) return
    const st = ref.current
    let dwellTimer = null

    const complete = () => {
      if (st.completed || !canCompleteRef.current) return
      st.completed = true
      st.maxPercent = 100
      const p = pacedRef.current
      recordNoteCompleted(uid, note, p ? { maxStep: p.maxStep } : undefined)
    }

    const onScroll = () => {
      if (st.completed) return
      const p = scrollPercent()
      if (p >= COMPLETE_AT && canCompleteRef.current) { complete(); return }
      // A paced note's progress is its sections (the page writes them).
      if (pacedRef.current) return
      if (p > st.maxPercent) {
        st.maxPercent = p
        if (p - st.lastWritten >= WRITE_STEP) savePercent(p)
      }
    }

    // A note that already fits on one screen has nothing to scroll — count it
    // as read after a short dwell so it doesn't complete the instant it opens.
    const check = () => {
      if (st.completed || !canCompleteRef.current) return
      if (scrollPercent() >= COMPLETE_AT) {
        if (!dwellTimer) dwellTimer = setTimeout(complete, FIT_DWELL_MS)
      }
    }
    checkRef.current = check
    check()

    const flush = () => {
      if (st.completed || pacedRef.current) return
      if (st.maxPercent > st.lastWritten && st.maxPercent > 0) {
        savePercent(st.maxPercent)
      }
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      if (dwellTimer) clearTimeout(dwellTimer)
      checkRef.current = null
      flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, noteId])

  // The last section was just revealed: a short final section may already
  // sit fully on screen, with nothing left to scroll — check now rather
  // than waiting for a scroll that may never come.
  useEffect(() => {
    if (canComplete) checkRef.current?.()
  }, [canComplete])
}
