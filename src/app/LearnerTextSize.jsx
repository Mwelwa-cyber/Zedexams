/**
 * Keeps Settings > Text size on the page while a learner page is open, and off
 * everywhere else (teacher, admin, marketing). Headless. A teacher reading the
 * past papers keeps the teachers' own sizes; an admin checking the learner
 * side sees what a learner sees.
 */
import { useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useLearnerTextOnPage } from '../shared/hooks/useLearnerText'
import { isLearnerPage } from '../shared/utils/learnerTextSize'
import { readsPapersOnly } from '../shared/utils/papersOnly'

export default function LearnerTextSize() {
  const { isTeacher, isAdmin } = useAuth()
  const { pathname } = useLocation()
  useLearnerTextOnPage(isLearnerPage(pathname) && !readsPapersOnly({ isTeacher, isAdmin }))
  return null
}
