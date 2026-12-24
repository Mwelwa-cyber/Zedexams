/**
 * FreeSetMeter — one line of text under the progress bar.
 *
 * "3 free questions left", "Last free question", from two questions out. The
 * question's own number is already above it, so it is not repeated here.
 *
 * That is the entire component, and everything it is NOT is the design:
 * no dialog, no button, no close control, nothing dismissible, nothing that
 * moves. A limit that arrives without warning reads as a betrayal; the same
 * limit announced two questions ahead reads as a rule, and the learner braces
 * instead of feeling robbed.
 *
 * There is deliberately no dismiss affordance in the tree at all —
 * `FreeSetMeter.spec.jsx` asserts the absence, because "not dismissible" is
 * the kind of property a well-meaning later change ("let them hide it") takes
 * away without anyone noticing it was load-bearing.
 */

import { meterLabel, shouldShowMeter } from '../../../services/entitlements/freeSet'

/**
 * @param {object} props
 * @param {number} props.questionNumber  1-based
 * @param {boolean} [props.answered]     the question on screen has its answer
 * @param {object} props.freeSet         from resolveFreeSet()
 * @param {boolean} [props.unlocked]     a paid learner never sees it
 */
export default function FreeSetMeter({ questionNumber, freeSet, answered = false, unlocked = false }) {
  if (!shouldShowMeter(questionNumber, freeSet, { unlocked })) return null
  const label = meterLabel(questionNumber, freeSet, { answered })
  if (!label) return null

  return (
    <p className="pq-freemeter">{label}</p>
  )
}
