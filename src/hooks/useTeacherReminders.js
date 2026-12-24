import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFirestore } from './useFirestore'
import { useStudioAvailability } from './useStudioAvailability'
import { listMyGenerations } from '../utils/teacherLibraryService'
import { buildReminders } from '../utils/teacherReminders'

/**
 * The reminders at the top of the teacher's notification panel
 * (features/teacherShell/components/TeacherNotifications).
 *
 * The lists are read only while the panel is open (`enabled`), and nothing is
 * worked out until they have loaded: `status` is 'idle' | 'loading' | 'ready' |
 * 'error', and `reminders` is empty in every state but 'ready'.
 */
export default function useTeacherReminders(currentUser, { enabled = false, isAdmin = false } = {}) {
  const { getMyQuizzes, getMyAssessments } = useFirestore()
  const { isAvailable } = useStudioAvailability({ isAdmin })
  const uid = currentUser?.uid || null

  // { uid, status, generations, papers, quizzes } — tagged with whose lists
  // they are, so a change of account never shows the last teacher's reminders.
  const [loaded, setLoaded] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    if (!enabled || !uid) return undefined
    let cancelled = false
    setLoaded((prev) => (prev?.uid === uid && prev.status === 'ready' ? prev : { uid, status: 'loading' }))
    Promise.all([
      listMyGenerations({ uid }),
      getMyAssessments(uid),
      // Only an admin can finish a draft quiz, so only an admin's are read.
      isAdmin ? getMyQuizzes(uid) : [],
    ])
      .then(([generations, papers, quizzes]) => {
        if (!cancelled) setLoaded({ uid, status: 'ready', generations, papers, quizzes })
      })
      .catch((err) => {
        console.error('useTeacherReminders load:', err)
        if (!cancelled) setLoaded({ uid, status: 'error' })
      })
    return () => { cancelled = true }
  }, [enabled, uid, isAdmin, attempt, getMyQuizzes, getMyAssessments])

  const mine = loaded?.uid === uid ? loaded : null
  const status = mine?.status || 'idle'
  const reminders = useMemo(
    () => (mine?.status === 'ready'
      ? buildReminders({
        generations: mine.generations || [],
        papers: mine.papers || [],
        quizzes: mine.quizzes || [],
        isAvailable,
        isAdmin,
      })
      : []),
    [mine, isAvailable, isAdmin],
  )

  return { reminders, status, retry }
}
