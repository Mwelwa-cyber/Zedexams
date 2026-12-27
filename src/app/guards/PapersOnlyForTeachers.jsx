import { Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { readsPapersOnly } from '../../shared/utils/papersOnly'

/**
 * The past-paper quiz, timed practice and topic quiz routes, for a teacher:
 * they read the papers and take no quiz (owner, 2026-12-26). An old, shared or
 * typed link to one opens that paper instead, or the list of papers when the
 * link names no paper. Everyone else (learners, signed-out visitors, admins
 * checking a quiz) gets the page exactly as before, with nothing to wait for:
 * these routes are public, so an account still loading is let through and a
 * teacher is moved on once their profile says so.
 */
export default function PapersOnlyForTeachers({ children }) {
  const { isTeacher, isAdmin } = useAuth()
  const { paperId } = useParams()
  if (!readsPapersOnly({ isTeacher, isAdmin })) return children
  return <Navigate to={paperId ? `/papers/${encodeURIComponent(paperId)}` : '/papers'} replace />
}
