/**
 * useLessonResume — records slide-lesson progress into the existing
 * `noteProgress` collection (docId {uid}_{lessonId}) with
 * `resourceType: 'lesson'`, so the dashboard's Continue Learning card
 * can offer a true "Continue Lesson" (resume priority 1) without a new
 * collection or rules change (the noteProgress validator constrains
 * only its known fields; extra fields like resourceType pass).
 *
 * Write budget per viewing session (never per slide tap):
 *   • mount    — one "opened / in-progress" write
 *   • complete — one "completed" write
 *   • leave    — one final-position write (unmount / tab hidden)
 *
 * A finished lesson stays finished. Opening it again on another phone, or
 * replaying it and leaving half way, only updates `lastOpenedAt` — so the
 * stored record is read once before anything is written.
 */
import { useEffect, useRef } from 'react'
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../../../firebase/config'

const idFor = (uid, lessonId) => `${uid}_${lessonId}`

/**
 * Whether the stored record already says completed. null = could not be read
 * (offline, nothing cached): the position is then left alone rather than risk
 * taking a finished lesson back.
 */
async function readCompleted(uid, lesson) {
  try {
    const snap = await getDoc(doc(db, 'noteProgress', idFor(uid, lesson.id)))
    return snap.exists() && snap.data()?.status === 'completed'
  } catch {
    return null
  }
}

function write(uid, lesson, patch) {
  if (!uid || !lesson?.id) return
  try {
    setDoc(
      doc(db, 'noteProgress', idFor(uid, lesson.id)),
      {
        uid,
        noteId: lesson.id,
        resourceType: 'lesson',
        grade: lesson.grade != null ? String(lesson.grade) : null,
        subject: lesson.subject || null,
        title: lesson.title || null,
        ...patch,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch((err) => {
      console.warn('[lessons] progress write skipped:', err?.code || err?.message || err)
    })
  } catch (err) {
    console.warn('[lessons] progress write skipped:', err?.code || err?.message || err)
  }
}

export default function useLessonResume({ uid, lesson, index, slideCount, complete }) {
  // Latest position in a ref so leave-writes never re-run the effect.
  const posRef = useRef({ index: 0, slideCount: 0, complete: false })
  posRef.current = { index, slideCount, complete }
  // The lesson finished in this session, by id.
  const finishedId = useRef(null)

  useEffect(() => {
    if (!uid || !lesson?.id) return undefined
    const stored = readCompleted(uid, lesson)

    const percentNow = () => {
      const { index: i, slideCount: n } = posRef.current
      if (!n) return 0
      // Cap below 100 — only the explicit completion screen counts as done.
      return Math.min(99, Math.round(((i + 1) / n) * 100))
    }

    stored.then((completed) => {
      const mayMove = completed === false && finishedId.current !== lesson.id
      write(uid, lesson, { lastOpenedAt: serverTimestamp(), ...(mayMove ? { status: 'in-progress' } : {}) })
    }).catch(() => {})

    const flush = () => {
      // Finishing has its own write below; here only an unfinished position.
      if (posRef.current.complete || finishedId.current === lesson.id) return
      const percent = percentNow()
      stored.then((completed) => {
        if (completed !== false || finishedId.current === lesson.id) return
        write(uid, lesson, { percent, status: 'in-progress' })
      }).catch(() => {})
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      flush()
    }
  }, [uid, lesson])

  // One extra write at the moment of completion (don't wait for leave).
  useEffect(() => {
    if (complete && uid && lesson?.id && finishedId.current !== lesson.id) {
      finishedId.current = lesson.id
      write(uid, lesson, { percent: 100, status: 'completed', completedAt: serverTimestamp() })
    }
  }, [complete, uid, lesson])
}
