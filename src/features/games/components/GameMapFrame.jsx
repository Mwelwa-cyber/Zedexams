/**
 * The page frame of a game that has a map: Spelling, Story Trail, Number
 * Path and Fraction Ladder.
 *
 * These games mount bare (PlayGame mounts them outside LearnerLayout), so a
 * learner on a computer who opened one found the side menu gone: the only
 * way to Home, Papers or Notes was back through the games list. The games
 * mock-up draws the map screens with the learner's menu beside them, and the
 * rounds full-screen without it.
 *
 * So the frame is asked, per screen, whether the menu belongs (`menu`):
 *
 *   • On a MAP screen on a computer (1000px and wider, the width at which
 *     the learner pages show their side menu) it is the learner shell's own
 *     root: `.lhx` with the sidebar gutter and the learner's menu colour,
 *     and the same menu component every learner page draws.
 *   • Everywhere else it is the bare frame these games always had. That
 *     includes every round, and every phone: a map on a phone keeps its
 *     "Play" button at the bottom of the screen, where a bottom bar would
 *     sit on top of it.
 *
 * The menu is fetched only when it is going to be drawn, and a chunk that
 * will not load costs the menu, never the game.
 */
import { Suspense, lazy, useEffect, useState } from 'react'
import '../../../shared/styles/zStudyChrome.css'
import useLearnerMenuColour from '../../../shared/hooks/useLearnerMenuColour.js'
import { menuColourClass } from '../../../shared/utils/learnerMenuColour.js'
import { useAuth } from '../../../contexts/AuthContext'
import { readsPapersOnly } from '../../../shared/utils/papersOnly'
import { canOpenLearnerRoutes, getRoleLandingPath, hasLearnerAccountPages } from '../../../utils/navigation'

/** The width from which the learner pages draw their menu as a sidebar. */
export const MENU_MIN_WIDTH = 1000
const WIDE_QUERY = `(min-width: ${MENU_MIN_WIDTH}px)`

const LearnerMenu = lazy(() => import('../../learnerHome/index.js')
  .then((m) => ({ default: m.LearnerBottomNav }))
  .catch(() => ({ default: () => null })))

function isWide() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(WIDE_QUERY).matches
}

/** True on a screen wide enough for the side menu; follows a resized window. */
function useWideScreen() {
  const [wide, setWide] = useState(isWide)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const query = window.matchMedia(WIDE_QUERY)
    const sync = () => setWide(query.matches)
    sync()
    // `addListener` is what old Android WebViews have.
    if (query.addEventListener) query.addEventListener('change', sync)
    else if (query.addListener) query.addListener(sync)
    return () => {
      if (query.removeEventListener) query.removeEventListener('change', sync)
      else if (query.removeListener) query.removeListener(sync)
    }
  }, [])
  return wide
}

export default function GameMapFrame({ menu = false, children }) {
  const wide = useWideScreen()
  const [menuColour] = useLearnerMenuColour()
  const { currentUser, userProfile, isTeacher, isAdmin } = useAuth()
  const withMenu = menu && wide
  if (!withMenu) return <div className="lhx lhx-bare">{children}</div>
  // The same things LearnerShell hands the menu.
  const learnerRoutesOpen = !currentUser || !userProfile || canOpenLearnerRoutes(userProfile)
  return (
    <div className={['lhx', 'lhx-game-map', menuColourClass(menuColour)].filter(Boolean).join(' ')}>
      {children}
      <Suspense fallback={null}>
        <LearnerMenu
          learnerRoutesOpen={learnerRoutesOpen}
          papersOnly={readsPapersOnly({ isTeacher, isAdmin })}
          homePath={getRoleLandingPath(userProfile)}
          grade={currentUser ? userProfile?.grade ?? null : null}
          accountLinks={Boolean(currentUser) && hasLearnerAccountPages(userProfile)}
        />
      </Suspense>
    </div>
  )
}
