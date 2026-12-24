/**
 * A plain "Back to Games" button for a card or an end screen. The back button
 * at the top of a page is LearnerPageTop's, with useBackTo('/games').
 * It never piles up in history (navHistoryCore).
 */
import { useGoUp } from '../../../shared/hooks/useGoBack.js'

export default function BackToGames({ className = 'lhx-btn lhx-btn-second', children = 'Back to Games' }) {
  const goUp = useGoUp('/games')
  return <button type="button" className={className} onClick={goUp}>{children}</button>
}
