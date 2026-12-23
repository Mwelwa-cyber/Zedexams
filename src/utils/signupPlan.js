/**
 * The plan a signed-out visitor chose on /pricing or /grade-7, kept until
 * their new account can buy it.
 *
 * Between the choice and the checkout sit sign-up, the email link (which
 * often opens in another tab) and, for a learner, the setup wizard. A query
 * string does not survive that, so the choice waits in localStorage on this
 * device — the way captureReferralFromUrl keeps a referral code.
 * `SignupPlanReturn` (src/app) uses it once and forgets it.
 *
 * It carries no price and grants nothing: the checkout still quotes the plan
 * from the server.
 */
const KEY = 'zedexams:signup-plan'
/** A choice older than this is not acted on. */
export const SIGNUP_PLAN_TTL_MS = 24 * 60 * 60 * 1000

/** The page each audience buys on. The Grade 7 pack is sold on its own page. */
export function signupPlanPath({ role, planId }) {
  if (role === 'teacher') return '/teacher/subscription'
  return String(planId || '').startsWith('grade7_') ? '/grade-7' : '/my-subscription'
}

/** Keeps the latest choice. Choosing a free plan (no `planId`) forgets an earlier paid one. */
export function rememberSignupPlan({ role, planId }, now = Date.now()) {
  if (role !== 'teacher' && role !== 'learner') return
  if (!planId) { clearSignupPlan(); return }
  try { localStorage.setItem(KEY, JSON.stringify({ role, planId, at: now })) } catch { /* storage off: they choose again */ }
}

/** `{ role, planId }`, or null when there is none, or it is old or unreadable. */
export function readSignupPlan(now = Date.now()) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!v || typeof v.planId !== 'string' || !['teacher', 'learner'].includes(v.role)) return null
    const age = now - Number(v.at)
    if (!(age >= 0 && age < SIGNUP_PLAN_TTL_MS)) return null
    return { role: v.role, planId: v.planId }
  } catch { return null }
}

export function clearSignupPlan() {
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}
