/**
 * Headless. Takes a new account to what it was created for.
 *
 * Someone who presses "Go Pro" or "Get Weekly" signed out is sent to
 * /register; the plan they chose waits in utils/signupPlan, and the page they
 * were on (a past paper, a game) in utils/returnTo. The first time they reach
 * their own landing page (after verifying their email, and after a learner's
 * setup wizard), this opens the subscription page on that plan, or else that
 * page. With both waiting the plan is first, and the page opens the next time
 * they are home. Each opens once, and never over another page. Nobody is asked
 * to pay for what their account already has.
 */
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { clearSignupPlan, readSignupPlan, signupPlanPath } from '../utils/signupPlan'
import { clearReturnTo, readReturnTo } from '../utils/returnTo'
import { resolvePostAuthPath } from '../utils/navigation'
import { PLANS, getPlanTier, hasPremiumAccess } from '../engines/payment-engine/subscriptionConfig'

/** Does this account already have what the chosen plan would open? */
function alreadyHas(profile, { role, planId }, page) {
  if (role === 'teacher') {
    const tier = getPlanTier(profile)
    return tier === 'max' || (tier === 'pro' && PLANS[planId]?.tier !== 'max')
  }
  if (!hasPremiumAccess(profile)) return false
  // A free trial opens the page they were on. With no page waiting they chose
  // to buy, and a trial does not stop that.
  return Boolean(page) || hasPremiumAccess({ ...profile, learnerTrialEndsAt: null })
}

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
    // A plan chosen for the other kind of account is not for this one.
    const page = readReturnTo()
    // Another address than `page` comes back when this account cannot open it.
    const opens = resolvePostAuthPath(userProfile, page, pathname)
    if (chosen && !isAdmin && (chosen.role === 'teacher') === Boolean(isTeacher) && !alreadyHas(userProfile, chosen, page)) {
      navigate(signupPlanPath(chosen), { state: { planId: chosen.planId } })
      return
    }
    clearReturnTo()
    // A page this account cannot open is dropped.
    if (page && opens === page) navigate(page)
  }, [currentUser, userProfile, isAdmin, isTeacher, needsEmailVerification, pathname, navigate])

  return null
}
