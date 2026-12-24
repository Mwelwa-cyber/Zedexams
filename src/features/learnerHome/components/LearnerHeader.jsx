/**
 * LearnerHeader — the prototype glass topbar: logo on the left; Night
 * toggle, streak pill, the alerts bell and the avatar on the right. A page
 * may pass its greeting as children, which renders inside the banner — Home
 * passes the Z-Study greeting card (the greeting, the Grade · Term chip, the
 * exam chip and the three numbers).
 *
 * The bar is frosted glass that STAYS while the page scrolls under it
 * (see the sticky note on the markup below) — so the blur has moving
 * content to work on, which is the only thing that makes glass glass.
 *
 * The Grade · Term chip and the exam countdown chip moved into the greeting
 * card with the Z-Study Home (sections/ZStudyGreeting.jsx).
 *
 * Since prototype-v6 (step 10) the bell and the avatar NAVIGATE — to the
 * full-screen /notifications centre and to /profile — instead of opening
 * overlays; the old account sheet is gone with them. The multi-theme
 * picker remains replaced by the prototype's single Night toggle, and
 * the curriculum label stays off the meta on purpose — the old header
 * hardcoded "CBC", which is wrong for Grade 7 (frameworks: ['2013']).
 */
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useNotifications } from '../../../contexts/NotificationContext'
import { useTheme } from '../../../contexts/ThemeContext'
import useHideOnScroll from '../../../hooks/useHideOnScroll'
import { capture } from '../../../utils/analytics'
import PlanChip from '../../../shared/components/PlanChip'
import ProfileAvatar from '../../../shared/components/ProfileAvatar'
import LearnerIcon from './LearnerIcon'
import { greetingNameOf } from '../lib/learnerHomeCore'
import scrollPageToTop from '../lib/scrollPageToTop'
import { useHomeLink } from '../../../shared/hooks/useGoBack'
import { formatUnreadBadge } from '../../../shared/utils/unreadBadgeCore'

/**
 * Night toggle — the prototype's 🌙/☀️ pill. Rides on the existing theme
 * system (midnight IS night), so the choice persists exactly the way a
 * theme choice always has.
 *
 * It writes a MODE, not a palette. Tapping the sun used to write the light
 * palette and nothing else, which recorded which palette but never that the
 * learner had asked for light — so any browser without that key asked the
 * operating system instead. Remembering WHICH light palette is now the theme
 * layer's job (readingThemeCore.resolveLightReadingTheme), which is why the
 * per-device `lhx:last-light-theme` copy this file used to keep is gone; the
 * provider still reads it once, for devices that already have one.
 */
function NightToggle() {
  const { theme, setThemeMode } = useTheme()
  // What the pill REPORTS is the palette actually on screen, not the mode:
  // in 'system' mode on a dark device the page is dark, and a pill reading
  // "day" over a dark page is the very bug this area keeps producing. What
  // the pill WRITES is a mode, so tapping it is an answer.
  const night = theme === 'midnight'
  const toggle = () => setThemeMode(night ? 'light' : 'dark')
  return (
    <button
      type="button"
      className="lhx-pill zs-top-night"
      onClick={toggle}
      aria-pressed={night}
      aria-label={night ? 'Switch to day mode' : 'Switch to night mode'}
    >
      {night ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
        </svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      )}
    </button>
  )
}

export default function LearnerHeader({ streak = null, children = null }) {
  const { userProfile } = useAuth()
  const navigate = useNavigate()
  // The app-wide notification feed — one listener in NotificationProvider,
  // shared by every shell. Reading it here adds no Firestore work. Since
  // prototype-v6 the bell and avatar are NAVIGATION (full-screen
  // Notifications and Profile views), not overlays — so the topbar has no
  // anchored dialogs to keep pinned any more.
  const { unreadCount } = useNotifications()
  const unreadBadge = formatUnreadBadge(unreadCount)
  const topbarHidden = useHideOnScroll()
  // On Home the logo is the way back to the top, not a link that does nothing.
  const onHome = useLocation().pathname === '/dashboard'
  const homeLink = useHomeLink('/dashboard')

  const firstName = greetingNameOf(userProfile)
  const showStreak = Number.isFinite(Number(streak)) && Number(streak) > 0

  return (
    /*
      This <header> is the page banner and it stays exactly where it was —
      wrapping the bar AND the greeting, which is what makes "the greeting
      is in the header" true for a screen reader and for the spec that
      asserts it. What changed is that `.lhx-header` is now
      `display: contents` (learnerTheme.css), so the element generates no
      BOX: a sticky child can only travel inside its parent's box, and this
      one's box was barely taller than the greeting, so the bar came
      unstuck and scrolled away about seventy pixels in. With the box gone
      the bar sticks to `.lhx-page` and has the whole page to ride over —
      which is the difference between frosted chrome and a pale strip that
      leaves before any content reaches it. `useHideOnScroll` above has
      always described a bar that folds on the way down and returns on the
      first scroll up; neither could happen to a bar already off screen.
    */
    <header className="lhx-header">
      <div className={`lhx-topbar ${topbarHidden ? 'lhx-topbar-hidden' : ''}`}>
        <Link
          to="/dashboard"
          className="lhx-logo"
          aria-label="ZedExams home"
          onClick={onHome ? (event) => { event.preventDefault(); scrollPageToTop() } : homeLink.onClick}
        >
          <img src="/zedexams-logo.webp?v=2" alt="ZedExams" height="30" />
        </Link>
        <div className="lhx-top-right">
          {showStreak && (
            <span className="lhx-streak-pill" aria-label={`${streak} day streak`}>
              <span aria-hidden="true">🔥</span> {streak}
            </span>
          )}
          {/* Tier 0 — the ambient plan chip, beside the bell. Never blocks,
              never animates, never asks the interruption budget: it is the
              page, not an interruption. A meter running down motivates more
              reliably than a modal, and it makes the limit legible BEFORE it
              is hit, which is the difference between a rule and an ambush.
              For a learner that is the trial countdown only: it self-hides
              on the free plan and for a paid account, so the right cluster
              gains nothing for either. */}
          <PlanChip />
          {/* Night, Alerts and the avatar in one rounded group (Z-Study
              mockup): three round buttons on one white pill, each in its own
              soft colour. */}
          <div className="zs-topgroup">
            <NightToggle />
            <button
              type="button"
              className="lhx-pill zs-top-bell"
              onClick={() => navigate('/notifications')}
              aria-label={unreadCount > 0 ? `Alerts, ${unreadCount} unread` : 'Alerts'}
            >
              <LearnerIcon name="notification" size={20} />
              {/* A small number, capped at 9+ so it stays on the round
                  button; the exact count reaches assistive tech through the
                  label. */}
              {unreadBadge && <span className="lhx-pill-count" aria-hidden="true">{unreadBadge}</span>}
            </button>
            <button
              type="button"
              className="lhx-avatar-btn zs-top-avatar"
              onClick={() => { capture('profile_opened'); navigate('/profile') }}
              aria-label={`My profile, ${userProfile?.displayName || 'your account'}`}
            >
              <ProfileAvatar
                profile={userProfile}
                fallback={<span aria-hidden="true">{(firstName || 'Z').charAt(0).toUpperCase()}</span>}
              />
            </button>
          </div>
        </div>
      </div>
      {/* The page's greeting (Home's Z-Study greeting card) sits inside the
          banner, so "the greeting is in the header" stays true for a screen
          reader. The header no longer draws one of its own. */}
      {children}
    </header>
  )
}
