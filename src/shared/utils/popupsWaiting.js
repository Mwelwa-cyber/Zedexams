/**
 * Pop-ups that are due and only waiting for a quiet moment ("Your plan ends
 * tomorrow", the plan offer after a win). They live in different features and
 * never at the same place in the page, so each says here that it is next, and
 * a less important one (Home's question about reminders) lets it go first.
 *
 *   useEffect(() => (due ? holdPopupTurn('plan-ending') : undefined), [due])
 */
const waiting = new Set()

/** @returns {() => void} call it when the pop-up is no longer due */
export function holdPopupTurn(name) {
  const turn = { name }
  waiting.add(turn)
  return () => { waiting.delete(turn) }
}

export const popupIsWaiting = () => waiting.size > 0
