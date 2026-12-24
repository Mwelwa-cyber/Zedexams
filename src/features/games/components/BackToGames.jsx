/**
 * The two ways a games page draws "Back to Games": the pill at the top and a
 * plain button. Both step back when Games is the page behind, and otherwise
 * take this page's place (useGoUp), so the way out never piles up in history.
 */
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'

export function BackToGamesPill() {
  const goUp = useGoUp('/games')
  return <LearnerBackButton label="Back to Games" onClick={goUp} />
}

export default function BackToGames({ className = 'lhx-btn lhx-btn-soft', children = 'Back to games' }) {
  const goUp = useGoUp('/games')
  return <button type="button" className={className} onClick={goUp}>{children}</button>
}
