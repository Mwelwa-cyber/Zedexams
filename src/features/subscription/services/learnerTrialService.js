/**
 * Start the learner's free trial — the client half of
 * functions/learnerTrial/activateLearnerTrial.js. Sends nothing but the
 * caller's sign-in: the server decides eligibility and the end time, and a
 * repeated call returns the same trial rather than a new one.
 *
 * Firebase is loaded on first use, not at module load, so the screens that
 * offer the trial (the unlock sheet, the learner shell) don't pull the
 * functions SDK in, and a component test that never presses the button never
 * touches Firebase.
 *
 * @return {Promise<{ok: true, alreadyActive: boolean, learnerTrialEndsAtMs: number}>}
 * @throws on refusal; `err.message` is written for the learner to read.
 */
let functionsRef = null

export async function activateLearnerTrial() {
  if (!functionsRef) {
    const [{ getFunctions }, { default: app }] = await Promise.all([
      import('firebase/functions'),
      import('../../../firebase/config'),
    ])
    functionsRef = getFunctions(app, 'us-central1')
  }
  const { httpsCallable } = await import('firebase/functions')
  const call = httpsCallable(functionsRef, 'activateLearnerTrial')
  const res = await call({})
  return res?.data
}
