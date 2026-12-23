/**
 * Headless. Takes a new account to the plan it was created to buy.
 *
 * Someone who presses "Go Pro" or "Get Weekly" signed out is sent to
 * /register; the plan they chose waits in utils/signupPlan. The first time
 * they reach their own landing page (after verifying their email, and after a
 * learner's setup wizard), this opens the subscription page on that plan,
 * once. It never opens anything over another page.
 */
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { clearSignupPlan, readSignupPlan, signupPlanPath } from '../utils/signupPlan'

export default function SignupPlanReturn() {
  const { currentUser, userProfile, isAdmin, isTeacher, needsEmailVerification } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!currentUser || !userProfile || needsEmailVerification) return
    if (pathname !== '/dashboard' && pathname !== '/teacher') return
    // A learner with no grade is on their way to the setup wizard.
    if (pathname === '/dashboard' && !userProfile.grade) return
    const chosen = readSignupPlan()
    clearSignupPlan()
    if (!chosen || isAdmin) return
    // They made the other kind of account: that plan is not for it.
    if ((chosen.role === 'teacher') !== Boolean(isTeacher)) return
    navigate(signupPlanPath(chosen), { state: { planId: chosen.planId } })
  }, [currentUser, userProfile, isAdmin, isTeacher, needsEmailVerification, pathname, navigate])

  return null
}
