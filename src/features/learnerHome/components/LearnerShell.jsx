/**
 * LearnerShell — the shared scaffold for learner surfaces: scoped design
 * system (`.lhx`, prototype-v3 indigo/coral look), page column, offline
 * indicator, the back-online toast and the persistent 5-tab navigation
 * (bottom bar on phones, left sidebar on desktop).
 *
 * Headers are per-page on purpose — the prototype shows the glass topbar
 * on Home and back-rows everywhere else — so this component carries no
 * header of its own. Mount it once as a layout route via LearnerLayout
 * so the navigation never remounts between tab changes.
 *
 * ## The one account-specific thing the chrome draws
 *
 * This shell used to render nothing that depended on who was looking, and
 * `/papers` and `/games` are unguarded on the strength of that. The claim
 * was never quite true: the bar's Home tab pointed at `/dashboard`, which
 * `LearnerOnlyRoute` refuses to a teacher — so a teacher browsing the
 * public past-paper archive was handed a Home button that answered
 * "Teacher accounts stay in the teacher portal", inside this shell. So the
 * shell now reads the profile for exactly one purpose: telling the bar who
 * it is drawing for, which includes "nobody": a visitor is offered Sign in
 * and Create free account (VisitorSignIn). A signed-out visitor still gets
 * the full five tabs (see
 * `resolveLearnerTabs`), which is what keeps the route crawlable and the
 * sign-in funnel intact.
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../../../shared/styles/zStudyChrome.css'
import '../../../shared/styles/zStudyBackgrounds.css'
import { TAP_GUARD_MS, tapClock } from '../../../shared/hooks/useTapGuard.js'
import useLearnerBackground from '../../../shared/hooks/useLearnerBackground.js'
import { backgroundClass } from '../../../shared/utils/learnerBackground.js'
import LearnerBottomNav from './LearnerBottomNav'
import { VisitorTopRow } from './VisitorSignIn'
import { hasAuthSessionHint } from '../../../firebase/authSessionHint'
import { takeVisitorWork } from '../../../shared/utils/visitorWork'
import PlanReminder from './PlanReminder'
import { BlopGuide } from '../../blopWelcome'
import LearnerTrialCard from './LearnerTrialCard'
import { useNetworkStatus } from '../../../hooks/useNetworkStatus'
import { useAuth } from '../../../contexts/AuthContext'
import { readsPapersOnly } from '../../../shared/utils/papersOnly'
import { canOpenLearnerRoutes, getRoleLandingPath, hasLearnerAccountPages } from '../../../utils/navigation'
import { PAGE_WIDTH, learnerPageWidth } from '../lib/learnerPageWidth'

// Lazy, and mounted in the SHELL rather than on a page, because an account
// counting down to deletion is not something to discover by navigating to the
// right screen. It renders nothing at all for the overwhelming majority of
// learners — no request, no banner, and the chunk is never fetched.
const DeletionPendingBanner = lazy(() => import('./DeletionPendingBanner'))

// "A learner in your grade wants to race you" — the live-challenge pop-up.
// In the shell so it can reach a learner on Home, Notes or Papers, and never
// over a quiz, paper or race (those screens are outside the shell). It
// renders nothing unless a same-grade learner is actually waiting.
// A chunk that fails to load (a dropped connection) costs the nudge, never
// the shell: the import settles to an empty component instead of throwing.
const DuelNudge = lazy(() => import('../../games/index.js')
  .then((m) => ({ default: m.DuelNudge }))
  .catch(() => ({ default: () => null })))

const BACK_ONLINE_MS = 4000

/**
 * A double tap opens a page once. While the next page downloads, the old one
 * is still under the finger, so the second tap used to add the same page to
 * history again and Back then seemed to do nothing. The second tap is dropped
 * only while a page is on its way, and only for the length of a double tap, so
 * a learner who changes their mind can still tap something else.
 */
function useOneOpenPerDoubleTap(location) {
  const shownHref = useRef(null)
  const tappedAt = useRef(-Infinity)
  useLayoutEffect(() => { shownHref.current = window.location.href }, [location])
  return useCallback((event) => {
    const now = tapClock.now()
    const opening = shownHref.current !== null && shownHref.current !== window.location.href
    if (opening && now - tappedAt.current < TAP_GUARD_MS) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    tappedAt.current = now
  }, [])
}

