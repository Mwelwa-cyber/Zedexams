/**
 * Take this teacher's copies out of the Template Bank now, after they turned
 * "Share my lesson plans" off. The server refuses while the switch is on, and
 * does the same on their next saved plan if this call does not get through.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../firebase/config'

const callable = httpsCallable(getFunctions(app, 'us-central1'), 'recordTemplateInteraction', { timeout: 35_000 })

export async function takeDownSharedPlans() {
  await callable({ action: 'withdraw' })
}
