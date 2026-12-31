/**
 * Puff's answers (functions/puffAsk): the one door to them, for Puff itself
 * and for the admin's list of saved answers.
 */
const TRY_PLAN = 'zedexams:puff-try-plan'
export const PLANS = Object.freeze(['free', 'trial', 'pro', 'max'])
/** The plan an admin tries Puff as, kept on this device. The server takes it from an admin only. */
export function tryPlan() {
  try { const plan = localStorage.getItem(TRY_PLAN); return PLANS.includes(plan) ? plan : null } catch { return null }
}
export function setTryPlan(plan) {
  try { if (plan) localStorage.setItem(TRY_PLAN, plan); else localStorage.removeItem(TRY_PLAN) } catch { /* it stays as it is */ }
}

export async function askPuff(data) {
  const [{ getFunctions, httpsCallable }, { default: app }] = await Promise.all([import('firebase/functions'), import('../firebase/config')])
  const plan = tryPlan()
  const { data: reply } = await httpsCallable(getFunctions(app, 'us-central1'), 'askPuff', { timeout: 100000 })(plan ? { ...data, tryPlan: plan } : data)
  return reply
}
/** The sound in a reply of {do: 'voice'}. */
export const soundOf = (reply) => new Blob([Uint8Array.from(atob(reply.audioBase64), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' })
