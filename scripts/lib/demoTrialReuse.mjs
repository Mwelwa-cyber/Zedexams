/**
 * May create-demo-trials.mjs reuse the account that already holds an email?
 *
 * Only one this script made and nobody has paid for since. Anything else is a
 * person's own account (staff share the domain), and writing the demo profile
 * over it would make a teacher or an admin a learner on a trial.
 *
 * @param {object|null} profile users/{uid}, or null when there is none
 * @returns {string|null} why not, or null when it may be reused
 */
export function demoReuseRefusal(profile) {
  if (!profile) return 'email already in use by an account with no profile'
  if (profile.demo !== true || profile.role !== 'learner') return 'email already in use by a real account'
  const provider = profile.subscriptionProvider
  if (provider && provider !== 'manual_grant') return 'this demo account now has a paid plan'
  return null
}