export default function LearnerShell({ children }) {
  const online = useNetworkStatus()
  const offline = online === false
  // The hubs have a desktop layout and take the wide column; a single list
  // or a page of reading keeps the narrower one. Decided per route — see
  // learnerPageWidth.
  const location = useLocation()
  const { pathname } = location
  const onClickCapture = useOneOpenPerDoubleTap(location)
  const wide = learnerPageWidth(pathname) === PAGE_WIDTH.WIDE
  // The learner's Z-Study background (Settings > Background), behind every
  // learner page: full on Home and the Background screen, soft elsewhere.
  const [backgroundChoice] = useLearnerBackground()
  // `zs-menu`: the side menu takes the learner's theme colour, which is on
  // <html> (Settings > Theme colour, shared/utils/learnerThemeColour.js).
  const rootClass = ['lhx', 'zs-menu', backgroundClass(pathname, backgroundChoice)]
    .filter(Boolean).join(' ')
  // A signed-out visitor is "open": there is no account for the guard to
  // refuse, and tapping a learner tab sends them through sign-in and back to
  // the tab they wanted. `homePath` is read only when the answer is no, so a
  // visitor never needs one.
  const { currentUser, userProfile, authReady, isTeacher, isAdmin } = useAuth()
  const learnerRoutesOpen = !currentUser || !userProfile || canOpenLearnerRoutes(userProfile)

  // Nobody is signed in. A phone that remembers a sign-in is given time to
  // restore it, so a learner never sees Sign in flash past.
  const visitor = !currentUser && (authReady || !hasAuthSessionHint())
  // What they did before joining comes with them, from the first page they open.
  useEffect(() => { takeVisitorWork(currentUser) }, [currentUser])

  // "Back online" toast — only after a real offline→online transition, never
  // on first mount (being online is the normal state, not news). "Syncing" is
  // a claim Firestore backs: writes queue offline and replay on reconnect.
  const wasOffline = useRef(false)
  const [backOnline, setBackOnline] = useState(false)
  useEffect(() => {
    if (offline) {
      wasOffline.current = true
      setBackOnline(false)
      return undefined
    }
    if (!wasOffline.current) return undefined
    wasOffline.current = false
    setBackOnline(true)
    const t = setTimeout(() => setBackOnline(false), BACK_ONLINE_MS)
    return () => clearTimeout(t)
  }, [offline])

  return (
    <div className={rootClass} onClickCapture={onClickCapture}>
      <div className={wide ? 'lhx-page lhx-page-wide' : 'lhx-page'}>
        {visitor && <VisitorTopRow />}
        {/* No Suspense fallback: a banner that flashes a skeleton on every
            navigation would be worse than one that appears a moment late,
            and for almost everyone it never appears at all. */}
        <Suspense fallback={null}><DeletionPendingBanner /></Suspense>
        {/* The plan reminder is drawn HERE, in the column, not at the app root:
            the root strip was painted over by this shell's sidebar. It also
            claims the slot so the root strips stand down. */}
        <PlanReminder />
        {/* One line on every page while a free trial runs or has just ended.
            The offer itself is drawn by Home, under the learner's own work. */}
        <LearnerTrialCard className="mb-3" />
        {backOnline && (
          <div className="lhx-online-toast" role="status">
            ✅ Back online — your progress is syncing.
          </div>
        )}
        {children}
      </div>
      {/* Learners only: nobody else races, so nobody else fetches the chunk. */}
      {currentUser && userProfile?.role === 'learner' && (
        <Suspense fallback={null}><DuelNudge /></Suspense>
      )}
      {/* Blop: shows a new learner around once, then waits in the corner of the tabs. */}
      {currentUser && userProfile?.role === 'learner' && (
        <Suspense fallback={null}><BlopGuide /></Suspense>
      )}
      <LearnerBottomNav
        learnerRoutesOpen={learnerRoutesOpen}
        visitor={visitor}
        papersOnly={readsPapersOnly({ isTeacher, isAdmin })}
        homePath={getRoleLandingPath(userProfile)}
        grade={currentUser ? userProfile?.grade ?? null : null}
        pickedSubjects={userProfile?.learnerSubjects}
        accountLinks={Boolean(currentUser) && hasLearnerAccountPages(userProfile)}
      />
    </div>
  )
}
