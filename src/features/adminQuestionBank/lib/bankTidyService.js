/**
 * The tidyQuestionBank callable (functions/questionBankTidy/), for the "Copies"
 * box on /admin/question-review. The server works out what is a copy; this only
 * sends the groups it answered with back to it.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'

// The server refuses more than 100 groups in one call.
const GROUPS_AT_ONCE = 50

let callable = null
async function ask(data) {
  callable ||= httpsCallable(getFunctions(app, regionFor('tidyQuestionBank')), 'tidyQuestionBank', { timeout: 300_000 })
  return (await callable(data)).data
}

/** One press of a button: everything sent under it is undone together. */
export const newRun = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`

/** What could be put away. Changes nothing. */
export const findCopies = () => ask({ action: 'plan' })

/**
 * Put away the extra copies in these groups of a plan.
 * `onProgress(putAway)` runs after each part, and `shouldStop()` is asked between them.
 */
export async function putCopiesAway(groups, { onProgress = () => {}, shouldStop = () => false } = {}) {
  const run = newRun()
  const out = { putAway: 0, failed: 0 }
  for (let i = 0; i < groups.length && !shouldStop(); i += GROUPS_AT_ONCE) {
    const part = groups.slice(i, i + GROUPS_AT_ONCE).map(g => [g.keep, ...g.copies.map(c => c.id)])
    const done = await ask({ action: 'putAway', run, groups: part })
    out.putAway += done.putAway
    out.failed += done.failed
    onProgress(out.putAway)
  }
  return out
}

/** The question whose marked answer is right, out of all the ids in its group. */
export const chooseAnswer = (ids, right) => ask({ action: 'choose', run: newRun(), ids, right })

/**
 * Questions whose choices are typed in their words as well, and the published
 * quizzes with the same fault. Changes nothing.
 * @returns {{found: {id, ids, shared, before, after}[], quizzes: {id, title, numbers}[]}}
 */
export const findTypedTwice = () => ask({ action: 'typedTwice' })

/** What the bank holds, for the import: [{id, fingerprint, ownerId, masterEligible, reviewStatus}]. */
export const questionsInBank = async () => (await ask({ action: 'known' })).rows

/** Put a clean-up back. Returns how many questions came back. */
export async function undoTidy(run) {
  let back = 0
  for (;;) {
    const part = await ask({ action: 'undo', run })
    back += part.back
    if (part.done) return back
  }
}
