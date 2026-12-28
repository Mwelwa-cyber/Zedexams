/**
 * Mobile shell chrome — the teacher app's navigation below 768px.
 *
 * `MobileHeader` and `MobileBottomNav` are SHELL, not dashboard:
 * `TeacherLayout` renders both on EVERY `/teacher/*` route, whatever page
 * is inside. They lived in `MobileDashboardView.jsx` alongside the dashboard's
 * own mobile content, which made that one file export two layers at once — the
 * shell chrome the layout imports, and the page the router mounts.
 *
 * That is why the standing "a migration is a move" rule was set aside for this
 * area (docs/architecture.md §13): no `git mv` separates two layers that share
 * a file. Splitting them here, in place and before anything moves, is what lets
 * the dashboard PAGE migrate into `src/features/dashboardV2/` while the shell
 * stays next to `TeacherLayout` — so a teacher route does not pull the app
 * launcher, the onboarding tour and Help & Support into its import graph just
 * to draw a bottom bar.
 *
 * The cut was mechanical rather than judged: the two halves referenced NOTHING
 * of each other.
 */

import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bell, CalendarDays, FolderOpen, Home, ListChecks, Search, UsersRound } from 'lucide-react'
import { useNotifications } from '../../../contexts/NotificationContext'
import useHideOnScroll from '../../../hooks/useHideOnScroll'
import { teacherPageTitle } from '../lib/pageTitle'
import { TEACHER_ACCOUNT_PATH } from '../../../shared/constants/teacherPhoneTools'
import { formatUnreadBadge } from '../../../shared/utils/unreadBadgeCore'
import { openTeacherSearch } from '../../../shared/utils/teacherSearchOpener'
import { studioNameForPath } from '../../../shared/utils/studioReportCore'
import {
  tabNavAction, previousPathFor, readHistoryIdx, TAB_FROM_HOME, declarePageParent,
} from '../../../shared/utils/navHistoryCore.js'
import StudioReportButton from '../../../shared/components/StudioReportButton'

const LOGO_WEBP = '/zedexams-logo.webp?v=2'
const LOGO_PNG = '/zedexams-logo.png?v=5'
const BOTTOM_NAV = [
  { id: 'home', label: 'Home', icon: Home, to: '/teacher' },
  // Register opens the Class Register (daily attendance). The studio itself
  // restores the teacher's class — one class opens today's marking directly.
  { id: 'register', label: 'Register', icon: UsersRound, to: '/teacher/attendance' },
  { id: 'library', label: 'Library', icon: FolderOpen, to: '/teacher/library' },
  { id: 'assessments', label: 'Assessments', icon: ListChecks, to: '/teacher/assessment-papers' },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays, to: '/teacher/calendar' },
]
const TAB_PATHS = BOTTOM_NAV.map((tab) => tab.to)

/**
 * A link to one of the dock's pages, with the learner bar's rule
 * (navHistoryCore.tabNavAction): Home → tab adds one entry, tab → tab replaces
 * it, tab → Home pops. So back from any tab goes Home and then out, however
 * many tabs were opened. Used by the dock and by the header's logo.
 */
