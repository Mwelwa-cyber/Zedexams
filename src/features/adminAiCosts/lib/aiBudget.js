/**
 * aiBudget — client helper for the admin-only budget-enforcement summary.
 *
 * Wraps the `getAiBudgetEnforcement` callable (server-side admin-gated).
 * The reservation buckets it reports on are server-only in Firestore rules,
 * so this callable is the dashboard's only read path to them.
 *
 * Returns:
 *   {
 *     month,                       // 'YYYY-MM'
 *     budget,                      // getBudgetStatus() shape (enabled, mode,
 *                                  //   budgetUsd, monthCostUsd, ratio, …)
 *     limit,                       // the typed and the automatic limit, and the
 *                                  //   range allowed; null if not readable
 *     reservedNowUsd,              // total held in the budget buckets
 *     enforcedProviders,           // providers on the hard reservation gate
 *     providers: [{ provider, settledUsd, settledCount, openUsd, openCount }],
 *     releasedCount, expiredCount, // month-wide failure/reclaim counts
 *     partial,                     // true when an aggregate read degraded
 *   }
 */

import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

const fns = getFunctions(app, 'us-central1')
const getAiBudgetEnforcementCallable = httpsCallable(fns, 'getAiBudgetEnforcement')
const setAiMonthlyLimitCallable = httpsCallable(fns, 'setAiMonthlyLimit')

export async function getBudgetEnforcement() {
  const result = await getAiBudgetEnforcementCallable({})
  return result.data
}

/**
 * Changes the limit that stops the AI. `limitUsd`: whole dollars, or null for
 * the automatic limit. `typedAgainUsd`: the same number typed a second time,
 * which the server wants for a big jump.
 */
export async function saveAiMonthlyLimit({ limitUsd, typedAgainUsd = null }) {
  return (await setAiMonthlyLimitCallable({ limitUsd, typedAgainUsd })).data
}