function useTabLink() {
  const location = useLocation()
  const { pathname } = location
  const navigate = useNavigate()
  const actionFor = (to) => {
    const idx = readHistoryIdx()
    return tabNavAction({
      from: pathname,
      to,
      tabPaths: TAB_PATHS,
      homePath: '/teacher',
      fromHome: Boolean(location.state?.[TAB_FROM_HOME]),
      idx,
      previousPath: previousPathFor(idx),
    })
  }
  return (to) => {
    // Decided here for the link's own replace/state, and again at click, when
    // the history index is current.
    const planned = actionFor(to)
    return {
      to,
      replace: planned.type !== 'push',
      state: planned.state,
      onClick: (event) => {
        if (event.defaultPrevented || event.button !== 0
          || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const action = actionFor(to)
        if (action.type === 'pop') {
          event.preventDefault()
          navigate(-1)
          return
        }
        // The tab already showing goes to its top. With a query or a hash on
        // the URL the link runs, to show the tab's plain page.
        if (action.type === 'none' && !location.search && !location.hash) {
          event.preventDefault()
          window.scrollTo(0, 0)
        }
      },
    }
  }
}

function Logo() {
  return (
    <picture>
      <source type="image/webp" srcSet={LOGO_WEBP} />
      <img src={LOGO_PNG} alt="" width={312} height={384} />
    </picture>
  )
}

/**
 * Compact mobile header — the logo and ZedExams on Home, the page's name
 * elsewhere, then search, the bell, "Report a problem" inside a tool, and the
 * teacher's picture in the corner.
 *
 * There is no menu button: a phone has no side menu (owner, 2026-12-28). The
 * picture opens My profile, as a learner's does, with Settings, Help & Support
 * and Log out; the tools are cards on Home.
 *
 * Held sideways the phone shows no dock, so there the logo also shows beside a
 * page's name (dashboardV2.css) and goes Home.
 */
export function MobileHeader({ initials = 'T' }) {
  const { unreadCount, setOpen: setNotifOpen } = useNotifications()
  const { pathname } = useLocation()
  const pageTitle = teacherPageTitle(pathname)
  const unreadBadge = formatUnreadBadge(unreadCount)
  // Auto-hide on scroll, like the learner/runner chrome: slides up on
  // scroll-down, reveals on scroll-up.
  const offscreen = useHideOnScroll()
  const headerRef = useRef(null)
  const tabLink = useTabLink()
  // Publish whether the header is on screen, and how tall it is, on <html> —
  // the same channel TeacherLayout uses for the sidebar's state. A page that
  // pins its own bar to the top (the Assessment Studio's tabs) reads it in CSS
  // to sit BELOW this header while it shows and at the very top once it has
  // slid away. Without it the returning header covers the pinned bar. Removed
  // on unmount, so a desktop never inherits a phone offset. dashboardV2.css
  // also pads #root by this height, which puts anything App.jsx shows above
  // the page (an announcement) under the header instead of behind it; a layout
  // effect, so the page is not painted once in the wrong place.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.teacherMobileHeader = offscreen ? 'hidden' : 'shown'
    const measure = () => {
      const height = headerRef.current?.offsetHeight
      if (height) root.style.setProperty('--teacher-mobile-header-h', `${height}px`)
    }
    measure()
    // Turning the phone sideways makes the header thinner (dashboardV2.css).
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('resize', measure)
      delete root.dataset.teacherMobileHeader
      root.style.removeProperty('--teacher-mobile-header-h')
    }
  }, [offscreen])
  return (
    <header ref={headerRef} className={`tdv2m-header tdv2m-autohide ${offscreen ? 'is-hidden-top' : ''}`}>
      {pathname === '/teacher' ? (
        <span className="tdv2-logo-chip tdv2m-logo"><Logo /></span>
      ) : (
        <Link
          {...tabLink('/teacher')}
          className={`tdv2-logo-chip tdv2m-logo ${pageTitle ? 'is-sideways-only' : ''}`}
          aria-label="Go to Home"
        >
          <Logo />
        </Link>
      )}
      <span className="tdv2m-page-name">{pageTitle || 'ZedExams'}</span>
      <button
        type="button"
        className="tdv2m-iconbtn"
        aria-haspopup="dialog"
        aria-label="Search"
        onClick={openTeacherSearch}
      >
        <Search size={21} strokeWidth={1.9} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="tdv2m-iconbtn"
        aria-haspopup="dialog"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        onClick={() => setNotifOpen(true)}
      >
        <Bell size={21} strokeWidth={1.75} aria-hidden="true" />
        {unreadBadge ? (
          <span className="tdv2-badge-dot" aria-hidden="true">
            {unreadBadge}
          </span>
        ) : null}
      </button>
      {studioNameForPath(pathname) ? <StudioReportButton compact /> : null}
      <Link
        to={TEACHER_ACCOUNT_PATH}
        replace={pathname === TEACHER_ACCOUNT_PATH}
        className="tdv2-avatar tdv2m-me"
        aria-label="My profile"
        aria-current={pathname === TEACHER_ACCOUNT_PATH ? 'page' : undefined}
      >
        <span aria-hidden="true">{initials}</span>
      </Link>
    </header>
  )
}

/**
 * Floating dock navigation — one full-width dark-teal pill: Home, Register,
 * Library, Assessments and Calendar. It used to stop short for a separate
 * orange Quick Create button; every tool now sits on the phone dashboard
 * itself, so the button went and the pill took its space. Shared by the
 * dashboard, Help & Support and the studio shell; < 768px only (the ≥768px
 * CSS rule removes it from layout entirely).
 */
export function MobileBottomNav() {
  const { pathname } = useLocation()
  const tabLink = useTabLink()
  const onOtherTabRoot = pathname !== '/teacher' && TAB_PATHS.includes(pathname)
  useEffect(() => (onOtherTabRoot ? declarePageParent('/teacher') : undefined), [onOtherTabRoot])
  // Matches the header: slides down on scroll-down, reveals on scroll-up.
  const hidden = useHideOnScroll()
  // The room the dock takes at the foot of the screen, for fixed things that
  // are not part of this tree (the offline pill, src/offline/OfflineIndicator).
  useLayoutEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--teacher-dock-h', hidden ? '0px' : '74px')
    return () => { root.style.removeProperty('--teacher-dock-h') }
  }, [hidden])
  return (
    <div
      className={`tdv2m-dockbar tdv2m-autohide ${hidden ? 'is-hidden-bottom' : ''}`}
      data-tour="nav"
    >
      <nav className="tdv2m-dock" aria-label="Quick navigation">
        {BOTTOM_NAV.map(({ id, label, icon: NavIcon, to }) => {
          const active =
            to === '/teacher'
              ? pathname === '/teacher' || pathname === '/teacher/dashboard-preview'
              : pathname === to || pathname.startsWith(`${to}/`)
          return (
            <Link
              key={id}
              {...tabLink(to)}
              className={`tdv2m-dock-item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <NavIcon size={22} strokeWidth={1.75} aria-hidden="true" />
              <span className="tdv2m-dock-label">{label}</span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
